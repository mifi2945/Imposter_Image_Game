from fastapi import Request

from ..config import Settings
from .base import ServiceProxy


class ChatProxy(ServiceProxy):
    async def send_message(
        self,
        lobby_id: str,
        message: str,
        username: str,
    ) -> dict:
        response = await self.client.post(
            f"{self.base_url}/messages",
            json={"lobby_id": lobby_id, "message": message},
            headers={**(await self.service_tokens.headers()), "X-Acting-User": username},
        )
        response.raise_for_status()
        return response.json()


def get_chat_proxy(request: Request) -> ChatProxy:
    settings: Settings = request.app.state.settings
    if not settings.chat_api_url:
        raise RuntimeError("CHAT_API_URL must name the Chat service")
    return ChatProxy(
        request.app.state.http, settings.chat_api_url, request.app.state.service_tokens
    )
