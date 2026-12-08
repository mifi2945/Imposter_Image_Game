import os

import httpx
from fastapi import APIRouter, Header, HTTPException, status

from database import (
    add_lobby_player,
    get_lobby as get_lobby_record,
    get_user_lobby_id,
    remove_lobby_player as remove_lobby_player_record,
    set_lobby_state,
    submit_lobby_vote,
)
from util.auth import AuthUser

router = APIRouter(prefix="/{lobby_id}")


@router.post(
    "/join/",
    responses={
        400: {"description": "User is already in a lobby, lobby is full, or game has started"},
        401: {"description": "Unauthorized"},
        404: {"description": "Lobby not found"},
    },
)
async def join_lobby(
    lobby_id: str,
    user: AuthUser,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> None:
    lobby = get_lobby_record(lobby_id)
    if lobby is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    if get_user_lobby_id(user.sub):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User is already in a lobby",
        )
    if lobby.state != "waiting_for_players":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Lobby is no longer accepting players",
        )
    if len(lobby.usernames) >= lobby.info.max_players:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Lobby is full",
        )
    if not add_lobby_player(lobby_id, user.sub):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )


@router.post(
    "/start",
    responses={
        400: {"description": "Lobby is not waiting for players"},
        401: {"description": "Unauthorized"},
        403: {"description": "Only the lobby owner can start the game"},
        404: {"description": "Lobby not found"},
    },
)
async def start_game(
    lobby_id: str,
    user: AuthUser,
    authorization: str = Header(),
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> None:
    lobby = get_lobby_record(lobby_id)
    if lobby is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    if lobby.info.host_username != user.sub:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the lobby owner can start the game",
        )
    if lobby.state not in ("waiting_for_players", "starting", "pending_answers"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Lobby is not waiting for players",
        )
    base_url = os.getenv("ORCHESTRATOR_API_URL")
    if not base_url:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Orchestrator URL is not configured")
    if lobby.state == "waiting_for_players" and not set_lobby_state(lobby_id, "starting"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{base_url.rstrip('/')}/game/startGame/{lobby_id}",
                headers={
                    "Authorization": authorization,
                    "X-Trace-ID": trace_id or "no-trace-id",
                },
            )
            response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code < 500 and lobby.state == "waiting_for_players":
            set_lobby_state(lobby_id, "waiting_for_players")
        try:
            detail = exc.response.json().get("detail", "Orchestrator could not start the game")
        except ValueError:
            detail = "Orchestrator could not start the game"
        raise HTTPException(exc.response.status_code, detail) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Orchestrator unavailable") from exc


@router.delete(
    "/removePlayer/{username}",
    responses={
        401: {"description": "Unauthorized"},
        403: {"description": "Only admins can remove other users"},
        404: {"description": "Lobby or user not found"},
    },
)
async def remove_player(
    lobby_id: str,
    username: str,
    user: AuthUser,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> None:
    username = username.lower()
    if user.role != "admin" and user.sub != username:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Users can only remove themselves",
        )

    lobby = get_lobby_record(lobby_id)
    if lobby is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    if username not in lobby.usernames:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User is not in this lobby",
        )
    if not remove_lobby_player_record(lobby_id, username):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby or user not found",
        )


@router.post(
    "/vote",
    responses={
        400: {"description": "Lobby is not in the voting state"},
        401: {"description": "Unauthorized"},
        403: {"description": "User is not a lobby member"},
        404: {"description": "Lobby not found"},
    },
)
async def vote(
    lobby_id: str,
    suspect_username: str,
    user: AuthUser,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> dict[str, str | int]:
    lobby = get_lobby_record(lobby_id)
    if lobby is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    if lobby.state != "voting":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Lobby is not in the voting state",
        )
    if user.sub not in lobby.usernames:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only lobby members can vote",
        )

    suspect_username = suspect_username.lower()
    if suspect_username not in lobby.usernames or suspect_username == user.sub:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Votes must be for another player in this lobby",
        )
    round_id = submit_lobby_vote(lobby_id, user.sub, suspect_username)
    if round_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Lobby is no longer accepting votes",
        )

    base_url = os.getenv("ORCHESTRATOR_API_URL")
    if not base_url:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Orchestrator URL is not configured")
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{base_url.rstrip('/')}/votes/{lobby_id}/advance",
                params={"round": round_id},
                headers={
                    "Authorization": user.header,
                    "X-Trace-ID": trace_id or "no-trace-id",
                },
            )
            response.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Vote saved but Orchestrator notification failed; retry the vote") from exc

    return {
        "username": user.sub,
        "suspect_username": suspect_username,
        "round": round_id,
    }
