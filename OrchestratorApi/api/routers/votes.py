from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from redis.exceptions import RedisError

from ..auth import AuthUser
from ..game_logic import public_progress, record_vote
from ..models import GameProgress, GameState, VoteSubmission
from ..store import GameStore, get_game_store

router = APIRouter(prefix="/votes", tags=["Votes"])


@router.post("", status_code=status.HTTP_501_NOT_IMPLEMENTED)
async def submit_vote():
    """TODO: Record a player's vote for the impostor."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Voting is not implemented yet.",
    )


@router.post("/{lobby_id}", response_model=GameProgress)
async def submit_game_vote(
    lobby_id: str,
    submission: VoteSubmission,
    user: AuthUser,
    store: Annotated[GameStore, Depends(get_game_store)],
) -> GameProgress:
    try:
        game = await store.update(
            lobby_id,
            lambda current: record_vote(
                current, user.sub, submission.round, submission.suspect_username
            ),
        )
        if game is not None and game.state == GameState.ASSIGNING_ROLES:
            game = await store.advance_round(lobby_id)
    except RedisError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Game state unavailable") from exc
    if game is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Game not found")
    return public_progress(game)
