import asyncio
import json

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from ChatApi.src import api
from ChatApi.src.api import UserClaims, app


client = TestClient(app)

def test_health_check():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


class FakePipeline:
    def __init__(self, redis_client):
        self.redis_client = redis_client
        self.operations = []

    def rpush(self, key, value):
        self.operations.append(("rpush", key, value))
        return self

    def ltrim(self, key, start, stop):
        self.operations.append(("ltrim", key, start, stop))
        return self

    def expire(self, key, seconds):
        self.operations.append(("expire", key, seconds))
        return self

    def publish(self, channel, value):
        self.operations.append(("publish", channel, value))
        return self

    async def execute(self):
        for operation in self.operations:
            name, *args = operation
            if name == "rpush":
                self.redis_client.values.setdefault(args[0], []).append(args[1])
            elif name == "ltrim":
                key, start, stop = args
                values = self.redis_client.values[key]
                start = start if start >= 0 else max(0, len(values) + start)
                stop = stop if stop >= 0 else len(values) + stop
                self.redis_client.values[key] = values[start : stop + 1]
            elif name == "publish":
                self.redis_client.published.append(args)


class FakeRedis:
    def __init__(self):
        self.values = {}
        self.published = []

    def pipeline(self, transaction=True):
        return FakePipeline(self)

    def pubsub(self):
        return FakePubSub(self)

    async def lrange(self, key, start, stop):
        values = self.values.get(key, [])
        start = start if start >= 0 else max(0, len(values) + start)
        stop = stop if stop >= 0 else len(values) + stop
        return values[start : stop + 1]

    async def aclose(self):
        pass


class FakePubSub:
    def __init__(self, redis_client):
        self.redis_client = redis_client
        self.channel = None

    async def subscribe(self, channel):
        self.channel = channel

    async def get_message(self, ignore_subscribe_messages=True, timeout=1.0):
        while True:
            for index, (channel, payload) in enumerate(self.redis_client.published):
                if channel == self.channel:
                    del self.redis_client.published[index]
                    return {"type": "message", "data": payload}
            await asyncio.sleep(0.01)

    async def unsubscribe(self, channel):
        pass

    async def aclose(self):
        pass


@pytest.fixture
def chat_redis(monkeypatch):
    fake = FakeRedis()
    monkeypatch.setattr(api.redis, "from_url", lambda *args, **kwargs: fake)

    async def current_user():
        return UserClaims(sub="alice", exp=2_000_000_000, role="user")

    async def lobby_member(*args, **kwargs):
        return None

    app.dependency_overrides[api.get_current_user] = current_user
    monkeypatch.setattr(api, "ensure_lobby_member", lobby_member)
    yield fake
    app.dependency_overrides.clear()


def test_send_message_stores_and_publishes_to_lobby(chat_redis):
    with TestClient(app) as test_client:
        response = test_client.post(
            "/messages",
            json={"lobby_id": "lobby-1", "message": "  hello lobby  "},
        )

    assert response.status_code == 201
    message = response.json()
    assert message["lobby_id"] == "lobby-1"
    assert message["username"] == "alice"
    assert message["message"] == "hello lobby"
    stored = json.loads(chat_redis.values["chat:lobby-1:history"][0])
    assert stored == message
    assert chat_redis.published[0][0] == "chat:lobby-1:events"


def test_service_message_uses_validated_acting_user(chat_redis, monkeypatch):
    async def service_user():
        return UserClaims(sub="accounts", exp=2_000_000_000, role="service")

    observed = []

    async def lobby_member(lobby_id, user, client):
        observed.append((lobby_id, user.sub))

    app.dependency_overrides[api.get_current_user] = service_user
    monkeypatch.setattr(api, "ensure_lobby_member", lobby_member)
    with TestClient(app) as test_client:
        assert test_client.post(
            "/messages", json={"lobby_id": "lobby-1", "message": "hello"}
        ).status_code == 400
        response = test_client.post(
            "/messages",
            json={"lobby_id": "lobby-1", "message": "hello"},
            headers={"X-Acting-User": "Alice"},
        )
    assert response.status_code == 201
    assert response.json()["username"] == "alice"
    assert observed == [("lobby-1", "alice")]


def test_send_message_rejects_blank_content(chat_redis):
    with TestClient(app) as test_client:
        response = test_client.post(
            "/messages",
            json={"lobby_id": "lobby-1", "message": "   "},
        )

    assert response.status_code == 422


def test_user_cannot_impersonate_with_acting_user_header(chat_redis):
    with TestClient(app) as test_client:
        response = test_client.post(
            "/messages",
            json={"lobby_id": "lobby-1", "message": "hello"},
            headers={"X-Acting-User": "bob"},
        )
    assert response.status_code == 201
    assert response.json()["username"] == "alice"


def test_websocket_replays_history_and_pushes_new_messages(chat_redis, monkeypatch):
    history = {
        "id": "history-1",
        "lobby_id": "lobby-1",
        "username": "alice",
        "message": "earlier",
        "created_at": "2026-12-03T12:00:00Z",
    }
    chat_redis.values["chat:lobby-1:history"] = [json.dumps(history)]

    async def authenticate(token, client):
        assert token == "valid-token"
        return UserClaims(sub="alice", exp=2_000_000_000, role="user")

    monkeypatch.setattr(api, "authenticate_token", authenticate)

    with TestClient(app) as test_client:
        with test_client.websocket_connect("/ws/lobby-1") as websocket:
            websocket.send_json({"access_token": "valid-token"})
            assert websocket.receive_json() == {"type": "history", "messages": [history]}

            latest = {
                "id": "live-1",
                "lobby_id": "lobby-1",
                "username": "bob",
                "message": "just arrived",
                "created_at": "2026-12-03T12:01:00+00:00",
            }
            chat_redis.published.append(
                ("chat:lobby-1:events", json.dumps(latest))
            )
            assert websocket.receive_json() == {"type": "message", "message": latest}


@pytest.mark.parametrize(
    ("status_code", "close_code"),
    [(403, 4403), (404, 4404), (503, 1013)],
)
def test_websocket_preserves_lobby_failure_type(
    chat_redis,
    monkeypatch,
    status_code,
    close_code,
):
    async def authenticate(token, client):
        return UserClaims(sub="alice", exp=2_000_000_000, role="user")

    async def reject_lobby_access(*args, **kwargs):
        raise HTTPException(status_code=status_code, detail="lobby access check failed")

    monkeypatch.setattr(api, "authenticate_token", authenticate)
    monkeypatch.setattr(api, "ensure_lobby_member", reject_lobby_access)

    with TestClient(app) as test_client:
        with test_client.websocket_connect("/ws/lobby-1") as websocket:
            websocket.send_json({"access_token": "valid-token"})
            with pytest.raises(WebSocketDisconnect) as disconnect:
                websocket.receive_json()

    assert disconnect.value.code == close_code
