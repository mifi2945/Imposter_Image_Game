from fastapi import APIRouter, HTTPException, status

from database import get_lobby as get_lobby_record
from objects.lobby import Lobby

router = APIRouter(prefix="/{lobby_id}")

@router.get(
    "",
    response_model=Lobby,
    responses={404: {"description": "Lobby not found"}},
)
@router.get("/", response_model=Lobby, include_in_schema=False)
async def get_lobby(lobby_id: str) -> Lobby:
    # TODO: Verify jwt but also allow the orchestrator to access this route
    lobby = get_lobby_record(lobby_id)
    if lobby is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lobby not found",
        )
    return lobby
