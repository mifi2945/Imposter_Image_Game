import asyncio
import io
import json
import re
from uuid import UUID

import httpx
import pytest
from fastapi import Request
from fastapi.testclient import TestClient
from google.api_core.exceptions import NotFound

from api.config import Settings
from api.main import create_app
from api.logging import attach_trace_id, logger
from api.models import UploadEvent
from api.proxies.orchestrator import get_orchestrator_proxy
from api.routers.file import MAX_IMAGE_BYTES
from api.storage import ImageStore, get_image_store


class FakeStore:
    def __init__(self):
        self.images = {}

    def upload(self, image_key, data, content_type, lobby_id, round_number):
        self.images[image_key] = (data, content_type, lobby_id, round_number)

    def download(self, image_key):
        if image_key not in self.images:
            raise NotFound("missing")
        data, content_type, _, _ = self.images[image_key]
        return data, content_type

    def delete(self, image_key):
        if image_key not in self.images:
            raise NotFound("missing")
        del self.images[image_key]


class FakeOrchestratorProxy:
    def __init__(self):
        self.events = []

    async def notify_upload(self, event, authorization):
        self.events.append((event, authorization))


@pytest.fixture
def client_and_store():
    store = FakeStore()
    proxy = FakeOrchestratorProxy()
    app = create_app()
    app.dependency_overrides[get_image_store] = lambda: store
    app.dependency_overrides[get_orchestrator_proxy] = lambda: proxy
    try:
        with TestClient(app) as client:
            yield client, store, proxy
    finally:
        app.dependency_overrides.clear()


def test_upload_download_and_delete(client_and_store):
    client, store, proxy = client_and_store
    response = client.post(
        "/files/",
        data={"lobby_id": "abcd1234", "round": "1"},
        headers={"Authorization": "Bearer player-token"},
        files={"file": ("picture.png", b"image bytes", "image/png")},
    )
    assert response.status_code == 201
    image_key = UUID(response.json()["image_key"])
    assert store.images[image_key] == (b"image bytes", "image/png", "abcd1234", 1)
    assert proxy.events == [(UploadEvent(image_key=image_key, lobby_id="abcd1234", round=1), "Bearer player-token")]

    downloaded = client.get(f"/files/{image_key}")
    assert downloaded.status_code == 200
    assert downloaded.content == b"image bytes"
    assert downloaded.headers["content-type"] == "image/png"
    assert downloaded.headers["cache-control"] == "private, no-store"

    assert client.delete(f"/files/{image_key}").status_code == 204
    assert client.get(f"/files/{image_key}").status_code == 404


def test_request_log_and_trace_header():
    output = io.StringIO()
    handler = logger.handlers[0]
    original_stream = handler.setStream(output)
    try:
        with TestClient(create_app()) as client:
            response = client.get("/", headers={"X-Trace-ID": "request-123"})
    finally:
        handler.setStream(original_stream)

    assert response.headers["X-Trace-ID"] == "request-123"
    assert re.search(
        r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z "
        r"\[info\] files_api request-123 request method=GET path=/ status=200",
        output.getvalue(),
    )


def test_upload_forwards_trace_id_to_orchestrator():
    outbound = []

    def respond(request: httpx.Request) -> httpx.Response:
        outbound.append(request)
        return httpx.Response(200)

    app = create_app()
    app.state.settings = Settings(orchestrator_api_url="http://orchestrator.local")
    app.dependency_overrides[get_image_store] = FakeStore
    with TestClient(app) as client:
        assert attach_trace_id in app.state.http.event_hooks["request"]
        mocked_http = httpx.AsyncClient(
            transport=httpx.MockTransport(respond),
            event_hooks={"request": [attach_trace_id]},
        )
        app.state.http = mocked_http
        response = client.post(
            "/files/",
            data={"lobby_id": "abcd1234", "round": "1"},
            headers={"Authorization": "Bearer player-token", "X-Trace-ID": "upload-123"},
            files={"file": ("picture.png", b"image bytes", "image/png")},
        )
        asyncio.run(mocked_http.aclose())

    assert response.status_code == 201
    assert response.headers["X-Trace-ID"] == "upload-123"
    assert outbound[0].headers["X-Trace-ID"] == "upload-123"


def test_upload_rejects_invalid_type_and_oversize(client_and_store):
    client, store, proxy = client_and_store
    fields = {"lobby_id": "abcd1234", "round": "1"}
    headers = {"Authorization": "Bearer player-token"}
    assert client.post(
        "/files/",
        data={"lobbyId": "abcd1234", "round": "1"},
        headers=headers,
        files={"file": ("picture.png", b"image", "image/png")},
    ).status_code == 422
    assert client.post(
        "/files/", data=fields, headers=headers, files={"file": ("file.txt", b"text", "text/plain")}
    ).status_code == 415
    assert client.post(
        "/files/", data=fields, headers=headers, files={"file": ("empty.png", b"", "image/png")}
    ).status_code == 400
    assert client.post(
        "/files/",
        data=fields,
        headers=headers,
        files={"file": ("huge.png", b"x" * (MAX_IMAGE_BYTES + 1), "image/png")},
    ).status_code == 413
    assert not store.images
    assert not proxy.events


def test_gcs_adapter_uses_private_uuid_object_and_upload_metadata():
    class FakeBlob:
        def upload_from_string(self, data, **kwargs):
            self.upload = (data, kwargs)

    class FakeBucket:
        def blob(self, name):
            self.name = name
            self.created_blob = FakeBlob()
            return self.created_blob

    class FakeClient:
        def bucket(self, name):
            self.bucket_name = name
            self.created_bucket = FakeBucket()
            return self.created_bucket

    fake_client = FakeClient()
    store = ImageStore("test-bucket", client=fake_client)
    image_key = UUID("12345678-1234-1234-1234-123456789abc")
    store.upload(image_key, b"data", "image/png", lobby_id="abcd1234", round_number=1)

    assert fake_client.bucket_name == "test-bucket"
    assert fake_client.created_bucket.name == f"images/{image_key}"
    assert fake_client.created_bucket.created_blob.metadata == {
        "lobby_id": "abcd1234", "round": "1"
    }
    assert fake_client.created_bucket.created_blob.upload == (
        b"data", {"content_type": "image/png", "if_generation_match": 0}
    )


def test_orchestrator_proxy_uses_shared_client_and_upload_event_contract():
    requests = []

    def respond(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200)

    async def send_event():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(respond),
            event_hooks={"request": [attach_trace_id]},
        ) as client:
            app = create_app()
            app.state.settings = Settings(orchestrator_api_url="http://orchestrator.local/")
            app.state.http = client
            proxy = get_orchestrator_proxy(Request({"type": "http", "app": app}))
            assert proxy.client is client
            await proxy.notify_upload(
                UploadEvent(
                    image_key=UUID("12345678-1234-1234-1234-123456789abc"),
                    lobby_id="abcd1234",
                    round=1,
                ),
                "Bearer player-token",
            )

    asyncio.run(send_event())
    assert len(requests) == 1
    assert requests[0].method == "POST"
    assert str(requests[0].url) == "http://orchestrator.local/game/upload"
    assert json.loads(requests[0].content) == {
        "image_key": "12345678-1234-1234-1234-123456789abc",
        "lobby_id": "abcd1234",
        "round": 1,
    }
    assert requests[0].headers["authorization"] == "Bearer player-token"
