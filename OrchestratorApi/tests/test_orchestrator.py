import asyncio
from uuid import UUID

import httpx
import pytest
from fastapi import Request
from fastapi.testclient import TestClient

from api.config import Settings
from api.main import create_app
from api.auth import TokenClaims, get_current_user
from api.models import GameState
from api.proxies.accounts import AccountsProxy, get_accounts_proxy
from api.proxies.chat import ChatProxy
from api.proxies.files import FilesProxy, get_files_proxy
from api.proxies.lobby import LobbyProxy
from api.proxies.lobby import get_lobby_proxy
from api.proxies.questions import QuestionsProxy
from api.proxies.questions import get_questions_proxy
from api.store import get_game_store


IMAGE_KEY = UUID("12345678-1234-1234-1234-123456789abc")


def test_health_and_existing_route_stubs():
    with TestClient(create_app()) as client:
        assert client.get("/").json() == {"service": "orchestrator", "status": "ok"}
        assert client.get("/openapi.json").json()["info"]["title"] == "Orchestrator Service"

        for path in (
            "/game/answer",
            "/votes",
        ):
            assert client.post(path).status_code == 501
        assert client.post("/message/chat").status_code == 401

        assert client.post("/game/upload", json={}).status_code == 401
        assert client.post(
            "/game/upload",
            json={"imageKey": str(IMAGE_KEY), "userId": 1, "lobbyId": 2},
        ).status_code == 401
        response = client.post(
            "/game/upload",
            json={"image_key": str(IMAGE_KEY), "lobby_id": "abcd1234", "round": 1},
        )
        assert response.status_code == 401


def test_proxy_factory_uses_app_settings_and_shared_client():
    app = create_app()
    app.state.settings = Settings(files_api_url=None)
    request = Request({"type": "http", "app": app})

    with pytest.raises(RuntimeError, match="FILES_API_URL"):
        get_files_proxy(request)

    app.state.settings = Settings(files_api_url="http://files.local/")
    with TestClient(app):
        proxy = get_files_proxy(request)
        assert proxy.client is app.state.http
        assert proxy.base_url == "http://files.local"


def test_uppercase_service_url_environment_variable(monkeypatch):
    monkeypatch.setenv("FILES_API_URL", "http://files.from-env")
    assert Settings().files_api_url == "http://files.from-env"


def test_known_proxy_routes_and_auth_header():
    calls = []

    def handle(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.url.path == f"/files/{IMAGE_KEY}" and request.method == "GET":
            return httpx.Response(200, content=b"image", headers={"content-type": "image/png"})
        if request.url.path == "/public_key":
            return httpx.Response(200, json="PUBLIC KEY")
        if request.url.path == "/sign_in_service_account":
            return httpx.Response(200, json={"access_token": "service-token"})
        if request.url.path == "/lobbies/42":
            return httpx.Response(200, json={"code": "ABCD"})
        if request.url.path == "/lobbies/42/votes/1":
            return httpx.Response(200, json={"alice": "bob"})
        if request.url.path == "/questions/round":
            return httpx.Response(200, json={"imposter_question": {"id": 1}})
        if request.url.path == "/questions/":
            return httpx.Response(200, json=[])
        if request.url.path == "/messages" and request.method == "POST":
            return httpx.Response(201, json={"message": "hello"})
        return httpx.Response(204)

    async def exercise():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
            files = FilesProxy(client, "http://files.local/")
            assert await files.get_image(IMAGE_KEY) == (b"image", "image/png")
            await files.delete_image(IMAGE_KEY)
            lobby = LobbyProxy(client, "http://lobby.local")
            assert await lobby.get_lobby("42") == {"code": "ABCD"}
            await lobby.set_round("42", 1)
            await lobby.set_state("42", "voting")
            assert await lobby.get_votes("42", 1) == {"alice": "bob"}
            assert await QuestionsProxy(client, "http://questions.local").get_round_question("token", [1, 2]) == {
                "imposter_question": {"id": 1}
            }
            accounts = AccountsProxy(client, "http://accounts.local")
            assert await accounts.get_public_key() == "PUBLIC KEY"
            assert await accounts.sign_in_service_account("accounts", "test-password") == "service-token"
            chat_message = await ChatProxy(client, "http://chat.local").send_message(
                "42", "hello", "Bearer token"
            )
            assert chat_message["message"] == "hello"

    asyncio.run(exercise())

    assert [(request.method, request.url.path) for request in calls] == [
        ("GET", f"/files/{IMAGE_KEY}"),
        ("DELETE", f"/files/{IMAGE_KEY}"),
        ("GET", "/lobbies/42"),
        ("PUT", "/lobbies/42/round"),
        ("PUT", "/lobbies/42/state"),
        ("GET", "/lobbies/42/votes/1"),
        ("GET", "/questions/round"),
        ("GET", "/public_key"),
        ("POST", "/sign_in_service_account"),
        ("POST", "/messages"),
    ]
    assert calls[6].headers["authorization"] == "Bearer token"
    assert list(calls[6].url.params.multi_items()) == [("exclude_ids", "1"), ("exclude_ids", "2")]
    assert calls[9].headers["authorization"] == "Bearer token"
    assert calls[9].content == b'{"lobby_id":"42","message":"hello"}'
    assert calls[3].content == b'{"round":1}'
    assert calls[4].content == b'{"state":"voting"}'
    assert calls[8].content == b'{"name":"accounts","password":"test-password"}'


def test_start_assigns_one_impostor_and_only_returns_each_players_question():
    class FakeLobby:
        def __init__(self):
            self.state = "starting"
            self.round = 0
            self.votes = {}
            self.usernames = ["host", "alice", "bob", "charlie"]

        async def get_lobby(self, lobby_id):
            assert lobby_id == "abcd1234"
            return {
                "info": {"host_username": "host"},
                "state": self.state,
                "usernames": self.usernames,
                "round": self.round,
            }

        async def set_state(self, lobby_id, state):
            self.state = state

        async def set_round(self, lobby_id, round_number):
            self.round = round_number

        async def get_votes(self, lobby_id, round_number):
            return self.votes.get(round_number, {}).copy()

    class FakeQuestions:
        calls = 0

        async def get_round_question(self, token, excluded_ids=None):
            assert token == "service-token"
            self.calls += 1
            assert excluded_ids == {1: [], 2: [1, 2], 3: [1, 2, 3, 4]}[self.calls]
            if self.calls == 3:
                request = httpx.Request("GET", "http://questions.local/questions/round")
                response = httpx.Response(404, request=request)
                raise httpx.HTTPStatusError("No unused pair", request=request, response=response)
            question_ids = (1, 2) if self.calls == 1 else (3, 4)
            return {
                "imposter_question": {"id": question_ids[0], "category": "food", "question": "Impostor?"},
                "non_impostor_question": {"id": question_ids[1], "category": "food", "question": "Regular?"},
            }

    class FakeStore:
        game = None

        async def get(self, lobby_id):
            return self.game

        async def create(self, game):
            if self.game is not None:
                return False
            self.game = game
            return True

        async def update(self, lobby_id, change):
            self.game = change(self.game)
            return self.game

    class FakeAccounts:
        calls = 0

        async def sign_in_service_account(self, name, password):
            assert (name, password) == ("accounts", "test-password")
            self.calls += 1
            return "service-token"

    app = create_app()
    app.state.settings = Settings(service_account_password="test-password")
    store = FakeStore()
    lobby = FakeLobby()
    questions = FakeQuestions()
    accounts = FakeAccounts()
    current_user = {"sub": "host", "role": "user"}
    app.dependency_overrides[get_current_user] = lambda: TokenClaims(
        sub=current_user["sub"], exp=9999999999, role=current_user["role"]
    )
    app.dependency_overrides[get_lobby_proxy] = lambda: lobby
    app.dependency_overrides[get_questions_proxy] = lambda: questions
    app.dependency_overrides[get_accounts_proxy] = lambda: accounts
    app.dependency_overrides[get_game_store] = lambda: store

    with TestClient(app) as client:
        app.state.settings.service_account_password = None
        assert client.post("/game/startGame/abcd1234", headers={"Authorization": "Bearer player-token"}).status_code == 503
        assert accounts.calls == questions.calls == 0
        app.state.settings.service_account_password = "test-password"
        response = client.post("/game/startGame/abcd1234", headers={"Authorization": "Bearer player-token"})
        assert response.status_code == 200
        assert response.json() == {
            "lobby_id": "abcd1234",
            "round": 1,
            "state": GameState.PENDING_ANSWERS.value,
            "player_count": 4,
        }
        assert (lobby.state, lobby.round) == ("pending_answers", 1)
        assert store.game.impostor_username in store.game.usernames
        assert questions.calls == 1
        assert accounts.calls == 1
        assert client.post("/game/startGame/abcd1234", headers={"Authorization": "Bearer player-token"}).json() == response.json()
        assert questions.calls == 1
        assert accounts.calls == 1

        for username in store.game.usernames:
            current_user["sub"] = username
            question = client.get("/game/abcd1234/question")
            assert question.status_code == 200
            expected_id = 1 if username == store.game.impostor_username else 2
            assert question.json()["question"]["id"] == expected_id
            assert question.json()["is_impostor"] == (username == store.game.impostor_username)

        current_user["sub"] = "outsider"
        assert client.get("/game/abcd1234/question").status_code == 403
        assert client.post("/game/startGame/abcd1234", headers={"Authorization": "Bearer player-token"}).status_code == 403

        for index, username in enumerate(store.game.usernames, start=1):
            current_user["sub"] = username
            response = client.post("/game/upload", json={
                "lobby_id": "abcd1234", "round": 1,
                "image_key": f"00000000-0000-0000-0000-{index:012d}",
            })
            assert response.status_code == 200
            assert response.json()["num_answers"] == index
        assert store.game.state == GameState.VOTING
        assert lobby.state == "voting"

        for username in store.game.usernames:
            suspect = next(other for other in store.game.usernames if other != username)
            lobby.votes.setdefault(1, {})[username] = suspect
            response = client.post("/votes/abcd1234/advance?round=1")
            assert response.status_code == 200
        assert store.game.round == 1
        assert store.game.state == GameState.FINISHED
        assert (lobby.state, lobby.round) == ("finished", 1)
        finished_progress = client.post("/votes/abcd1234/advance?round=1").json()
        assert finished_progress["state"] == "finished"
        assert finished_progress["round_result"] == {
            "impostor_username": store.game.impostor_username,
            "votes": lobby.votes[1],
        }
        status_response = client.get("/game/abcd1234/status")
        assert status_response.status_code == 200
        assert status_response.json()["round"] == 1
        assert status_response.json()["round_result"] == finished_progress["round_result"]

        current_user["sub"] = "outsider"
        assert client.post("/game/abcd1234/next-round").status_code == 403
        current_user["sub"] = "host"
        next_response = client.post("/game/abcd1234/next-round")
        assert next_response.status_code == 200
        assert next_response.json()["round"] == 1
        assert next_response.json()["state"] == "waiting_for_players"
        assert questions.calls == accounts.calls == 1
        assert store.game.num_answers == store.game.num_votes == 0
        assert store.game.round_result is None
        assert client.get("/game/abcd1234/status").json()["round_result"] is None
        assert sorted(store.game.used_question_ids) == [1, 2]
        assert (lobby.state, lobby.round) == ("waiting_for_players", 1)
        assert client.post("/game/abcd1234/next-round").status_code == 409
        assert client.get("/game/abcd1234/question").status_code == 409

        lobby.usernames = ["host", "alice", "bob", "dave"]
        current_user["sub"] = "dave"
        assert client.get("/game/abcd1234/status").status_code == 200
        current_user["sub"] = "charlie"
        assert client.get("/game/abcd1234/status").status_code == 403
        lobby.state = "starting"
        current_user["sub"] = "host"
        started = client.post("/game/startGame/abcd1234", headers={"Authorization": "Bearer player-token"})
        assert started.status_code == 200
        assert started.json()["round"] == 2
        assert started.json()["state"] == "pending_answers"
        assert store.game.usernames == sorted(lobby.usernames)
        assert questions.calls == accounts.calls == 2
        assert sorted(store.game.used_question_ids) == [1, 2, 3, 4]
        assert (lobby.state, lobby.round) == ("pending_answers", 2)

        for index, username in enumerate(store.game.usernames, start=5):
            current_user["sub"] = username
            assert client.post(
                "/game/abcd1234/answer",
                json={"round": 2, "image_key": f"00000000-0000-0000-0000-{index:012d}"},
            ).status_code == 200
        for username in store.game.usernames:
            suspect = next(other for other in store.game.usernames if other != username)
            lobby.votes.setdefault(2, {})[username] = suspect
            assert client.post("/votes/abcd1234/advance?round=2").status_code == 200
        assert store.game.state == GameState.FINISHED
        assert store.game.num_votes == len(store.game.usernames)
        assert lobby.state == "finished"
        current_user["sub"] = "host"
        assert client.post("/game/abcd1234/next-round").status_code == 200
        assert lobby.state == "waiting_for_players"
        lobby.state = "starting"
        exhausted = client.post("/game/startGame/abcd1234", headers={"Authorization": "Bearer player-token"})
        assert exhausted.status_code == 409
        assert exhausted.json()["detail"] == "No unused question pair is available"
        assert store.game.state == GameState.WAITING_FOR_PLAYERS
