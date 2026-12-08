from fastapi import APIRouter, Header, HTTPException, status

from objects.lobby import Lobby, LobbyInfo
from database import (
    create_lobby as create_lobby_record,
    get_lobbies as get_lobby_records,
    get_user_lobby_id,
    delete_lobby as delete_lobby_record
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
async def get_lobbies(
    user: AuthUser,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> list[Lobby]:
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
async def create_lobby(
    body: LobbyInfo,
    user: AuthUser,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> Lobby:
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

@router.delete("/", responses={404: {"description": "Lobby not found"}})
async def delete_lobby(
    lobby_id: str,
    auth: AuthUser = None,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> dict[str, str]:
    if auth is None or auth.role not in ["service", "admin"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied",
        )
    if not delete_lobby_record(lobby_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    return {"detail": "Lobby deleted successfully"}