"""Lightweight request gate for the public dashboard's JSON endpoints.

This is intentionally a deterrent, not authentication: browser headers and the
fixed client header can be replayed by a determined caller.
"""
from __future__ import annotations

import hmac
from collections.abc import Sequence
from urllib.parse import urlparse

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp

DASHBOARD_HEADER = "X-CourtVision-Client"
DASHBOARD_HEADER_VALUE = "dashboard"

# An app of the owner's, such as Sideline, identifies itself with a key instead of
# passing for the dashboard. It may read these routes and nothing else: not the Lab's
# SQL (/api/query), nor the bulk ones.
APP_KEY_HEADER = "X-CourtVision-Key"
APP_ROUTES = ("/api/player/", "/api/h2h", "/api/directory/")
MIN_APP_KEY_LENGTH = 24


class DashboardAccessMiddleware(BaseHTTPMiddleware):
    """Reject casual direct access to dashboard-only API routes."""

    def __init__(self, app: ASGIApp, *, allowed_origins: Sequence[str], app_key: str | None = None) -> None:
        super().__init__(app)
        self.allowed_origins = tuple(origin.rstrip("/") for origin in allowed_origins)
        # A short one is refused at startup rather than guarding the API badly.
        if app_key and len(app_key) < MIN_APP_KEY_LENGTH:
            raise ValueError(f"The app key needs at least {MIN_APP_KEY_LENGTH} characters")
        self.app_key = app_key or None

    async def dispatch(self, request: Request, call_next) -> Response:
        if not self._is_gated(request):
            return await call_next(request)

        # A request with a key is an app's, and stands or falls by that alone.
        key = request.headers.get(APP_KEY_HEADER)
        if key is not None:
            return await call_next(request) if self._is_app(request, key) else self._forbidden()

        if request.headers.get(DASHBOARD_HEADER) != DASHBOARD_HEADER_VALUE:
            return self._forbidden()
        if not self._has_browser_source(request):
            return self._forbidden()
        return await call_next(request)

    @staticmethod
    def _is_gated(request: Request) -> bool:
        if request.method == "OPTIONS":
            return False
        path = request.url.path
        return path.startswith("/api/") and path != "/api/health"

    def _is_app(self, request: Request, key: str) -> bool:
        return (
            self.app_key is not None
            and hmac.compare_digest(key.encode(), self.app_key.encode())
            and request.method == "GET"
            and request.url.path.startswith(APP_ROUTES)
        )

    def _has_browser_source(self, request: Request) -> bool:
        source = request.headers.get("origin") or request.headers.get("referer")
        if source:
            parsed = urlparse(source)
            source_origin = f"{parsed.scheme}://{parsed.netloc}".rstrip("/")
            if source_origin in self.allowed_origins:
                return True

            host = request.headers.get("x-forwarded-host") or request.headers.get("host")
            if parsed.netloc and host and parsed.netloc == host:
                return True

        return request.headers.get("sec-fetch-site") in {"same-origin", "same-site"}

    @staticmethod
    def _forbidden() -> JSONResponse:
        return JSONResponse({"detail": "Forbidden"}, status_code=403)
