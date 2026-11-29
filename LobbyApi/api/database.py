import os
import random
import string
import time
import uuid

import redis

from objects.lobby import LobbyInfo, Lobby

connection_params = {
    "host": os.getenv("REDIS_HOST", "redis"),
    "port": int(os.getenv("REDIS_PORT", "6379")),
}

LOBBY_TTL = 3600


def _get_redis_client() -> redis.Redis:
    return redis.Redis(**connection_params, db=0, decode_responses=True)


def create_lobby(lobby_info: LobbyInfo) -> tuple[str, Lobby]:
    lobby_id = str(uuid.uuid4())[:8]
    info_key = f"lobby:{lobby_id}:info"
    code_key = f"lobby:{lobby_id}:code"
    state_key = f"lobby:{lobby_id}:state"
    players_key = f"lobby:{lobby_id}:players"
    round_key = f"lobby:{lobby_id}:round"
    player_active_key = f"player:{lobby_info.host_username}:lobby"

    state = "waiting_for_players"
    round_num = 0
    code: str
    if lobby_info.private:
        code = ""
    else:
        code = ''.join(random.choices(string.ascii_uppercase, k=5))

    client = _get_redis_client()
    try:
        pipe = client.pipeline()
        info_mapping = {
            key: str(value) for key, value in lobby_info.model_dump().items()
        }
        pipe.hset(info_key, mapping=info_mapping)
        pipe.sadd(players_key, lobby_info.host_username)

        pipe.set(code_key, code, ex=LOBBY_TTL)
        pipe.set(state_key, state, ex=LOBBY_TTL)
        pipe.set(round_key, round_num, ex=LOBBY_TTL)

        pipe.zadd("lobbies:open", {lobby_id: time.time()})
        pipe.set(player_active_key, lobby_id, ex=LOBBY_TTL)

        pipe.expire(info_key, LOBBY_TTL)
        pipe.expire(players_key, LOBBY_TTL)
        pipe.execute()
    finally:
        client.close()

    lobby_object = Lobby(
        info=lobby_info,
        code=code,
        state=state,
        usernames=[lobby_info.host_username],
        round=round_num,
    )

    return lobby_id, lobby_object

def get_lobby(lobby_id: str) -> Lobby | None:
    info_key = f"lobby:{lobby_id}:info"
    code_key = f"lobby:{lobby_id}:code"
    state_key = f"lobby:{lobby_id}:state"
    players_key = f"lobby:{lobby_id}:players"
    round_key = f"lobby:{lobby_id}:round"

    client = _get_redis_client()
    try:
        pipe = client.pipeline()
        pipe.hgetall(info_key)
        pipe.get(code_key)
        pipe.get(state_key)
        pipe.smembers(players_key)
        pipe.get(round_key)
        info, code, state, usernames, round_num = pipe.execute()
    finally:
        client.close()

    if not info:
        return None
    if code is None or state is None or round_num is None:
        raise ValueError(f"Lobby {lobby_id} has incomplete data")

    return Lobby(
        info=LobbyInfo.model_validate(info),
        code=code,
        state=state,
        usernames=sorted(usernames),
        round=int(round_num),
    )


def get_user_lobby_id(username: str) -> str | None:
    client = _get_redis_client()
    try:
        return client.get(f"player:{username}:lobby")
    finally:
        client.close()


def get_lobbies() -> list[Lobby]:
    client = _get_redis_client()
    try:
        lobby_ids = client.zrange("lobbies:open", 0, -1)
    finally:
        client.close()

    lobbies = []
    for lobby_id in lobby_ids:
        lobby = get_lobby(lobby_id)
        if lobby is not None:
            lobbies.append(lobby)

    return lobbies