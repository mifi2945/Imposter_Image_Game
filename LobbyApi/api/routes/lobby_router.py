from fastapi import APIRouter, Header, HTTPException, status

from util.auth import AuthUser
from database import get_lobby as get_lobby_record
from objects.lobby import Lobby

router = APIRouter(prefix="/{lobby_id}")

@router.get(
    "",
    response_model=Lobby,
    responses={404: {"description": "Lobby not found"}},
)
@router.get("/", response_model=Lobby, include_in_schema=False)
async def get_lobby(
    lobby_id: str,
    auth: AuthUser = None,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> Lobby:
    if auth is None or auth.role not in ["service", "user", "admin"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied",
        )
    lobby = get_lobby_record(lobby_id)
    if lobby is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    return lobby
