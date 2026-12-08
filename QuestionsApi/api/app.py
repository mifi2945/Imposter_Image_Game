import os
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import fastapi
from fastapi.middleware.cors import CORSMiddleware
from database import apply_migrations
from routes import questions_router as questions
from util import logging as request_logging


@asynccontextmanager
async def lifespan(_: fastapi.FastAPI) -> AsyncIterator[None]:
    await apply_migrations()
    yield


app = fastapi.FastAPI(lifespan=lifespan)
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

app.include_router(questions.router)


@app.middleware("http")
async def log_requests(request: fastapi.Request, call_next):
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
async def root(
    trace_id: str = fastapi.Header(default=None, alias="X-Trace-ID"),
):
    return {"message": "Questions service is running"}
