"""Request logging with trace IDs for AccountsApi."""

from datetime import datetime, timezone
from enum import Enum


SERVICE_NAME = "accounts_api"


class LogLevel(Enum):
    ERROR = "error"
    WARN = "warn"
    INFO = "info"


def log(message: str, trace_id: str, level: LogLevel = LogLevel.INFO) -> None:
    timestamp = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace(
        "+00:00", "Z"
    )
    message = message.replace("\r", "\\r").replace("\n", "\\n")
    print(f"{timestamp} [{level.value}] {SERVICE_NAME} {trace_id} {message}")
