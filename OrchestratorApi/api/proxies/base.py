import httpx

from ..service_tokens import ServiceTokenProvider


class ServiceProxy:
    def __init__(self, client: httpx.AsyncClient, base_url: str, service_tokens: ServiceTokenProvider):
        self.client = client
        self.base_url = base_url.rstrip("/")
        self.service_tokens = service_tokens
