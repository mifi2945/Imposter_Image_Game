from fastapi import APIRouter, HTTPException, status

from objects.lobby import Lobby, LobbyInfo
from database import (
    create_lobby as create_lobby_record,
    get_lobbies as get_lobby_records,
    get_user_lobby_id,
)
from util.auth import AuthUser

from routes.lobby_orchestrator_router import router as orchestrator_router
from routes.lobby_player_router import router as player_router
from routes.lobby_router import router as lobby_router

router = APIRouter(tags=["lobbies"], prefix="/lobbies")
router.include_router(lobby_router)
router.include_router(orchestrator_router)
router.include_router(player_router)

@router.get(
    "/",
    response_model=list[Lobby],
    responses={401: {"description": "Unauthorized"}},
)
async def get_lobbies(user: AuthUser) -> list[Lobby]:
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not a valid user",
        )
    return get_lobby_records()

@router.post(
    "/new",
    status_code=status.HTTP_201_CREATED,
    response_model=Lobby,
    responses={
        400: {"description": "User is already in a lobby"},
        401: {"description": "Unauthorized"},
    },
)
async def create_lobby(body: LobbyInfo, user: AuthUser) -> Lobby:
    if (not user):
        raise HTTPException(status=status.HTTP_401_UNAUTHORIZED, detail="Not a valid user")
    if get_user_lobby_id(user.sub):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User is already in a lobby",
        )

    lobby_info = body.model_copy(update={"host_username": user.sub})
    _, lobby = create_lobby_record(lobby_info)
    return lobby
