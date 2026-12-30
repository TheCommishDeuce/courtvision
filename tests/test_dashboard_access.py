from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import api.main
from api.dashboard_access import DashboardAccessMiddleware
from api.main import app

client = TestClient(app)
DASHBOARD_HEADERS = {
    "X-CourtVision-Client": "dashboard",
    "Origin": "http://localhost:5173",
}


def test_dashboard_api_rejects_direct_requests() -> None:
    response = client.get("/api/not-a-route")
    assert response.status_code == 403
    assert response.json() == {"detail": "Forbidden"}


def test_dashboard_api_requires_browser_source_and_client_header() -> None:
    header_only = client.get(
        "/api/not-a-route",
        headers={"X-CourtVision-Client": "dashboard"},
    )
    source_only = client.get(
        "/api/not-a-route",
        headers={"Origin": "http://localhost:5173"},
    )

    assert header_only.status_code == 403
    assert source_only.status_code == 403


def test_dashboard_api_allows_configured_frontend_origin() -> None:
    response = client.get("/api/not-a-route", headers=DASHBOARD_HEADERS)
    assert response.status_code == 404


def test_removed_routes_are_unavailable() -> None:
    for path in (
        "/mcp",
        "/docs",
        "/redoc",
        "/openapi.json",
        "/api/portal/me",
        "/api/search/matches/csv",
        "/api/analysis/youngest-stage",
        "/api/analysis/tour-level-season-leaders",
    ):
        response = client.get(path, headers=DASHBOARD_HEADERS)
        assert response.status_code == 404, path


def test_health_is_public_and_minimal(monkeypatch) -> None:
    class Connection:
        def execute(self, sql: str):
            assert sql == "SELECT 1"
            return self

        def fetchone(self):
            return (1,)

        def close(self) -> None:
            pass

    monkeypatch.setattr(api.main, "open_tennis_db", lambda read_only: Connection())
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_failure_does_not_expose_exception(monkeypatch) -> None:
    def fail(*, read_only: bool):
        raise RuntimeError("/secret/database/path")

    monkeypatch.setattr(api.main, "open_tennis_db", fail)
    response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {"detail": "Service unavailable"}
    assert "/secret/database/path" not in response.text


APP_KEY = "0123456789abcdef0123456789abcdef"


def _with_app_key(app_key: str | None) -> TestClient:
    gated = FastAPI()
    gated.add_middleware(DashboardAccessMiddleware, allowed_origins=("http://localhost:5173",), app_key=app_key)

    @gated.api_route("/{path:path}", methods=["GET", "POST"])
    def anything(path: str) -> dict[str, str]:
        return {"path": path}

    return TestClient(gated)


def test_app_key_opens_player_h2h_and_directory_routes() -> None:
    app_client = _with_app_key(APP_KEY)
    for path in ("/api/player/summary", "/api/h2h", "/api/directory/players/jannik-sinner"):
        assert app_client.get(path, headers={"X-CourtVision-Key": APP_KEY}).status_code == 200, path


def test_app_key_opens_nothing_else() -> None:
    app_client = _with_app_key(APP_KEY)
    headers = {"X-CourtVision-Key": APP_KEY}
    for path in ("/api/query", "/api/query/schema", "/api/search/matches", "/api/leaders/wins", "/api/meta/players"):
        assert app_client.get(path, headers=headers).status_code == 403, path
    assert app_client.post("/api/player/summary", headers=headers).status_code == 403


def test_wrong_or_unconfigured_app_key_is_rejected() -> None:
    path = "/api/player/summary"
    assert _with_app_key(APP_KEY).get(path, headers={"X-CourtVision-Key": APP_KEY[:-1]}).status_code == 403
    assert _with_app_key(APP_KEY).get(path, headers={"X-CourtVision-Key": ""}).status_code == 403
    assert _with_app_key(APP_KEY).get(path, headers={"X-CourtVision-Key": "\u00e9".encode("latin-1")}).status_code == 403
    for unset in (None, ""):
        assert _with_app_key(unset).get(path, headers={"X-CourtVision-Key": ""}).status_code == 403


def test_dashboard_still_works_beside_an_app_key() -> None:
    assert _with_app_key(APP_KEY).get("/api/leaders/wins", headers=DASHBOARD_HEADERS).status_code == 200


def test_short_app_key_is_refused() -> None:
    with pytest.raises(ValueError):
        DashboardAccessMiddleware(app, allowed_origins=(), app_key="short")
