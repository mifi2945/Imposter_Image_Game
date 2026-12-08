from fastapi import Request

from ..config import Settings
from .base import ServiceProxy


class LobbyProxy(ServiceProxy):
    async def get_lobby(self, lobby_id: str) -> dict:
        response = await self.client.get(
            f"{self.base_url}/lobbies/{lobby_id}", headers=await self.service_tokens.headers()
        )
        response.raise_for_status()
        return response.json()

    async def set_state(self, lobby_id: str, state: str) -> None:
        response = await self.client.put(
            f"{self.base_url}/lobbies/{lobby_id}/state",
            json={"state": state},
            headers=await self.service_tokens.headers(),
        )
        response.raise_for_status()

    async def set_round(self, lobby_id: str, round_number: int) -> None:
        response = await self.client.put(
            f"{self.base_url}/lobbies/{lobby_id}/round",
            json={"round": round_number},
            headers=await self.service_tokens.headers(),
        )
        response.raise_for_status()

    async def get_votes(self, lobby_id: str, round_number: int) -> dict[str, str]:
        response = await self.client.get(
            f"{self.base_url}/lobbies/{lobby_id}/votes/{round_number}",
            headers=await self.service_tokens.headers(),
        )
        response.raise_for_status()
        return response.json()

def get_lobby_proxy(request: Request) -> LobbyProxy:
    settings: Settings = request.app.state.settings
    if not settings.lobby_api_url:
        raise RuntimeError("LOBBY_API_URL must name the Lobby service")
    return LobbyProxy(
        request.app.state.http, settings.lobby_api_url, request.app.state.service_tokens
    )
