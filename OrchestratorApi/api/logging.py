"""One-line request logs with a trace ID shared by outbound HTTP calls."""

import logging
import re
import sys
import time
from contextvars import ContextVar
from datetime import datetime, timezone
from uuid import uuid4

import httpx
from fastapi import FastAPI, Request


SERVICE_NAME = "orchestrator_api"
TRACE_HEADER = "X-Trace-ID"
# ContextVar stored at request level
_TRACE_ID = ContextVar[str]("trace_id", default="-")
_VALID_TRACE_ID = re.compile(r"[A-Za-z0-9._-]{1,128}\Z")


class ServiceFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        timestamp = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace(
            "+00:00", "Z"
        )
        message = record.getMessage()
        if record.exc_info:
            message += " " + self.formatException(record.exc_info)
        message = message.replace("\r", "\\r").replace("\n", "\\n")
        return f"{timestamp} [{record.levelname.lower()}] {SERVICE_NAME} {_TRACE_ID.get()} {message}"


logger = logging.getLogger(SERVICE_NAME)
if not logger.handlers:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(ServiceFormatter())
    logger.addHandler(handler)
logger.setLevel(logging.INFO)
logger.propagate = False


async def attach_trace_id(request: httpx.Request) -> None:
    trace_id = _TRACE_ID.get()
    if trace_id != "-":
        request.headers[TRACE_HEADER] = trace_id


def install_request_logging(app: FastAPI) -> None:
    @app.middleware("http")
    async def log_request(request: Request, call_next):
        supplied = request.headers.get(TRACE_HEADER, "")
        trace_id = supplied if _VALID_TRACE_ID.fullmatch(supplied) else uuid4().hex
        token = _TRACE_ID.set(trace_id)
        started = time.perf_counter()
        try:
            try:
                response = await call_next(request)
            except Exception:
                logger.exception("request_failed method=%s path=%s", request.method, request.url.path)
                raise
            elapsed_ms = (time.perf_counter() - started) * 1000
            level = logging.ERROR if response.status_code >= 500 else (
                logging.WARNING if response.status_code >= 400 else logging.INFO
            )
            logger.log(
                level, "request method=%s path=%s status=%s duration_ms=%.1f",
                request.method, request.url.path, response.status_code, elapsed_ms,
            )
            response.headers[TRACE_HEADER] = trace_id
            return response
        finally:
            _TRACE_ID.reset(token)
