import pytest
from fastapi import HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials

from AccountsApi.src.auth import verify_authenticated_token
from AccountsApi.src.token_access import Token


@pytest.mark.parametrize("role", ["user", "admin"])
def test_verify_authenticated_token_accepts_user_roles(role):
    token = Token.create_access_token("alice", role)
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    claims = verify_authenticated_token(credentials)

    assert claims["sub"] == "alice"
    assert claims["role"] == role


def test_verify_authenticated_token_rejects_invalid_token():
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="invalid")

    with pytest.raises(HTTPException) as error:
        verify_authenticated_token(credentials)

    assert error.value.status_code == status.HTTP_401_UNAUTHORIZED