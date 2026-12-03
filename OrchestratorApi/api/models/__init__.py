"""Models used by the Orchestrator API."""

from enum import Enum
from uuid import UUID

from pydantic import BaseModel, Field


class Player(BaseModel):
    username: str
    favorite_minion: str | None = None


class GameState(str, Enum):
    WAITING_FOR_PLAYERS = "waiting_for_players"
    ASSIGNING_ROLES = "assigning_roles"
    PENDING_ANSWERS = "pending_answers"
    VOTING = "voting"
    FINISHED = "finished"


class Question(BaseModel):
    id: int
    category: str
    question: str


class RoundQuestions(BaseModel):
    imposter_question: Question
    non_impostor_question: Question


class RoundResult(BaseModel):
    impostor_username: str
    votes: dict[str, str]


class Game(BaseModel):
    lobby_id: str
    round: int
    state: GameState
    usernames: list[str]
    impostor_username: str
    impostor_question: Question
    non_impostor_question: Question
    num_answers: int = 0
    num_votes: int = 0
    answer_image_keys: dict[str, UUID] = Field(default_factory=dict)
    used_question_ids: list[int] = Field(default_factory=list)
    round_result: RoundResult | None = None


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


class AnswerSubmission(BaseModel):
    round: int
    image_key: UUID


class GameProgress(BaseModel):
    lobby_id: str
    round: int
    state: GameState
    player_count: int
    num_answers: int
    num_votes: int
    answers: dict[str, UUID] | None = None
    actual_question: Question | None = None
    round_result: RoundResult | None = None


class UploadEvent(BaseModel):
    image_key: UUID
    lobby_id: str
    round: int
