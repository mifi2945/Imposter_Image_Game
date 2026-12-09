"""Pure per-round game transitions used by the Redis store."""

import secrets
from uuid import UUID

from fastapi import HTTPException, status

from .models import Game, GameProgress, GameState, RoundQuestions, RoundResult


def public_progress(game: Game) -> GameProgress:
    return GameProgress(
        lobby_id=game.lobby_id,
        round=game.round,
        state=game.state,
        player_count=len(game.usernames),
        num_answers=game.num_answers,
        num_votes=game.num_votes,
        answers=game.answer_image_keys if game.state in (GameState.VOTING, GameState.FINISHED) else None,
        actual_question=game.non_impostor_question if game.state in (GameState.VOTING, GameState.FINISHED) else None,
        round_result=game.round_result if game.state == GameState.FINISHED else None,
    )


def record_answer(game: Game, username: str, round_number: int, image_key: UUID) -> Game:
    if username not in game.usernames:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not a player in this game")
    if round_number != game.round:
        raise HTTPException(status.HTTP_409_CONFLICT, "Answer is for a different round")
    previous = game.answer_image_keys.get(username)
    if previous is not None:
        if previous == image_key:
            return game
        raise HTTPException(status.HTTP_409_CONFLICT, "Player already answered this round")
    if game.state != GameState.PENDING_ANSWERS:
        raise HTTPException(status.HTTP_409_CONFLICT, "Game is not accepting answers")

    updated = game.model_copy(deep=True)
    updated.answer_image_keys[username] = image_key
    updated.num_answers = len(updated.answer_image_keys)
    if updated.num_answers == len(updated.usernames):
        updated.state = GameState.VOTING
    return updated


def record_lobby_votes(game: Game, round_number: int, votes: dict[str, str]) -> Game:
    """Mirror Lobby's votes and save the completed round result."""
    if game.round != round_number or game.state != GameState.VOTING:
        return game
    updated = game.model_copy(deep=True)
    updated.num_votes = len(votes)
    if set(votes) == set(game.usernames):
        updated.state = GameState.FINISHED
        updated.round_result = RoundResult(
            impostor_username=game.impostor_username,
            votes=votes.copy(),
        )
    return updated


def prepare_next_round(game: Game, expected_round: int) -> Game:
    if game.state != GameState.FINISHED or game.round != expected_round:
        raise HTTPException(status.HTTP_409_CONFLICT, "Round is not ready to reopen")
    updated = game.model_copy(deep=True)
    updated.state = GameState.WAITING_FOR_PLAYERS
    updated.answer_image_keys = {}
    updated.num_answers = 0
    updated.num_votes = 0
    updated.round_result = None
    return updated


def round_points(game: Game) -> dict[str, int]:
    """Award correct voters and give the impostor one point per incorrect vote."""
    if game.state != GameState.FINISHED or game.round_result is None:
        raise ValueError("Round is not finished")
    impostor = game.round_result.impostor_username
    points: dict[str, int] = {}
    for voter, suspect in game.round_result.votes.items():
        recipient = voter if suspect == impostor else impostor
        points[recipient] = points.get(recipient, 0) + 1
    return points


def begin_next_round(
    game: Game, questions: RoundQuestions, expected_round: int, usernames: list[str]
) -> Game:
    if game.state != GameState.WAITING_FOR_PLAYERS or game.round != expected_round:
        raise HTTPException(status.HTTP_409_CONFLICT, "Round is not ready to start")
    players = sorted(set(username.lower() for username in usernames))
    if len(players) < 2:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "At least two players are required")
    new_ids = {questions.imposter_question.id, questions.non_impostor_question.id}
    if len(new_ids) != 2 or new_ids.intersection(game.used_question_ids):
        raise HTTPException(status.HTTP_409_CONFLICT, "Questions have already been used")

    updated = game.model_copy(deep=True)
    updated.round += 1
    updated.state = GameState.PENDING_ANSWERS
    updated.usernames = players
    updated.impostor_username = secrets.choice(players)
    updated.impostor_question = questions.imposter_question
    updated.non_impostor_question = questions.non_impostor_question
    updated.used_question_ids.extend(sorted(new_ids))
    updated.answer_image_keys = {}
    updated.num_answers = 0
    updated.num_votes = 0
    updated.round_result = None
    return updated
