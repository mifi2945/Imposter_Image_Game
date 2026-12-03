from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field, field_validator

from ..auth import AuthUser
from ..proxies.chat import ChatProxy, get_chat_proxy

router = APIRouter(prefix="/message", tags=["Messages"])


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


@router.post("/chat", status_code=status.HTTP_201_CREATED)
async def send_chat_message(
	body: ChatRequest,
	_user: AuthUser,
	authorization: Annotated[str, Header()],
	chat: Annotated[ChatProxy, Depends(get_chat_proxy)],
) -> dict:
	try:
		return await chat.send_message(body.lobby_id, body.message, authorization)
	except httpx.HTTPStatusError as exc:
		try:
			detail = exc.response.json().get("detail", "Chat request failed")
		except ValueError:
			detail = "Chat request failed"
		raise HTTPException(exc.response.status_code, detail) from exc
	except httpx.HTTPError as exc:
		raise HTTPException(
			status.HTTP_503_SERVICE_UNAVAILABLE,
			"Chat service unavailable",
		) from exc
