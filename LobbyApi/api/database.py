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
        lobby_id=lobby_id,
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
        lobby_id=lobby_id,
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


def add_lobby_player(lobby_id: str, username: str) -> bool:
    info_key = f"lobby:{lobby_id}:info"
    players_key = f"lobby:{lobby_id}:players"
    player_active_key = f"player:{username}:lobby"

    client = _get_redis_client()
    try:
        if not client.exists(info_key):
            return False

        lobby_ttl = client.ttl(info_key)
        pipe = client.pipeline()
        pipe.sadd(players_key, username)
        pipe.set(
            player_active_key,
            lobby_id,
            ex=lobby_ttl if lobby_ttl > 0 else LOBBY_TTL,
        )
        pipe.execute()
        return True
    finally:
        client.close()


def remove_lobby_player(lobby_id: str, username: str) -> bool:
    info_key = f"lobby:{lobby_id}:info"
    code_key = f"lobby:{lobby_id}:code"
    state_key = f"lobby:{lobby_id}:state"
    players_key = f"lobby:{lobby_id}:players"
    round_key = f"lobby:{lobby_id}:round"
    player_active_key = f"player:{username}:lobby"

    client = _get_redis_client()
    try:
        info = client.hgetall(info_key)
        usernames = client.smembers(players_key)
        if not info or username not in usernames:
            return False

        round_id = client.get(round_key)
        votes_key = f"lobby:{lobby_id}:votes:{round_id}" if round_id is not None else None
        remaining_usernames = usernames - {username}
        votes = client.hgetall(votes_key) if votes_key is not None else {}
        pipe = client.pipeline()
        pipe.srem(players_key, username)
        if client.get(player_active_key) == lobby_id:
            pipe.delete(player_active_key)

        if not remaining_usernames:
            keys_to_delete = [info_key, code_key, state_key, players_key, round_key]
            if votes_key is not None:
                keys_to_delete.append(votes_key)
            pipe.delete(*keys_to_delete)
            pipe.zrem("lobbies:open", lobby_id)
        else:
            if info.get("host_username") == username:
                new_owner = sorted(remaining_usernames)[0]
                pipe.hset(info_key, "host_username", new_owner)

            if votes_key is not None:
                for voter, suspect in votes.items():
                    if voter == username or suspect == username:
                        pipe.hdel(votes_key, voter)

        pipe.execute()
        return True
    finally:
        client.close()


def set_lobby_state(lobby_id: str, state: str) -> bool:
    state_key = f"lobby:{lobby_id}:state"
    client = _get_redis_client()
    try:
        if not client.exists(state_key):
            return False
        return bool(client.set(state_key, state, keepttl=True))
    finally:
        client.close()


def get_lobby_state(lobby_id: str) -> str | None:
    client = _get_redis_client()
    try:
        return client.get(f"lobby:{lobby_id}:state")
    finally:
        client.close()


def get_lobby_round(lobby_id: str) -> int | None:
    info_key = f"lobby:{lobby_id}:info"
    round_key = f"lobby:{lobby_id}:round"
    client = _get_redis_client()
    try:
        if not client.exists(info_key):
            return None
        round_id = client.get(round_key)
        return int(round_id) if round_id is not None else None
    finally:
        client.close()


def set_lobby_round(lobby_id: str, round_id: int) -> bool:
    info_key = f"lobby:{lobby_id}:info"
    round_key = f"lobby:{lobby_id}:round"
    client = _get_redis_client()
    try:
        if not client.exists(info_key) or round_id < 0:
            return False
        return bool(client.set(round_key, round_id, keepttl=True))
    finally:
        client.close()


def get_lobby_usernames(lobby_id: str) -> list[str] | None:
    info_key = f"lobby:{lobby_id}:info"
    players_key = f"lobby:{lobby_id}:players"
    client = _get_redis_client()
    try:
        if not client.exists(info_key):
            return None
        return sorted(client.smembers(players_key))
    finally:
        client.close()


def get_lobby_votes(
    lobby_id: str,
    round_id: int | None = None,
) -> dict[str, str] | None:
    info_key = f"lobby:{lobby_id}:info"
    round_key = f"lobby:{lobby_id}:round"
    client = _get_redis_client()
    try:
        if not client.exists(info_key):
            return None
        if round_id is None:
            current_round = client.get(round_key)
            if current_round is None:
                return None
            round_id = int(current_round)
        votes_key = f"lobby:{lobby_id}:votes:{round_id}"
        return client.hgetall(votes_key)
    finally:
        client.close()


def submit_lobby_vote(
    lobby_id: str,
    username: str,
    suspect_username: str,
) -> int | None:
    info_key = f"lobby:{lobby_id}:info"
    state_key = f"lobby:{lobby_id}:state"
    players_key = f"lobby:{lobby_id}:players"
    round_key = f"lobby:{lobby_id}:round"

    client = _get_redis_client()
    try:
        if (
            not client.exists(info_key)
            or client.get(state_key) != "voting"
            or username == suspect_username
        ):
            return None

        usernames = client.smembers(players_key)
        if username not in usernames or suspect_username not in usernames:
            return None

        round_id = client.get(round_key)
        if round_id is None:
            return None
        votes_key = f"lobby:{lobby_id}:votes:{round_id}"
        lobby_ttl = client.ttl(info_key)
        votes_exist = client.exists(votes_key)
        pipe = client.pipeline()
        pipe.hset(votes_key, username, suspect_username)
        if not votes_exist and lobby_ttl >= 0:
            pipe.expire(votes_key, max(lobby_ttl, 1))
        pipe.execute()
        return int(round_id)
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

def delete_lobby(lobby_id: str) -> bool:
    info_key = f"lobby:{lobby_id}:info"
    code_key = f"lobby:{lobby_id}:code"
    state_key = f"lobby:{lobby_id}:state"
    players_key = f"lobby:{lobby_id}:players"
    round_key = f"lobby:{lobby_id}:round"

    client = _get_redis_client()
    try:
        usernames = client.smembers(players_key)
        if not usernames:
            return False

        round_id = client.get(round_key)
        votes_key = f"lobby:{lobby_id}:votes:{round_id}" if round_id is not None else None
        pipe = client.pipeline()
        pipe.delete(info_key, code_key, state_key, players_key, round_key)
        if votes_key is not None:
            pipe.delete(votes_key)
        for username in usernames:
            player_active_key = f"player:{username}:lobby"
            if client.get(player_active_key) == lobby_id:
                pipe.delete(player_active_key)
        pipe.zrem("lobbies:open", lobby_id)
        pipe.execute()
        return True
    finally:
        client.close()