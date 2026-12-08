"""Cache Orchestrator's Accounts service JWT for outbound calls."""

import asyncio
import time

import httpx
import jwt
from fastapi import HTTPException, status

from .config import Settings


SERVICE_TOKEN_CACHE_SECONDS = 7 * 24 * 60 * 60


class ServiceTokenProvider:
    def __init__(self, client: httpx.AsyncClient, settings: Settings):
        self.client = client
        self.settings = settings
        self._lock = asyncio.Lock()
        self._token: str | None = None
        self._expires_at = 0.0

    async def token(self) -> str:
        if self._token and time.time() < self._expires_at - 30:
            return self._token
        async with self._lock:
            if self._token and time.time() < self._expires_at - 30:
                return self._token
            if not self.settings.accounts_api_url or not self.settings.service_account_password:
                raise HTTPException(
                    status.HTTP_503_SERVICE_UNAVAILABLE,
                    "Orchestrator service account is not configured",
                )
            try:
                response = await self.client.post(
                    f"{self.settings.accounts_api_url.rstrip('/')}/sign_in_service_account",
                    json={
                        "name": self.settings.service_account_name,
                        "password": self.settings.service_account_password,
                    },
                )
                response.raise_for_status()
                token = response.json().get("access_token")
                if not isinstance(token, str) or not token:
                    raise ValueError("Accounts sign-in response has no access token")
                claims = jwt.decode(
                    token, options={"verify_signature": False, "verify_exp": False}
                )
                expires_at = claims.get("exp")
                if not isinstance(expires_at, (int, float)):
                    raise ValueError("Service token has no expiration")
            except (httpx.HTTPError, ValueError, jwt.InvalidTokenError, KeyError) as exc:
                raise HTTPException(
                    status.HTTP_503_SERVICE_UNAVAILABLE, "Service account sign-in failed"
                ) from exc
            self._token = token
            self._expires_at = min(expires_at, time.time() + SERVICE_TOKEN_CACHE_SECONDS)
            return token

    async def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {await self.token()}"}
