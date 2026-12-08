from fastapi import APIRouter, Body, Header, HTTPException, Path, Query, status

from util.auth import AuthUser
from database import (
    get_lobby_round,
    get_lobby_state as get_lobby_state_record,
    get_lobby_usernames,
    get_lobby_votes,
    set_lobby_round,
    set_lobby_state,
)

router = APIRouter(prefix="/{lobby_id}")


@router.get("/state", responses={404: {"description": "Lobby not found"}})
async def get_lobby_state(
    lobby_id: str,
    auth: AuthUser,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> dict[str, str]:
    if auth is None or auth.role != "service":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied",
        )
    state = get_lobby_state_record(lobby_id)
    if state is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    return {"state": state}


@router.put("/state", responses={404: {"description": "Lobby not found"}})
async def update_lobby_state(
    lobby_id: str,
    state: str = Body(embed=True),
    auth: AuthUser = None,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> dict[str, str]:
    if auth is None or auth.role != "service":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied",
        )
    if not set_lobby_state(lobby_id, state):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    return {"state": state}


@router.get("/round", responses={404: {"description": "Lobby not found"}})
async def get_lobby_round_route(
    lobby_id: str,
    auth: AuthUser,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> dict[str, int]:
    if auth is None or auth.role != "service":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied",
        )
    round_id = get_lobby_round(lobby_id)
    if round_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    return {"round": round_id}


@router.put("/round", responses={404: {"description": "Lobby not found"}})
async def update_lobby_round(
    lobby_id: str,
    round: int = Body(embed=True, ge=0),
    auth: AuthUser = None,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> dict[str, int]:
    if auth is None or auth.role != "service":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied",
        )
    if not set_lobby_round(lobby_id, round):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    return {"round": round}


@router.get("/users", responses={404: {"description": "Lobby not found"}})
async def get_lobby_users(
    lobby_id: str,
    auth: AuthUser = None,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> dict[str, list[str]]:
    if auth is None or auth.role != "service":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied",
        )
    usernames = get_lobby_usernames(lobby_id)
    if usernames is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    return {"usernames": usernames}


@router.get("/votes", responses={404: {"description": "Lobby not found"}})
async def get_votes(
    lobby_id: str,
    round_id: int | None = Query(default=None, ge=0),
    auth: AuthUser = None,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> dict[str, str]:
    if auth is None or auth.role != "service":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied",
        )
    votes = get_lobby_votes(lobby_id, round_id)
    if votes is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    return votes


@router.get("/votes/{round}", responses={404: {"description": "Lobby not found"}})
async def get_votes_for_round(
    lobby_id: str,
    round: int = Path(ge=0),
    auth: AuthUser = None,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> dict[str, str]:
    if auth is None or auth.role != "service":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied",
        )
    votes = get_lobby_votes(lobby_id, round)
    if votes is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    return votes
