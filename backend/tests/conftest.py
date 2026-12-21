"""Shared pytest fixtures for backend tests."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture()
def test_settings() -> Settings:
    """Deterministic test settings with no real secrets."""
    return Settings(
        app_name="Live Weather Dashboard API",
        app_version="1.0.0",
        environment="test",
        gemini_api_key="",
        gemini_model="gemini-2.5-flash",
        weather_api_timeout=15.0,
        gemini_timeout=30.0,
        frontend_origins=("http://localhost:5500", "https://weather.example.com"),
        ai_rate_limit_per_minute=5,
        max_request_size_bytes=2048,
    )


@pytest.fixture()
def client(test_settings: Settings) -> TestClient:
    """Create a FastAPI TestClient wired with test settings."""
    app = create_app(settings=test_settings)
    with TestClient(app) as test_client:
        yield test_client
