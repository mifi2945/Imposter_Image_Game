from fastapi import APIRouter, HTTPException, status
from util.auth import AuthUser
from util.misc import not_implemented
from objects.lobby import Lobby

router = APIRouter(prefix="/{lobby_id}")

@router.get(
    "/",
    response_model=Lobby,
    responses={
        401: {"description": "Unauthorized"},
        404: {"description": "Lobby not found"},
        501: {"description": "Not implemented"},
    },
)

async def get_lobby(lobby_id: str, user: AuthUser) -> Lobby:
    not_implemented()

@router.post(
    "/join/",
    responses={401: {"description": "Unauthorized"}, 501: {"description": "Not implemented"}},
)
async def join_lobby(lobby_id: int, user: AuthUser) -> None:
    not_implemented()


@router.post(
    "/start/",
    responses={401: {"description": "Unauthorized"}, 501: {"description": "Not implemented"}},
)
async def start_game(lobby_id: int, user: AuthUser) -> None:
    not_implemented()


@router.delete(
    "/removePlayer/{username}",
    responses={401: {"description": "Unauthorized"}, 501: {"description": "Not implemented"}},
)
async def remove_player(lobby_id: int, username: str, authUser: AuthUser) -> None:
    not_implemented()


@router.post(
    "/vote",
    responses={401: {"description": "Unauthorized"}, 501: {"description": "Not implemented"}},
)
async def vote(lobby_id: int, suspect_username: str, authUser: AuthUser) -> None:
    not_implemented()

@router.post(
    "/start",
    responses={401: {"description": "Unauthorized"}, 501: {"description": "Not implemented"}},
)
async def start_lobby(lobby_id: int, user: AuthUser) -> None:
    # TODO user must be current owner of lobby
    # TODO start the game
    not_implemented()