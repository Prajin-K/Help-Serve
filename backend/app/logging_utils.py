"""Structured JSON logging with automatic PII masking for CloudWatch."""
import json
import logging
import re
from typing import Any

PHONE_RE = re.compile(r"(\+\d{2,3})\d+(\d{4})")
EMAIL_RE = re.compile(r"([a-zA-Z0-9._%+-])[a-zA-Z0-9._%+-]*(@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})")
JWT_RE = re.compile(r"eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+")


def mask_pii(value: Any) -> Any:
    if isinstance(value, str):
        s = PHONE_RE.sub(r"\1******\2", value)
        s = EMAIL_RE.sub(r"\1***\2", s)
        s = JWT_RE.sub("[REDACTED_JWT]", s)
        return s
    if isinstance(value, dict):
        masked = {}
        for k, v in value.items():
            kl = k.lower()
            if any(secret in kl for secret in ("otp", "token", "secret", "password", "authorization")):
                masked[k] = "[REDACTED]"
            else:
                masked[k] = mask_pii(v)
        return masked
    if isinstance(value, list):
        return [mask_pii(v) for v in value]
    return value


class JsonLogFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "level": record.levelname,
            "logger": record.name,
            "message": mask_pii(record.getMessage()),
            "ts": int(record.created),
        }
        extra = getattr(record, "extra_data", None)
        if isinstance(extra, dict):
            payload["data"] = mask_pii(extra)
        return json.dumps(payload, separators=(",", ":"))


def get_logger(name: str = "helpandserve") -> logging.Logger:
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(JsonLogFormatter())
        logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False
    return logger


def log_event(logger: logging.Logger, event: str, **kwargs: Any) -> None:
    logger.info(event, extra={"extra_data": kwargs})
