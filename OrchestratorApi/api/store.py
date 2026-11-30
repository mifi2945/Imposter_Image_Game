from fastapi import Request
from redis.asyncio import Redis

from .models import Game


GAME_TTL_SECONDS = 60 * 60 * 4


class GameStore:
    def __init__(self, client: Redis):
        self.client = client

    async def get(self, lobby_id: str) -> Game | None:
        value = await self.client.get(f"game:{lobby_id}")
        return Game.model_validate_json(value) if value is not None else None

    async def create(self, game: Game) -> bool:
        return bool(
            await self.client.set(
                f"game:{game.lobby_id}",
                game.model_dump_json(),
                ex=GAME_TTL_SECONDS,
                nx=True,
            )
        )


def get_game_store(request: Request) -> GameStore:
    return request.app.state.game_store
