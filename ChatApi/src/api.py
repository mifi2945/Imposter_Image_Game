import asyncio
import json
import os
import re
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Annotated
from urllib.parse import quote
from uuid import uuid4

import httpx
import jwt
import redis.asyncio as redis
from fastapi import Depends, FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, ValidationError, field_validator
from redis.exceptions import RedisError

from . import request_logging


ACCOUNTS_API_URL = os.environ.get("ACCOUNTS_API_URL", "http://accounts-api:8000").rstrip("/")
LOBBY_API_URL = os.environ.get("LOBBY_API_URL", "http://lobby-api:8080").rstrip("/")
REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379/0")
CHAT_HISTORY_LIMIT = 100
CHAT_HISTORY_TTL_SECONDS = 86400
bearer_scheme = HTTPBearer(auto_error=False)


class ChatRequest(BaseModel):
    lobby_id: str = Field(min_length=1, max_length=100)
    message: str = Field(min_length=1, max_length=500)

    @field_validator("message")
    @classmethod
    def strip_message(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message cannot be blank")
        return value


class ChatMessage(BaseModel):
    id: str
    lobby_id: str
    username: str
    message: str
    created_at: datetime


class UserClaims(BaseModel):
    sub: str
    exp: int
    role: str


class ChatStore:
    def __init__(self, client: redis.Redis):
        self.client = client

    @staticmethod
    def _history_key(lobby_id: str) -> str:
        return f"chat:{lobby_id}:history"

    @staticmethod
    def _channel(lobby_id: str) -> str:
        return f"chat:{lobby_id}:events"

    async def add(self, message: ChatMessage) -> None:
        key = self._history_key(message.lobby_id)
        payload = message.model_dump_json()
        pipeline = self.client.pipeline(transaction=True)
        pipeline.rpush(key, payload)
        pipeline.ltrim(key, -CHAT_HISTORY_LIMIT, -1)
        pipeline.expire(key, CHAT_HISTORY_TTL_SECONDS)
        pipeline.publish(self._channel(message.lobby_id), payload)
        await pipeline.execute()

    async def history(self, lobby_id: str) -> list[ChatMessage]:
        items = await self.client.lrange(
            self._history_key(lobby_id), -CHAT_HISTORY_LIMIT, -1
        )
        return [ChatMessage.model_validate_json(item) for item in items]


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.redis = redis.from_url(REDIS_URL, decode_responses=True)
    async with httpx.AsyncClient(timeout=httpx.Timeout(5.0)) as client:
        app.state.http = client
        try:
            yield
        finally:
            await app.state.redis.aclose()


app = FastAPI(title="Chat Service", lifespan=lifespan)

_VALID_TRACE_ID = re.compile(r"[A-Za-z0-9._-]{1,128}\Z")


@app.middleware("http")
async def log_requests(request: Request, call_next):
    supplied_trace_id = request.headers.get("X-Trace-ID", "")
    trace_id = (
        supplied_trace_id
        if _VALID_TRACE_ID.fullmatch(supplied_trace_id)
        else uuid4().hex
    )
    request.state.trace_id = trace_id

    try:
        response = await call_next(request)
    except Exception:
        request_logging.log(
            f"request_failed method={request.method} path={request.url.path}",
            trace_id,
            request_logging.LogLevel.ERROR,
        )
        raise

    level = (
        request_logging.LogLevel.ERROR
        if response.status_code >= 500
        else request_logging.LogLevel.WARN
        if response.status_code >= 400
        else request_logging.LogLevel.INFO
    )
    request_logging.log(
        f"request method={request.method} path={request.url.path} status={response.status_code}",
        trace_id,
        level,
    )
    response.headers["X-Trace-ID"] = trace_id
    return response


async def authenticate_token(token: str, client: httpx.AsyncClient) -> UserClaims:
    try:
        response = await client.get(f"{ACCOUNTS_API_URL}/public_key")
        response.raise_for_status()
        key_info = response.json()
        claims = jwt.decode(
            token,
            key_info["key"],
            algorithms=[key_info.get("alg", "ES256")],
            options={"require": ["exp", "sub", "role"]},
        )
        user = UserClaims.model_validate(claims)
        return UserClaims(sub=user.sub.lower(), exp=user.exp, role=user.role.lower())
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Accounts service unavailable",
        ) from exc
    except (jwt.InvalidTokenError, KeyError, TypeError, ValidationError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid access token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


async def get_current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> UserClaims:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return await authenticate_token(credentials.credentials, request.app.state.http)


async def ensure_lobby_member(
    lobby_id: str,
    username: str,
    authorization: str,
    client: httpx.AsyncClient,
) -> None:
    try:
        response = await client.get(
            f"{LOBBY_API_URL}/lobbies/{quote(lobby_id, safe='')}",
            headers={"Authorization": authorization},
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Lobby service unavailable",
        ) from exc

    if response.status_code == status.HTTP_404_NOT_FOUND:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lobby not found")
    if response.is_error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Lobby service unavailable",
        )

    usernames = response.json().get("usernames", [])
    if username not in {member.lower() for member in usernames}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this lobby",
        )


@app.post("/messages", response_model=ChatMessage, status_code=status.HTTP_201_CREATED)
async def send_message(
    body: ChatRequest,
    request: Request,
    user: Annotated[UserClaims, Depends(get_current_user)],
    x_acting_user: Annotated[str | None, Header()] = None,
) -> ChatMessage:
    if user.role == "service":
        if not x_acting_user or not x_acting_user.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Service account must identify the message author",
            )
        author = x_acting_user.strip().lower()
    else:
        author = user.sub
    await ensure_lobby_member(
        body.lobby_id, author, request.headers["Authorization"], request.app.state.http
    )
    message = ChatMessage(
        id=str(uuid4()),
        lobby_id=body.lobby_id,
        username=author,
        message=body.message,
        created_at=datetime.now(timezone.utc),
    )
    try:
        await ChatStore(request.app.state.redis).add(message)
    except RedisError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Chat storage unavailable",
        ) from exc
    return message


@app.websocket("/ws/{lobby_id}")
async def chat_updates(websocket: WebSocket, lobby_id: str) -> None:
    await websocket.accept()
    try:
        auth_message = await asyncio.wait_for(websocket.receive_json(), timeout=5)
        token = auth_message.get("access_token") if isinstance(auth_message, dict) else None
        if not isinstance(token, str) or not token:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token required")
        user = await authenticate_token(token, websocket.app.state.http)
        await ensure_lobby_member(lobby_id, user.sub, f"Bearer {token}", websocket.app.state.http)
    except WebSocketDisconnect:
        return
    except asyncio.TimeoutError:
        await websocket.close(code=4401, reason="Authentication timed out")
        return
    except HTTPException as exc:
        close_code = {
            status.HTTP_401_UNAUTHORIZED: 4401,
            status.HTTP_403_FORBIDDEN: 4403,
            status.HTTP_404_NOT_FOUND: 4404,
            status.HTTP_503_SERVICE_UNAVAILABLE: 1013,
        }.get(exc.status_code, 1011)
        await websocket.close(code=close_code, reason=str(exc.detail)[:120])
        return
    except (ValueError, AttributeError):
        await websocket.close(code=4401, reason="Invalid authentication message")
        return

    client: redis.Redis = websocket.app.state.redis
    pubsub = client.pubsub()
    try:
        await pubsub.subscribe(ChatStore._channel(lobby_id))
        history = await ChatStore(client).history(lobby_id)
        await websocket.send_json({"type": "history", "messages": [item.model_dump(mode="json") for item in history]})

        async def forward_messages() -> None:
            while True:
                event = await pubsub.get_message(
                    ignore_subscribe_messages=True,
                    timeout=1.0,
                )
                if event is not None and event.get("type") == "message":
                    await websocket.send_json(
                        {"type": "message", "message": json.loads(event["data"])}
                    )

        forwarder = asyncio.create_task(forward_messages())
        try:
            while True:
                await websocket.receive_text()
        except WebSocketDisconnect:
            pass
        finally:
            forwarder.cancel()
            await asyncio.gather(forwarder, return_exceptions=True)
    except RedisError:
        await websocket.close(code=1013, reason="Chat storage unavailable")
    finally:
        await pubsub.unsubscribe(ChatStore._channel(lobby_id))
        await pubsub.aclose()


@app.get("/health")
def health_check():
    return {"status": "ok", "message": "Chat service is healthy"}
