import asyncio
from uuid import UUID

import pytest
from fastapi import HTTPException
from redis.exceptions import WatchError

from api.game_logic import (
    assign_next_round,
    finish_if_out_of_questions,
    public_progress,
    record_answer,
    record_lobby_vote_count,
    reserve_question_pairs,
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
        queued_round_questions=[
            RoundQuestions(
                imposter_question=Question(id=3, category="sports", question="New impostor?"),
                non_impostor_question=Question(id=4, category="sports", question="New regular?"),
            )
        ],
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

    game = record_lobby_vote_count(game, 1, 1)
    assert (game.num_votes, game.state) == (1, GameState.VOTING)
    assert record_lobby_vote_count(game, 0, 2) == game
    game = record_lobby_vote_count(game, 1, 2)
    assert (game.num_votes, game.state) == (2, GameState.ASSIGNING_ROLES)

    with pytest.raises(HTTPException) as reused:
        assign_next_round(
            game,
            RoundQuestions(
                imposter_question=Question(id=1, category="food", question="Old?"),
                non_impostor_question=Question(id=3, category="food", question="New?"),
            ),
        )
    assert reused.value.status_code == 409

    next_game = assign_next_round(
        game,
        RoundQuestions(
            imposter_question=Question(id=3, category="sports", question="New impostor?"),
            non_impostor_question=Question(id=4, category="sports", question="New regular?"),
        ),
    )
    assert next_game.round == 2
    assert next_game.state == GameState.PENDING_ANSWERS
    assert next_game.used_question_ids == [1, 2, 3, 4]
    assert next_game.num_answers == next_game.num_votes == 0
    assert next_game.answer_image_keys == {}
    assert game.state == GameState.ASSIGNING_ROLES


def test_public_progress_reveals_answers_and_actual_question_only_when_voting():
    game = make_game()
    image_key = UUID("00000000-0000-0000-0000-000000000001")
    game = record_answer(game, "alice", 1, image_key)

    progress = public_progress(game)
    assert progress.answers is None
    assert progress.actual_question is None

    game = game.model_copy(
        update={
            "state": GameState.VOTING,
            "answer_image_keys": {"alice": image_key},
        }
    )
    progress = public_progress(game)
    assert progress.answers == {"alice": image_key}
    assert progress.actual_question == game.non_impostor_question


def test_stale_round_and_nonmember_are_rejected():
    game = make_game()
    image = UUID("00000000-0000-0000-0000-000000000001")
    with pytest.raises(HTTPException) as stale:
        record_answer(game, "alice", 0, image)
    assert stale.value.status_code == 409
    with pytest.raises(HTTPException) as outsider:
        record_answer(game, "outsider", 1, image)
    assert outsider.value.status_code == 403


def test_reserved_pairs_never_reuse_a_question_and_game_finishes_when_exhausted():
    inventory = [
        Question(id=number, category="food", question=f"Question {number}")
        for number in range(1, 7)
    ]
    pairs = reserve_question_pairs(inventory, {1, 2})
    assert len(pairs) == 2
    ids = [
        question.id
        for pair in pairs
        for question in (pair.imposter_question, pair.non_impostor_question)
    ]
    assert set(ids) == {3, 4, 5, 6}
    assert len(ids) == len(set(ids))

    game = make_game().model_copy(update={"state": GameState.ASSIGNING_ROLES, "queued_round_questions": []})
    finished = finish_if_out_of_questions(game)
    assert finished.state == GameState.FINISHED
    assert game.state == GameState.ASSIGNING_ROLES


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
