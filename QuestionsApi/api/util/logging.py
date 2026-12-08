# Logging utility for imposter image game
# YYYY-MM-DDTHH:MM:SS.sssZ [error, warn, info, debug] service_name trace_id message

from enum import Enum
from datetime import datetime, timezone

SERVICE_NAME = "questions_api"

class LogLevel(Enum):
    ERROR = "error"
    WARN = "warn"
    INFO = "info"
    DEBUG = "debug"


def log(message: str, trace_id: str = None, level: LogLevel = LogLevel.INFO) -> None:
    """Log a message to stdout in the format expected by the logging service"""
    if trace_id is None:
        trace_id = "no-trace-id"
    timestamp = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
    print(f"{timestamp} [{level.value}] {SERVICE_NAME} {trace_id} {message}")
