import os
import uuid

from fastapi import FastAPI, Header, Request
from fastapi.middleware.cors import CORSMiddleware

from routes.lobbies_router import router as lobbies_router
from util import logging as request_logging

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.environ.get("CORS_ORIGINS", "").split(",")
        if origin.strip()
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(lobbies_router)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    # Accept a number of aliases as trace-id
    trace_id = (
        request.headers.get("X-Trace-ID")
        or request.headers.get("trace_id")
        or request.headers.get("trace-id")
        or str(uuid.uuid4())
    )
    request.state.trace_id = trace_id
    request.scope["headers"] = [
        (name, value)
        for name, value in request.scope["headers"]
        if name.lower() != b"x-trace-id"
    ] + [(b"x-trace-id", trace_id.encode("utf-8"))]
    response = await call_next(request)
    response.headers["X-Trace-ID"] = trace_id
    request_logging.log(
        f"{request.method} {request.url.path} status={response.status_code}",
        trace_id=trace_id,
    )
    return response


@app.get("/")
@app.get("/health")
async def root(
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
) -> dict[str, str]:
    return {"message": "Lobby service is running"}
