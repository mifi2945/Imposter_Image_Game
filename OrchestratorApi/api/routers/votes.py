from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from redis.exceptions import RedisError

from ..game_logic import public_progress, record_lobby_votes, round_points
from ..logging import logger
from ..models import GameProgress, GameState
from ..proxies.accounts import AccountsProxy, get_accounts_proxy
from ..proxies.lobby import LobbyProxy, get_lobby_proxy
from ..store import GameStore, get_game_store
from .game import sync_lobby

router = APIRouter(prefix="/votes", tags=["Votes"])


@router.post("", status_code=status.HTTP_501_NOT_IMPLEMENTED)
async def submit_vote():
    """TODO: Record a player's vote for the impostor."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Voting is not implemented yet.",
    )


@router.post("/{lobby_id}/advance", response_model=GameProgress)
async def advance_after_lobby_vote(
    lobby_id: str,
    round: int,
    store: Annotated[GameStore, Depends(get_game_store)],
    lobby_proxy: Annotated[LobbyProxy, Depends(get_lobby_proxy)],
    accounts_proxy: Annotated[AccountsProxy, Depends(get_accounts_proxy)],
) -> GameProgress:
    try:
        votes = await lobby_proxy.get_votes(lobby_id, round)
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Lobby votes unavailable") from exc
    try:
        game = await store.update(
            lobby_id,
            lambda current: record_lobby_votes(current, round, votes),
        )
    except RedisError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Game state unavailable") from exc
    if game is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Game not found")
    if game.round == round and game.state == GameState.FINISHED:
        try:
            await accounts_proxy.award_round(lobby_id, round, round_points(game))
        except httpx.HTTPError as exc:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Round scoring unavailable") from exc
        logger.info("round_scored lobby_id=%s round=%s", lobby_id, round)
    await sync_lobby(lobby_proxy, game)
    logger.info(
        "votes_updated lobby_id=%s round=%s num_votes=%s state=%s",
        lobby_id, round, game.num_votes, game.state.value,
    )
    return public_progress(game)
