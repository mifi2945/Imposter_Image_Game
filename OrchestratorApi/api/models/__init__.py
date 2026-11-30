"""Models used by the Orchestrator API."""

from enum import Enum
from uuid import UUID

from pydantic import BaseModel


class Player(BaseModel):
    username: str
    favorite_minion: str | None = None


class GameState(str, Enum):
    WAITING_FOR_PLAYERS = "waiting_for_players"
    ASSIGNING_ROLES = "assigning_roles"
    PENDING_ANSWERS = "pending_answers"
    VOTING = "voting"


class Question(BaseModel):
    id: int
    category: str
    question: str


class Game(BaseModel):
    lobby_id: str
    round: int
    state: GameState
    usernames: list[str]
    impostor_username: str
    impostor_question: Question
    non_impostor_question: Question


class RoundQuestions(BaseModel):
    imposter_question: Question
    non_impostor_question: Question


class LobbyInfo(BaseModel):
    host_username: str


class LobbySnapshot(BaseModel):
    info: LobbyInfo
    state: str
    usernames: list[str]
    round: int


class GameStartResponse(BaseModel):
    lobby_id: str
    round: int
    state: GameState
    player_count: int


class PlayerQuestion(BaseModel):
    round: int
    is_impostor: bool
    question: Question


class UploadEvent(BaseModel):
    image_key: UUID
    user_id: int
    lobby_id: int
