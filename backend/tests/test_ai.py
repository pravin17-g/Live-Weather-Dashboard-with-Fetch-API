"""Comprehensive mocked tests for Gemini AI endpoints, validation, and rate limiting."""

from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from google.genai import errors as genai_errors

from app.config import Settings
from app.main import create_app
from app.services import gemini_service

SAMPLE_WEATHER_CONTEXT = {
    "city": {
        "name": "London",
        "country": "United Kingdom",
        "admin1": "England",
        "latitude": 51.50853,
        "longitude": -0.12574,
        "timezone": "Europe/London",
    },
    "timezone": "Europe/London",
    "timezone_abbreviation": "GMT",
    "condition_label": "Moderate drizzle",
    "current": {
        "time": "2026-12-21T14:00",
        "temperature": 7.6,
        "apparent_temperature": 4.6,
        "relative_humidity": 87.0,
        "is_day": True,
        "precipitation": 0.23,
        "weather_code": 53,
        "wind_speed": 13.3,
    },
    "current_units": {
        "temperature": "°C",
        "apparent_temperature": "°C",
        "relative_humidity": "%",
        "precipitation": "mm",
        "wind_speed": "km/h",
    },
    "daily": [
        {
            "date": "2026-12-21",
            "weather_code": 61,
            "temp_max": 8.8,
            "temp_min": 6.9,
            "precipitation_probability": 100.0,
        },
        {
            "date": "2026-12-22",
            "weather_code": 3,
            "temp_max": 8.1,
            "temp_min": 4.5,
            "precipitation_probability": 4.0,
        },
    ],
    "daily_units": {
        "temp_max": "°C",
        "temp_min": "°C",
        "precipitation_probability": "%",
    },
}

SAMPLE_INSIGHTS_JSON = {
    "weather_summary": "Cool, damp afternoon in London at 7.6°C with moderate drizzle and high humidity (87%).",
    "temperature_explanation": "At 7.6°C with a feels-like temperature of 4.6°C, conditions feel chilly due to wind and damp air.",
    "rain_probability_interpretation": "Today carries a 100% precipitation probability with 0.23 mm currently recorded, while tomorrow drops to 4%.",
    "wind_condition_explanation": "A light-to-moderate breeze of 13.3 km/h contributes to the cooler feels-like temperature.",
    "clothing_suggestions": ["Waterproof jacket", "Warm layered sweater", "Comfortable closed shoes"],
    "outdoor_activity_recommendations": ["Short indoor-adjacent errands", "Museums or cafes today; drier conditions tomorrow"],
    "weather_precautions": ["Watch for wet pavements", "Carry an umbrella today"],
    "short_term_practical_advice": "Plan drier outdoor walks for tomorrow when rain probability drops to 4%.",
}

SAMPLE_QUESTION_JSON = {
    "answer": "Yes, carrying an umbrella is advisable today because London currently has moderate drizzle (0.23 mm) and a 100% precipitation probability.",
    "in_scope": True,
    "based_on_fields": ["current.precipitation", "current.weather_code", "daily[0].precipitation_probability"],
    "missing_data_note": None,
}


class _FakeAsyncModels:
    def __init__(self, behavior) -> None:
        self._behavior = behavior
        self.calls: list[dict[str, Any]] = []

    async def generate_content(self, *, model: str, contents: str, config: Any) -> Any:
        self.calls.append({"model": model, "contents": contents, "config": config})
        result = self._behavior(model=model, contents=contents, config=config)
        if asyncio.iscoroutine(result):
            return await result
        return result


class _FakeGenAIClient:
    def __init__(self, behavior) -> None:
        self.models = _FakeAsyncModels(behavior)
        self.aio = SimpleNamespace(models=self.models)


def _configured_client(
    test_settings: Settings,
    *,
    api_key: str = "fake-test-gemini-key-not-real",
    rate_limit: int = 10,
) -> TestClient:
    settings = Settings(
        **{
            **test_settings.__dict__,
            "gemini_api_key": api_key,
            "ai_rate_limit_per_minute": rate_limit,
        }
    )
    app = create_app(settings=settings)
    return TestClient(app)


def _patch_fake_genai(monkeypatch: pytest.MonkeyPatch, behavior) -> _FakeGenAIClient:
    fake_client = _FakeGenAIClient(behavior)
    monkeypatch.setattr(gemini_service, "_create_default_client", lambda _cfg: fake_client)
    return fake_client


def _make_api_error(code: int, message: str, status_text: str) -> genai_errors.APIError:
    return genai_errors.APIError(
        code=code,
        response_json={"error": {"code": code, "message": message, "status": status_text}},
    )


def test_weather_insights_success_and_privacy(
    test_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_key = "fake-test-gemini-key-never-leak"
    fake_client = _patch_fake_genai(
        monkeypatch,
        lambda **_kwargs: SimpleNamespace(text=json.dumps(SAMPLE_INSIGHTS_JSON)),
    )

    with _configured_client(test_settings, api_key=fake_key) as client:
        response = client.post(
            "/api/ai/weather-insights",
            json={"weather": SAMPLE_WEATHER_CONTEXT},
        )

    assert response.status_code == 200
    assert fake_key not in response.text
    assert len(fake_client.models.calls) == 1

    sent_prompt = fake_client.models.calls[0]["contents"]
    assert fake_client.models.calls[0]["model"] == "gemini-2.5-flash"
    # Verify coordinates are NOT sent unnecessarily to Gemini
    assert "51.50853" not in sent_prompt
    assert "-0.12574" not in sent_prompt
    assert "7.6" in sent_prompt

    data = response.json()
    assert data["city"] == "London, England, United Kingdom"
    assert data["model"] == "gemini-2.5-flash"
    assert data["insights"]["weather_summary"] == SAMPLE_INSIGHTS_JSON["weather_summary"]
    assert len(data["insights"]["clothing_suggestions"]) == 3


def test_weather_question_in_scope_success(
    test_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    _patch_fake_genai(
        monkeypatch,
        lambda **_kwargs: SimpleNamespace(text=json.dumps(SAMPLE_QUESTION_JSON)),
    )

    with _configured_client(test_settings) as client:
        response = client.post(
            "/api/ai/weather-question",
            json={
                "weather": SAMPLE_WEATHER_CONTEXT,
                "question": "  Should I carry   an umbrella?  ",
            },
        )

    assert response.status_code == 200
    data = response.json()
    assert data["question"] == "Should I carry an umbrella?"
    assert data["city"] == "London, England, United Kingdom"
    assert data["result"]["in_scope"] is True
    assert "umbrella" in data["result"]["answer"].lower()


def test_weather_question_out_of_scope(
    test_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    _patch_fake_genai(
        monkeypatch,
        lambda **_kwargs: SimpleNamespace(
            text=json.dumps(
                {
                    "answer": "I can only answer questions about the currently displayed weather data.",
                    "in_scope": False,
                    "based_on_fields": [],
                    "missing_data_note": None,
                }
            )
        ),
    )

    with _configured_client(test_settings) as client:
        response = client.post(
            "/api/ai/weather-question",
            json={
                "weather": SAMPLE_WEATHER_CONTEXT,
                "question": "Write a poem about databases.",
            },
        )

    assert response.status_code == 200
    assert response.json()["result"]["in_scope"] is False


def test_ai_missing_api_key_returns_503(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail_if_called(_cfg):
        raise AssertionError("Gemini client must not be created when API key is missing")

    monkeypatch.setattr(gemini_service, "_create_default_client", fail_if_called)

    r1 = client.post("/api/ai/weather-insights", json={"weather": SAMPLE_WEATHER_CONTEXT})
    assert r1.status_code == 503
    assert r1.json()["error"]["code"] == "AI_NOT_CONFIGURED"

    r2 = client.post(
        "/api/ai/weather-question",
        json={"weather": SAMPLE_WEATHER_CONTEXT, "question": "Is it windy?"},
    )
    assert r2.status_code == 503
    assert r2.json()["error"]["code"] == "AI_NOT_CONFIGURED"


def test_ai_quota_exceeded_returns_429(
    test_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    def raise_quota(**_kwargs):
        raise _make_api_error(429, "Quota exceeded", "RESOURCE_EXHAUSTED")

    _patch_fake_genai(monkeypatch, raise_quota)

    with _configured_client(test_settings) as client:
        response = client.post(
            "/api/ai/weather-insights",
            json={"weather": SAMPLE_WEATHER_CONTEXT},
        )

    assert response.status_code == 429
    assert response.json()["error"]["code"] == "AI_QUOTA_EXCEEDED"


def test_ai_auth_failure_returns_safe_502(
    test_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_key = "fake-invalid-secret-key-xyz"

    def raise_auth(**_kwargs):
        raise _make_api_error(401, f"API key not valid: {fake_key}", "UNAUTHENTICATED")

    _patch_fake_genai(monkeypatch, raise_auth)

    with _configured_client(test_settings, api_key=fake_key) as client:
        response = client.post(
            "/api/ai/weather-insights",
            json={"weather": SAMPLE_WEATHER_CONTEXT},
        )

    assert response.status_code == 502
    assert response.json()["error"]["code"] == "AI_AUTH_ERROR"
    assert fake_key not in response.text


def test_ai_service_unavailable_returns_502(
    test_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    def raise_unavailable(**_kwargs):
        raise _make_api_error(503, "Service unavailable", "UNAVAILABLE")

    _patch_fake_genai(monkeypatch, raise_unavailable)

    with _configured_client(test_settings) as client:
        response = client.post(
            "/api/ai/weather-question",
            json={"weather": SAMPLE_WEATHER_CONTEXT, "question": "Is it cold?"},
        )

    assert response.status_code == 502
    assert response.json()["error"]["code"] == "AI_UNAVAILABLE"


def test_ai_timeout_returns_504(
    test_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def hang_forever(**_kwargs):
        raise asyncio.TimeoutError()

    _patch_fake_genai(monkeypatch, hang_forever)

    with _configured_client(test_settings) as client:
        response = client.post(
            "/api/ai/weather-insights",
            json={"weather": SAMPLE_WEATHER_CONTEXT},
        )

    assert response.status_code == 504
    assert response.json()["error"]["code"] == "AI_TIMEOUT"


@pytest.mark.parametrize(
    "bad_text",
    [
        "",
        "   ",
        "not json at all",
        json.dumps(["a", "list"]),
        json.dumps({"weather_summary": "Missing other required fields"}),
    ],
)
def test_ai_invalid_gemini_response_returns_502(
    test_settings: Settings, monkeypatch: pytest.MonkeyPatch, bad_text: str
) -> None:
    _patch_fake_genai(monkeypatch, lambda **_kwargs: SimpleNamespace(text=bad_text))

    with _configured_client(test_settings) as client:
        response = client.post(
            "/api/ai/weather-insights",
            json={"weather": SAMPLE_WEATHER_CONTEXT},
        )

    assert response.status_code == 502
    assert response.json()["error"]["code"] == "INVALID_AI_RESPONSE"


def test_ai_unexpected_exception_returns_safe_502(
    test_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(**_kwargs):
        raise RuntimeError("sensitive internal detail")

    _patch_fake_genai(monkeypatch, boom)

    with _configured_client(test_settings) as client:
        response = client.post(
            "/api/ai/weather-insights",
            json={"weather": SAMPLE_WEATHER_CONTEXT},
        )

    assert response.status_code == 502
    assert response.json()["error"]["code"] == "AI_UNAVAILABLE"
    assert "sensitive internal detail" not in response.text


@pytest.mark.parametrize(
    "endpoint,body",
    [
        ("/api/ai/weather-insights", {}),
        ("/api/ai/weather-question", {"weather": SAMPLE_WEATHER_CONTEXT, "question": "   "}),
        ("/api/ai/weather-question", {"weather": SAMPLE_WEATHER_CONTEXT, "question": "a"}),
        ("/api/ai/weather-question", {"weather": SAMPLE_WEATHER_CONTEXT, "question": "x" * 301}),
    ],
)
def test_ai_rejects_invalid_payloads(
    test_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
    endpoint: str,
    body: dict[str, Any],
) -> None:
    def fail_if_called(_cfg):
        raise AssertionError("Gemini must not be called for invalid payloads")

    monkeypatch.setattr(gemini_service, "_create_default_client", fail_if_called)

    with _configured_client(test_settings) as client:
        response = client.post(endpoint, json=body)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_ai_rate_limiting_returns_429_with_retry_after(
    test_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    _patch_fake_genai(
        monkeypatch,
        lambda **_kwargs: SimpleNamespace(text=json.dumps(SAMPLE_QUESTION_JSON)),
    )

    with _configured_client(test_settings, rate_limit=2) as client:
        r1 = client.post(
            "/api/ai/weather-question",
            json={"weather": SAMPLE_WEATHER_CONTEXT, "question": "Is it rainy?"},
        )
        r2 = client.post(
            "/api/ai/weather-question",
            json={"weather": SAMPLE_WEATHER_CONTEXT, "question": "Is it windy?"},
        )
        r3 = client.post(
            "/api/ai/weather-question",
            json={"weather": SAMPLE_WEATHER_CONTEXT, "question": "Should I wear a coat?"},
        )

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r3.status_code == 429
    assert r3.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"
    assert int(r3.headers["retry-after"]) >= 1
