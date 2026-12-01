"""Pure per-round game transitions used by the Redis store."""

import secrets
from uuid import UUID

from fastapi import HTTPException, status

from .models import Game, GameProgress, GameState, Question, RoundQuestions


def public_progress(game: Game) -> GameProgress:
    return GameProgress(
        lobby_id=game.lobby_id,
        round=game.round,
        state=game.state,
        player_count=len(game.usernames),
        num_answers=game.num_answers,
        num_votes=game.num_votes,
    )


def reserve_question_pairs(questions: list[Question], used_ids: set[int]) -> list[RoundQuestions]:
    """Shuffle each category and reserve disjoint pairs from unused questions."""
    by_category: dict[str, list[Question]] = {}
    for question in questions:
        if question.id not in used_ids:
            by_category.setdefault(question.category, []).append(question)
    random = secrets.SystemRandom()
    pairs: list[RoundQuestions] = []
    for category_questions in by_category.values():
        random.shuffle(category_questions)
        for index in range(0, len(category_questions) - 1, 2):
            pairs.append(
                RoundQuestions(
                    imposter_question=category_questions[index],
                    non_impostor_question=category_questions[index + 1],
                )
            )
    random.shuffle(pairs)
    return pairs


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


def record_vote(game: Game, username: str, round_number: int, suspect_username: str) -> Game:
    if username not in game.usernames:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not a player in this game")
    if round_number != game.round:
        raise HTTPException(status.HTTP_409_CONFLICT, "Vote is for a different round")
    suspect_username = suspect_username.lower()
    if suspect_username not in game.usernames or suspect_username == username:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vote must name another player")
    previous = game.votes.get(username)
    if previous == suspect_username:
        return game
    if game.state != GameState.VOTING:
        raise HTTPException(status.HTTP_409_CONFLICT, "Game is not accepting votes")

    updated = game.model_copy(deep=True)
    updated.votes[username] = suspect_username
    updated.num_votes = len(updated.votes)
    if updated.num_votes == len(updated.usernames):
        updated.state = GameState.ASSIGNING_ROLES
    return updated


def assign_next_round(game: Game, questions: RoundQuestions) -> Game:
    if game.state != GameState.ASSIGNING_ROLES:
        raise HTTPException(status.HTTP_409_CONFLICT, "Game is not assigning roles")
    if not game.queued_round_questions or game.queued_round_questions[0] != questions:
        raise HTTPException(status.HTTP_409_CONFLICT, "Question pair is not reserved for this round")
    new_ids = {questions.imposter_question.id, questions.non_impostor_question.id}
    if len(new_ids) != 2 or new_ids.intersection(game.used_question_ids):
        raise HTTPException(status.HTTP_409_CONFLICT, "Question pair has already been used")

    updated = game.model_copy(deep=True)
    updated.queued_round_questions.pop(0)
    updated.round += 1
    updated.state = GameState.PENDING_ANSWERS
    updated.impostor_username = secrets.choice(updated.usernames)
    updated.impostor_question = questions.imposter_question
    updated.non_impostor_question = questions.non_impostor_question
    updated.used_question_ids.extend(sorted(new_ids))
    updated.answer_image_keys = {}
    updated.votes = {}
    updated.num_answers = 0
    updated.num_votes = 0
    return updated


def finish_if_out_of_questions(game: Game) -> Game:
    if game.state != GameState.ASSIGNING_ROLES or game.queued_round_questions:
        return game
    updated = game.model_copy(deep=True)
    updated.state = GameState.FINISHED
    return updated
