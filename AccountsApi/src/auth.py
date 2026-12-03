from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .token_access import Token

bearer_scheme = HTTPBearer()


def verify_authenticated_token(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    claims = Token.verify_access_token(credentials.credentials)
    if claims is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid access token",
        )
    return claims