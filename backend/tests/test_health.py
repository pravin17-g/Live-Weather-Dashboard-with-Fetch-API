"""Tests for the health endpoint, security middleware, and CORS configuration."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def test_health_endpoint_returns_expected_status(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["app_name"] == "Live Weather Dashboard API"
    assert payload["version"] == "1.0.0"
    assert payload["environment"] == "test"
    assert payload["services"] == {
        "weather_api": "available",
        "gemini_ai": "not_configured",
    }


def test_health_endpoint_does_not_expose_gemini_api_key(test_settings: Settings) -> None:
    secret_value = "fake-secret-key-never-expose-12345"
    configured_settings = Settings(
        **{
            **test_settings.__dict__,
            "gemini_api_key": secret_value,
        }
    )
    app = create_app(settings=configured_settings)

    with TestClient(app) as test_client:
        response = test_client.get("/api/health")

    assert response.status_code == 200
    assert response.json()["services"]["gemini_ai"] == "configured"
    assert secret_value not in response.text
    assert "api_key" not in response.text.lower()
    assert secret_value not in repr(configured_settings)


def test_cors_allows_configured_origin(client: TestClient) -> None:
    response = client.options(
        "/api/health",
        headers={
            "Origin": "http://localhost:5500",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5500"


def test_cors_blocks_unconfigured_origin(client: TestClient) -> None:
    response = client.options(
        "/api/health",
        headers={
            "Origin": "https://untrusted.example.org",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in response.headers


def test_unknown_route_returns_safe_error_envelope(client: TestClient) -> None:
    response = client.get("/api/nonexistent")
    assert response.status_code == 404

    payload = response.json()
    assert "error" in payload
    assert payload["error"]["code"] == "NOT_FOUND"
    assert "traceback" not in response.text.lower()


def test_request_size_limit_rejects_oversized_payload(client: TestClient) -> None:
    oversized_body = "x" * 4096
    response = client.post(
        "/api/health",
        content=oversized_body,
        headers={"Content-Type": "text/plain"},
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"


def test_openapi_docs_accessible(client: TestClient) -> None:
    response = client.get("/docs")
    assert response.status_code == 200
    schema_response = client.get("/openapi.json")
    assert schema_response.status_code == 200
    assert "/api/health" in schema_response.json()["paths"]
