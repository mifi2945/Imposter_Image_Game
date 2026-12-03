from fastapi import Request

from ..config import Settings
from .base import ServiceProxy


class AccountsProxy(ServiceProxy):
    async def sign_in_service_account(self, name: str, password: str) -> str:
        response = await self.client.post(
            f"{self.base_url}/sign_in_service_account",
            json={"name": name, "password": password},
        )
        response.raise_for_status()
        token = response.json().get("access_token")
        if not isinstance(token, str) or not token:
            raise ValueError("Accounts service sign-in response has no access token")
        return token

    async def get_public_key(self) -> str:
        response = await self.client.get(f"{self.base_url}/public_key")
        response.raise_for_status()
        payload = response.json()
        if isinstance(payload, dict):
            key = payload.get("key")
            if not isinstance(key, str):
                raise ValueError("Accounts public key payload is missing its PEM key")
            return key
        if not isinstance(payload, str):
            raise ValueError("Accounts public key payload must be PEM text")
        return payload

    async def award_points(self, username: str, points: int) -> None:
        """TODO: Accounts API does not yet expose an endpoint to award points."""
        raise NotImplementedError("Accounts points endpoint is not defined")


def get_accounts_proxy(request: Request) -> AccountsProxy:
    settings: Settings = request.app.state.settings
    if not settings.accounts_api_url:
        raise RuntimeError("ACCOUNTS_API_URL must name the Accounts service")
    return AccountsProxy(request.app.state.http, settings.accounts_api_url)
