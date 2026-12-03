from collections.abc import Callable

from fastapi import Request
from redis.asyncio import Redis
from redis.exceptions import RedisError, WatchError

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

    async def update(self, lobby_id: str, change: Callable[[Game], Game]) -> Game | None:
        """Apply one game change across concurrent API instances."""
        key = f"game:{lobby_id}"
        for _ in range(10):
            async with self.client.pipeline() as pipe:
                try:
                    await pipe.watch(key)
                    value = await pipe.get(key)
                    if value is None:
                        return None
                    current = Game.model_validate_json(value)
                    updated = change(current)
                    if updated == current:
                        return current
                    pipe.multi()
                    pipe.set(key, updated.model_dump_json(), ex=GAME_TTL_SECONDS)
                    await pipe.execute()
                    return updated
                except WatchError:
                    continue
        raise RedisError("Too fast")

def get_game_store(request: Request) -> GameStore:
    return request.app.state.game_store
