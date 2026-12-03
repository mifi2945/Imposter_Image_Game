from pydantic import BaseModel

class LobbyInfo(BaseModel):
    """The configuration and info about the lobby: data that would be changed or read at low frequency"""
    name: str
    host_username: str
    created_at: str
    max_players: int
    private: bool

class Lobby(BaseModel):
    lobby_id: str
    info: LobbyInfo
    code: str
    state: str
    usernames: list[str]
    round: int