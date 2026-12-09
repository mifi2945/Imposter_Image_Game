import asyncio
from uuid import UUID

import pytest
from fastapi import HTTPException
from redis.exceptions import WatchError

from api.game_logic import (
    begin_next_round,
    prepare_next_round,
    public_progress,
    record_answer,
    record_lobby_votes,
    round_points,
)
from api.models import Game, GameState, Question, RoundQuestions
from api.store import GameStore


def make_game() -> Game:
    return Game(
        lobby_id="abc12345",
        round=1,
        state=GameState.PENDING_ANSWERS,
        usernames=["alice", "bob"],
        impostor_username="alice",
        impostor_question=Question(id=1, category="food", question="Impostor?"),
        non_impostor_question=Question(id=2, category="food", question="Regular?"),
        used_question_ids=[1, 2],
    )


def test_answers_and_votes_count_once_and_advance_state():
    game = make_game()
    alice_image = UUID("00000000-0000-0000-0000-000000000001")
    bob_image = UUID("00000000-0000-0000-0000-000000000002")

    game = record_answer(game, "alice", 1, alice_image)
    assert (game.num_answers, game.state) == (1, GameState.PENDING_ANSWERS)
    assert record_answer(game, "alice", 1, alice_image) == game
    game = record_answer(game, "bob", 1, bob_image)
    assert (game.num_answers, game.state) == (2, GameState.VOTING)

    game = record_lobby_votes(game, 1, {"alice": "bob"})
    assert (game.num_votes, game.state) == (1, GameState.VOTING)
    assert game.round_result is None
    assert record_lobby_votes(game, 0, {"alice": "bob", "bob": "alice"}) == game
    game = record_lobby_votes(game, 1, {"alice": "bob", "bob": "alice"})
    assert (game.num_votes, game.state) == (2, GameState.FINISHED)
    assert game.round_result.impostor_username == "alice"
    assert game.round_result.votes == {"alice": "bob", "bob": "alice"}

    waiting = prepare_next_round(game, 1)
    assert waiting.state == GameState.WAITING_FOR_PLAYERS
    assert waiting.round == 1
    assert waiting.num_answers == waiting.num_votes == 0
    assert waiting.round_result is None

    with pytest.raises(HTTPException) as reused:
        begin_next_round(
            waiting,
            RoundQuestions(
                imposter_question=Question(id=1, category="food", question="Old?"),
                non_impostor_question=Question(id=3, category="food", question="New?"),
            ),
            1,
            ["alice", "bob"],
        )
    assert reused.value.status_code == 409

    next_game = begin_next_round(
        waiting,
        RoundQuestions(
            imposter_question=Question(id=3, category="sports", question="New impostor?"),
            non_impostor_question=Question(id=4, category="sports", question="New regular?"),
        ),
        1,
        ["alice", "charlie"],
    )
    assert next_game.round == 2
    assert next_game.state == GameState.PENDING_ANSWERS
    assert next_game.usernames == ["alice", "charlie"]
    assert next_game.used_question_ids == [1, 2, 3, 4]
    assert next_game.num_answers == next_game.num_votes == 0
    assert next_game.answer_image_keys == {}
    assert next_game.round_result is None
    assert game.state == GameState.FINISHED


def test_public_progress_reveals_round_result_only_when_finished():
    game = make_game()
    image_key = UUID("00000000-0000-0000-0000-000000000001")
    game = record_answer(game, "alice", 1, image_key)

    progress = public_progress(game)
    assert progress.answers is None
    assert progress.actual_question is None
    assert progress.round_result is None

    game = game.model_copy(
        update={
            "state": GameState.VOTING,
            "answer_image_keys": {"alice": image_key},
        }
    )
    progress = public_progress(game)
    assert progress.answers == {"alice": image_key}
    assert progress.actual_question == game.non_impostor_question
    assert progress.round_result is None

    finished = record_lobby_votes(game, 1, {"alice": "bob", "bob": "alice"})
    progress = public_progress(finished)
    assert progress.answers == {"alice": image_key}
    assert progress.actual_question == game.non_impostor_question
    assert progress.round_result.impostor_username == "alice"
    assert progress.round_result.votes == {"alice": "bob", "bob": "alice"}


def test_round_points_awards_correct_voters_and_impostor_for_wrong_votes():
    game = make_game().model_copy(update={
        "state": GameState.VOTING,
        "usernames": ["alice", "bob", "charlie", "dave"],
    })
    finished = record_lobby_votes(game, 1, {
        "alice": "bob", "bob": "alice", "charlie": "bob", "dave": "alice",
    })
    assert round_points(finished) == {"alice": 2, "bob": 1, "dave": 1}


def test_stale_round_and_nonmember_are_rejected():
    game = make_game()
    image = UUID("00000000-0000-0000-0000-000000000001")
    with pytest.raises(HTTPException) as stale:
        record_answer(game, "alice", 0, image)
    assert stale.value.status_code == 409
    with pytest.raises(HTTPException) as outsider:
        record_answer(game, "outsider", 1, image)
    assert outsider.value.status_code == 403


def test_next_round_requires_finished_state_and_current_round():
    pair = RoundQuestions(
        imposter_question=Question(id=3, category="sports", question="New impostor?"),
        non_impostor_question=Question(id=4, category="sports", question="New regular?"),
    )
    with pytest.raises(HTTPException) as premature:
        prepare_next_round(make_game(), 1)
    assert premature.value.status_code == 409
    with pytest.raises(HTTPException) as stale:
        prepare_next_round(make_game().model_copy(update={"state": GameState.FINISHED}), 0)
    assert stale.value.status_code == 409
    with pytest.raises(HTTPException) as not_waiting:
        begin_next_round(make_game().model_copy(update={"state": GameState.FINISHED}), pair, 1, ["alice", "bob"])
    assert not_waiting.value.status_code == 409


def test_concurrent_answer_updates_do_not_lose_a_count():
    class FakeRedis:
        def __init__(self):
            self.value = make_game().model_dump_json()
            self.version = 0

        async def get(self, key):
            return self.value

        def pipeline(self):
            return FakePipeline(self)

    class FakePipeline:
        def __init__(self, redis):
            self.redis = redis

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def watch(self, key):
            self.version = self.redis.version

        async def get(self, key):
            value = self.redis.value
            await asyncio.sleep(0)
            return value

        def multi(self):
            pass

        def set(self, key, value, ex):
            self.new_value = value

        async def execute(self):
            if self.version != self.redis.version:
                raise WatchError()
            self.redis.value = self.new_value
            self.redis.version += 1

    async def exercise():
        store = GameStore(FakeRedis())
        await asyncio.gather(
            store.update(
                "abc12345",
                lambda game: record_answer(
                    game, "alice", 1, UUID("00000000-0000-0000-0000-000000000001")
                ),
            ),
            store.update(
                "abc12345",
                lambda game: record_answer(
                    game, "bob", 1, UUID("00000000-0000-0000-0000-000000000002")
                ),
            ),
        )
        result = await store.get("abc12345")
        assert result.num_answers == 2
        assert result.state == GameState.VOTING

    asyncio.run(exercise())
