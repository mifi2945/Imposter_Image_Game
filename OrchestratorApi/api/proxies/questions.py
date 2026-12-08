from fastapi import Request

from ..config import Settings
from .base import ServiceProxy


class QuestionsProxy(ServiceProxy):
    async def get_round_question(self, exclude_ids: list[int] | None = None) -> dict:
        """Request a round using Orchestrator's service account token."""
        response = await self.client.get(
            f"{self.base_url}/questions/round",
            headers=await self.service_tokens.headers(),
            params=[("exclude_ids", question_id) for question_id in (exclude_ids or [])],
        )
        response.raise_for_status()
        return response.json()

def get_questions_proxy(request: Request) -> QuestionsProxy:
    settings: Settings = request.app.state.settings
    if not settings.questions_api_url:
        raise RuntimeError("QUESTIONS_API_URL must name the Questions service")
    return QuestionsProxy(
        request.app.state.http, settings.questions_api_url, request.app.state.service_tokens
    )
