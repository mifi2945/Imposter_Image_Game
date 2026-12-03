from fastapi import FastAPI
from fastapi.testclient import TestClient

from objects.question import Question, RoundQuestion
from routes import questions_router
from util.auth import TokenClaims, get_current_user


def test_round_route_excludes_used_ids_and_accepts_service_role(monkeypatch):
    selected_ids = []

    async def select(excluded_ids):
        selected_ids.append(excluded_ids)
        return RoundQuestion(
            imposter_question=Question(id=3, category="food", question="Impostor?"),
            non_impostor_question=Question(id=4, category="food", question="Regular?"),
        )

    monkeypatch.setattr(questions_router, "select_round_questions", select)
    app = FastAPI()
    app.include_router(questions_router.router)
    identity = {"sub": "accounts", "role": "service"}
    app.dependency_overrides[get_current_user] = lambda: TokenClaims(
        sub=identity["sub"], role=identity["role"], exp=9999999999
    )

    with TestClient(app) as client:
        response = client.get("/questions/round?exclude_ids=1&exclude_ids=2")
        assert response.status_code == 200
        assert response.json()["imposter_question"]["id"] == 3
        assert selected_ids == [[1, 2]]

        identity["sub"] = "other-service"
        assert client.get("/questions/round").status_code == 200
        identity["role"] = "user"
        assert client.get("/questions/round").status_code == 403
        assert selected_ids == [[1, 2], []]


def test_round_route_reports_no_remaining_pair(monkeypatch):
    async def select(_excluded_ids):
        return None

    monkeypatch.setattr(questions_router, "select_round_questions", select)
    app = FastAPI()
    app.include_router(questions_router.router)
    app.dependency_overrides[get_current_user] = lambda: TokenClaims(
        sub="accounts", role="service", exp=9999999999
    )
    with TestClient(app) as client:
        assert client.get("/questions/round").status_code == 404
