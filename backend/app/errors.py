"""Uniform API errors: ``{"detail": str, "code": str, ...extra}``."""
from __future__ import annotations

from typing import Any


class APIError(Exception):
    def __init__(self, status_code: int, detail: str, code: str = "error", **extra: Any):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail
        self.code = code
        self.extra = extra

    def body(self) -> dict[str, Any]:
        return {"detail": self.detail, "code": self.code, **self.extra}


def not_found(kind: str, id_: Any) -> APIError:
    return APIError(404, f"{kind} {id_} not found", "not_found")


def bad_request(detail: str, code: str = "bad_request", **extra: Any) -> APIError:
    return APIError(400, detail, code, **extra)


def conflict(detail: str, code: str = "conflict", **extra: Any) -> APIError:
    return APIError(409, detail, code, **extra)
