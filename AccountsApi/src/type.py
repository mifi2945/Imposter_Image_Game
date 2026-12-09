from pydantic import BaseModel, Field
from enum import Enum
import datetime
from typing import Annotated

class Role(str, Enum):
    USER = "user"
    ADMIN = "admin"
    SERVICE = "service"

class Account(BaseModel):
    username: str = Field(min_length=3, max_length=111, pattern=r'^\w+$')
    password: str = Field(min_length=5, max_length=111, pattern=r'^[\w!?$-]+$')

class RefreshBody(BaseModel):
    username: str = Field(min_length=3, max_length=111, pattern=r'^\w+$')
    refresh_token: str

class AccountStat(BaseModel):
    username: str = Field(min_length=3, max_length=111, pattern=r'^\w+$')
    points: int = Field(ge=0)

class RoundAward(BaseModel):
    lobby_id: str = Field(min_length=1, pattern=r'^[A-Za-z0-9_-]+$')
    round: int = Field(ge=1)
    points: dict[str, Annotated[int, Field(gt=0)]] = Field(min_length=1, max_length=499)

class AccountDB(BaseModel):
    role: Role = Role.USER
    password: str
    refresh_token: str
    expires: str
    points: int = Field(ge=0, default=0)

class JWT(BaseModel):
    sub: str
    exp: datetime.datetime
    role: Role


class ServiceAccount(BaseModel):
    name: str
    password: str = Field(min_length=5, max_length=111, pattern=r'^[\w!?$-]+$')
