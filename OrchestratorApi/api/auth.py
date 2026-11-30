from typing import Annotated

import httpx
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from .proxies.accounts import AccountsProxy, get_accounts_proxy


class TokenClaims(BaseModel):
    sub: str
    exp: int
    role: str


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(HTTPBearer())],
    accounts: Annotated[AccountsProxy, Depends(get_accounts_proxy)],
) -> TokenClaims:
    try:
        public_key = await accounts.get_public_key()
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Accounts service unavailable") from exc

    try:
        payload = jwt.decode(
            credentials.credentials,
            public_key,
            algorithms=["ES256"],
            options={"require": ["exp", "sub", "role"]},
        )
        claims = TokenClaims.model_validate(payload)
    except (jwt.InvalidTokenError, ValueError) as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid access token") from exc
    return TokenClaims(sub=claims.sub.lower(), exp=claims.exp, role=claims.role.lower())


AuthUser = Annotated[TokenClaims, Depends(get_current_user)]
