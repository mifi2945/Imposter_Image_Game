from fastapi import APIRouter, HTTPException, status

from objects.lobby import Lobby, NewLobbyRequestBody
from util.auth import AuthUser
from util.misc import not_implemented

from lobbies_router import router as lobby_router

router = APIRouter(tags=["lobbies"], prefix="/lobbies")
router.include_router(lobby_router)

@router.get(
    "/",
    response_model=list[Lobby],
    responses={401: {"description": "Unauthorized"}},
)
async def get_lobbies(user: AuthUser) -> list[Lobby]:
    not_implemented()

@router.post(
    "/new",
    status_code=status.HTTP_201_CREATED,
    response_model=Lobby,
    responses={
        400: {"description": "Validation failed"},
        401: {"description": "Unauthorized"},
        501: {"description": "Not implemented"},
    },
)
async def create_lobby(body: NewLobbyRequestBody, user: AuthUser) -> Lobby:
    if (not user):
        raise HTTPException(status=status.HTTP_401_UNAUTHORIZED, detail="Not a valid user")
    # TODO enforce single lobby per user
    # TODO create lobby
    not_implemented()
