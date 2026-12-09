import asyncio
import os

import pytest
from fastapi import HTTPException
from google.cloud import firestore
import google.cloud.exceptions

os.environ.setdefault("FIRESTORE_EMULATOR_HOST", "localhost:8080")

from AccountsApi.src import api
from AccountsApi.src.type import RoundAward


def test_round_award_increments_once_and_rejects_changed_replay(monkeypatch):
    class Snapshot:
        exists = True

        def __init__(self, points):
            self.points = points

        def get(self, field):
            assert field == "points"
            return self.points

    class Document:
        def __init__(self, db, collection, name):
            self.db, self.collection, self.name = db, collection, name

        async def get(self):
            return Snapshot(self.db.markers[self.name])

    class Collection:
        def __init__(self, db, name):
            self.db, self.name = db, name

        def document(self, name):
            return Document(self.db, self.name, name)

    class Batch:
        def __init__(self, db):
            self.db = db
            self.updates = []

        def create(self, marker, data):
            self.marker, self.data = marker, data

        def update(self, user, data):
            self.updates.append((user, data))

        async def commit(self):
            if self.marker.name in self.db.markers:
                raise google.cloud.exceptions.Conflict("already awarded")
            self.db.markers[self.marker.name] = self.data["points"]
            for user, data in self.updates:
                increment = data["points"]
                assert isinstance(increment, firestore.Increment)
                self.db.totals[user.name] = self.db.totals.get(user.name, 0) + increment._value

    class FakeDB:
        def __init__(self):
            self.markers = {}
            self.totals = {}

        def collection(self, name):
            return Collection(self, name)

        def batch(self):
            return Batch(self)

    db = FakeDB()
    monkeypatch.setattr(api, "db", db)
    award = RoundAward(lobby_id="abcd1234", round=1, points={"alice": 2, "bob": 1})

    async def exercise():
        assert await api.award_round(award) == {"awarded": True}
        assert await api.award_round(award) == {"awarded": False}
        with pytest.raises(HTTPException) as changed:
            await api.award_round(RoundAward(lobby_id="abcd1234", round=1, points={"alice": 3}))
        assert changed.value.status_code == 409

    asyncio.run(exercise())
    assert db.totals == {"alice": 2, "bob": 1}
