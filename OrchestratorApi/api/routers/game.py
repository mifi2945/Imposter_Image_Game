import secrets
from typing import Annotated
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, status
from redis.exceptions import RedisError

from ..auth import AuthUser
from ..game_logic import public_progress, record_answer, reserve_question_pairs
from ..models import (
    AnswerSubmission,
    Game,
    GameProgress,
    GameStartResponse,
    GameState,
    LobbySnapshot,
    PlayerQuestion,
    Question,
    RoundQuestions,
    UploadEvent,
)
from ..proxies.lobby import LobbyProxy, get_lobby_proxy
from ..proxies.questions import QuestionsProxy, get_questions_proxy
from ..store import GameStore, get_game_store

router = APIRouter(prefix="/game", tags=["Game"])


@router.post("/answer", status_code=status.HTTP_501_NOT_IMPLEMENTED)
async def send_game_answers():
    """TODO: Fetch players' images and send all answers to the lobby's users."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Sharing game answers is not implemented yet.",
    )


@router.post(
    "/upload",
    status_code=status.HTTP_200_OK,
    response_model=GameProgress,
)
async def handle_upload(
    event: UploadEvent,
    user: AuthUser,
    store: Annotated[GameStore, Depends(get_game_store)],
    lobby_proxy: Annotated[LobbyProxy, Depends(get_lobby_proxy)],
) -> GameProgress:
    """Record the uploaded image for the authenticated player."""
    return await save_answer(event.lobby_id, event.round, event.image_key, user.sub, store, lobby_proxy)


async def save_answer(
    lobby_id: str, round_number: int, image_key: UUID, username: str,
    store: GameStore, lobby_proxy: LobbyProxy,
) -> GameProgress:
    try:
        game = await store.update(
            lobby_id, lambda current: record_answer(current, username, round_number, image_key)
        )
    except RedisError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Game state unavailable") from exc
    if game is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Game not found")
    if game.state == GameState.VOTING:
        try:
            await lobby_proxy.set_state(lobby_id, GameState.VOTING.value)
        except httpx.HTTPError as exc:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Lobby state update failed") from exc
    return public_progress(game)


def public_game(game: Game) -> GameStartResponse:
    return GameStartResponse(
        lobby_id=game.lobby_id,
        round=game.round,
        state=game.state,
        player_count=len(game.usernames),
    )


@router.post("/startGame/{lobby_id}", response_model=GameStartResponse)
async def start_game(
    lobby_id: str,
    user: AuthUser,
    authorization: Annotated[str, Header()],
    lobby_proxy: Annotated[LobbyProxy, Depends(get_lobby_proxy)],
    questions_proxy: Annotated[QuestionsProxy, Depends(get_questions_proxy)],
    store: Annotated[GameStore, Depends(get_game_store)],
) -> GameStartResponse:
    """Assign exactly one impostor and a private question to each player."""
    try:
        lobby = LobbySnapshot.model_validate(await lobby_proxy.get_lobby(lobby_id))
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 404:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Lobby not found") from exc
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Lobby service failed") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Lobby service unavailable") from exc

    if lobby.info.host_username.lower() != user.sub:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the lobby host can start the game")

    try:
        existing = await store.get(lobby_id)
    except RedisError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Game state unavailable") from exc
    if existing is not None:
        await sync_lobby(lobby_proxy, existing)
        return public_game(existing)
    if lobby.state != "starting":
        raise HTTPException(status.HTTP_409_CONFLICT, "Lobby is not starting")
    if len(set(lobby.usernames)) < 2:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "At least two players are required")
    if user.role != "admin":
        raise HTTPException(
            status.HTTP_501_NOT_IMPLEMENTED,
            "Questions /questions/round currently requires an admin JWT; regular hosts cannot start a game yet",
        )

    try:
        questions = RoundQuestions.model_validate(
            await questions_proxy.get_round_question(authorization.split(" ", 1)[1])
        )
        question_inventory = [
            Question.model_validate(item)
            for item in await questions_proxy.get_questions(authorization.split(" ", 1)[1])
        ]
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Questions service failed") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Questions service unavailable") from exc

    usernames = sorted(set(username.lower() for username in lobby.usernames))
    game = Game(
        lobby_id=lobby_id,
        round=lobby.round + 1,
        state=GameState.PENDING_ANSWERS,
        usernames=usernames,
        impostor_username=secrets.choice(usernames),
        impostor_question=questions.imposter_question,
        non_impostor_question=questions.non_impostor_question,
        used_question_ids=[questions.imposter_question.id, questions.non_impostor_question.id],
        queued_round_questions=reserve_question_pairs(
            question_inventory,
            {questions.imposter_question.id, questions.non_impostor_question.id},
        ),
    )
    try:
        if not await store.create(game):
            game = await store.get(lobby_id)
            if game is None:
                raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Game state unavailable")
    except RedisError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Game state unavailable") from exc
    await sync_lobby(lobby_proxy, game)
    return public_game(game)


async def sync_lobby(lobby_proxy: LobbyProxy, game: Game) -> None:
    try:
        await lobby_proxy.set_round(game.lobby_id, game.round)
        await lobby_proxy.set_state(game.lobby_id, game.state.value)
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Lobby state update failed") from exc


@router.get("/{lobby_id}/status", response_model=GameProgress)
async def get_game_status(
    lobby_id: str,
    user: AuthUser,
    store: Annotated[GameStore, Depends(get_game_store)],
) -> GameProgress:
    try:
        game = await store.get(lobby_id)
    except RedisError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Game state unavailable") from exc
    if game is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Game not found")
    if user.sub not in game.usernames:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not a player in this game")
    return public_progress(game)


@router.post("/{lobby_id}/answer", response_model=GameProgress)
async def submit_answer(
    lobby_id: str,
    submission: AnswerSubmission,
    user: AuthUser,
    store: Annotated[GameStore, Depends(get_game_store)],
    lobby_proxy: Annotated[LobbyProxy, Depends(get_lobby_proxy)],
) -> GameProgress:
    return await save_answer(lobby_id, submission.round, submission.image_key, user.sub, store, lobby_proxy)


@router.get("/{lobby_id}/question", response_model=PlayerQuestion)
async def get_player_question(
    lobby_id: str,
    user: AuthUser,
    store: Annotated[GameStore, Depends(get_game_store)],
) -> PlayerQuestion:
    try:
        game = await store.get(lobby_id)
    except RedisError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Game state unavailable") from exc
    if game is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Game not found")
    if user.sub not in game.usernames:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not a player in this game")
    is_impostor = user.sub == game.impostor_username
    return PlayerQuestion(
        round=game.round,
        is_impostor=is_impostor,
        question=game.impostor_question if is_impostor else game.non_impostor_question,
    )
