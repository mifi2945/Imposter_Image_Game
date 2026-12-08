from contextlib import asynccontextmanager

import httpx
import redis.asyncio as redis
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import Settings, get_settings
from .logging import attach_trace_id, install_request_logging
from .routers import game, health, message, votes
from .service_tokens import ServiceTokenProvider
from .store import GameStore


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings: Settings = app.state.settings
    async with httpx.AsyncClient(
        timeout=httpx.Timeout(30.0, pool=5.0),
        event_hooks={"request": [attach_trace_id]},
        limits=httpx.Limits(
            max_connections=settings.max_connections,
            max_keepalive_connections=settings.max_keepalive_connections,
        ),
    ) as client:
        app.state.http = client
        app.state.service_tokens = ServiceTokenProvider(client, settings)
        redis_client = redis.from_url(settings.redis_url, decode_responses=True)
        app.state.game_store = GameStore(redis_client)
        try:
            yield
        finally:
            await redis_client.aclose()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Orchestrator Service", lifespan=lifespan)
    app.state.settings = settings
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            origin.strip()
            for origin in settings.cors_origins.split(",")
            if origin.strip()
        ],
        allow_methods=["*"],
        allow_headers=["*"],
    )
    install_request_logging(app)
    app.include_router(health.router)
    app.include_router(message.router)
    app.include_router(game.router)
    app.include_router(votes.router)
    return app
