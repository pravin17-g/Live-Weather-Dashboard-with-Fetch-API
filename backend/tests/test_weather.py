"""Comprehensive mocked tests for GET /api/weather and weather_service."""

from __future__ import annotations

import httpx
import pytest
from fastapi.testclient import TestClient

from app.services import weather_service

SAMPLE_GEOCODING_RESPONSE = {
    "results": [
        {
            "name": "São Paulo",
            "country": "Brazil",
            "admin1": "São Paulo",
            "latitude": -23.5475,
            "longitude": -46.63611,
            "timezone": "America/Sao_Paulo",
        }
    ]
}

SAMPLE_FORECAST_RESPONSE = {
    "timezone": "America/Sao_Paulo",
    "timezone_abbreviation": "BRT",
    "current": {
        "time": "2026-12-21T16:30",
        "temperature_2m": 26.4,
        "relative_humidity_2m": 62,
        "apparent_temperature": 27.8,
        "is_day": 1,
        "precipitation": 0.2,
        "weather_code": 2,
        "wind_speed_10m": 14.5,
    },
    "current_units": {
        "temperature_2m": "°C",
        "relative_humidity_2m": "%",
        "apparent_temperature": "°C",
        "precipitation": "mm",
        "wind_speed_10m": "km/h",
    },
    "daily": {
        "time": [
            "2026-12-21",
            "2026-12-22",
            "2026-12-23",
            "2026-12-24",
            "2026-12-25",
            "2026-12-26",
        ],
        "weather_code": [2, 61, 80, 3, 0, 1],
        "temperature_2m_max": [28.0, 24.5, 23.0, 25.0, 27.2, 29.0],
        "temperature_2m_min": [19.1, 18.0, 17.5, 17.8, 18.4, 19.0],
        "precipitation_probability_max": [20, 75, 65, 15, 5, 10],
    },
    "daily_units": {
        "temperature_2m_max": "°C",
        "temperature_2m_min": "°C",
        "precipitation_probability_max": "%",
    },
}


def _patch_mock_httpx(monkeypatch: pytest.MonkeyPatch, handler) -> None:
    """Replace httpx.AsyncClient in weather_service with an ASGI-free MockTransport client."""
    transport = httpx.MockTransport(handler)
    original_async_client = httpx.AsyncClient

    def _mock_client_factory(*args, **kwargs):
        kwargs["transport"] = transport
        return original_async_client(*args, **kwargs)

    monkeypatch.setattr(weather_service.httpx, "AsyncClient", _mock_client_factory)


def test_weather_valid_city_returns_normalized_payload(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.host)
        if request.url.host == "geocoding-api.open-meteo.com":
            assert request.url.params["name"] == "São Paulo"
            assert request.url.params["count"] == "1"
            return httpx.Response(200, json=SAMPLE_GEOCODING_RESPONSE)
        if request.url.host == "api.open-meteo.com":
            assert request.url.params["forecast_days"] == "5"
            assert request.url.params["timezone"] == "auto"
            return httpx.Response(200, json=SAMPLE_FORECAST_RESPONSE)
        raise AssertionError(f"Unexpected host: {request.url.host}")

    _patch_mock_httpx(monkeypatch, handler)

    response = client.get("/api/weather", params={"city": "  São   Paulo  "})
    assert response.status_code == 200
    assert calls == ["geocoding-api.open-meteo.com", "api.open-meteo.com"]

    data = response.json()
    assert data["city"] == {
        "name": "São Paulo",
        "country": "Brazil",
        "admin1": "São Paulo",
        "latitude": -23.5475,
        "longitude": -46.63611,
        "timezone": "America/Sao_Paulo",
    }
    assert data["timezone"] == "America/Sao_Paulo"
    assert data["timezone_abbreviation"] == "BRT"
    assert data["current"] == {
        "time": "2026-12-21T16:30",
        "temperature": 26.4,
        "apparent_temperature": 27.8,
        "relative_humidity": 62.0,
        "is_day": True,
        "precipitation": 0.2,
        "weather_code": 2,
        "wind_speed": 14.5,
    }
    assert data["current_units"]["wind_speed"] == "km/h"
    # Truncated cleanly to 5 forecast days even if upstream returns 6
    assert len(data["daily"]) == 5
    assert data["daily"][0] == {
        "date": "2026-12-21",
        "weather_code": 2,
        "temp_max": 28.0,
        "temp_min": 19.1,
        "precipitation_probability": 20.0,
    }
    assert data["daily_units"]["precipitation_probability"] == "%"


@pytest.mark.parametrize(
    "query_params",
    [
        {},
        {"city": ""},
        {"city": "    "},
        {"city": "12345"},
        {"city": "!!!@@@"},
        {"city": "London <script>"},
        {"city": "A" * 101},
    ],
)
def test_weather_rejects_empty_and_invalid_cities(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, query_params: dict[str, str]
) -> None:
    def fail_if_called(_request: httpx.Request) -> httpx.Response:
        raise AssertionError("External API must not be called for invalid city input")

    _patch_mock_httpx(monkeypatch, fail_if_called)

    response = client.get("/api/weather", params=query_params)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_CITY"


def test_weather_unknown_city_returns_404(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "geocoding-api.open-meteo.com"
        return httpx.Response(200, json={"results": []})

    _patch_mock_httpx(monkeypatch, handler)

    response = client.get("/api/weather", params={"city": "Zzzqwxvkjplm"})
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "CITY_NOT_FOUND"


def test_weather_geocoding_http_failure_returns_502(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, text="Service Unavailable")

    _patch_mock_httpx(monkeypatch, handler)

    response = client.get("/api/weather", params={"city": "London"})
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "WEATHER_API_UNAVAILABLE"


def test_weather_geocoding_timeout_returns_504(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("Timed out")

    _patch_mock_httpx(monkeypatch, handler)

    response = client.get("/api/weather", params={"city": "London"})
    assert response.status_code == 504
    assert response.json()["error"]["code"] == "WEATHER_API_TIMEOUT"


def test_weather_geocoding_network_error_returns_502(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused")

    _patch_mock_httpx(monkeypatch, handler)

    response = client.get("/api/weather", params={"city": "London"})
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "WEATHER_API_UNAVAILABLE"


def test_weather_geocoding_invalid_coordinates_returns_502(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "results": [
                    {
                        "name": "BadCity",
                        "latitude": 999.0,
                        "longitude": 10.0,
                    }
                ]
            },
        )

    _patch_mock_httpx(monkeypatch, handler)

    response = client.get("/api/weather", params={"city": "BadCity"})
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "INVALID_WEATHER_RESPONSE"


def test_weather_forecast_http_failure_returns_502(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "geocoding-api.open-meteo.com":
            return httpx.Response(200, json=SAMPLE_GEOCODING_RESPONSE)
        return httpx.Response(500, text="Internal error")

    _patch_mock_httpx(monkeypatch, handler)

    response = client.get("/api/weather", params={"city": "São Paulo"})
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "WEATHER_API_UNAVAILABLE"


def test_weather_forecast_timeout_returns_504(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "geocoding-api.open-meteo.com":
            return httpx.Response(200, json=SAMPLE_GEOCODING_RESPONSE)
        raise httpx.TimeoutException("Upstream timeout")

    _patch_mock_httpx(monkeypatch, handler)

    response = client.get("/api/weather", params={"city": "São Paulo"})
    assert response.status_code == 504
    assert response.json()["error"]["code"] == "WEATHER_API_TIMEOUT"


@pytest.mark.parametrize(
    "bad_payload",
    [
        {},
        {"current": "not-a-dict"},
        {"current": {"temperature_2m": None}},
        {"current": {"temperature_2m": "warm"}},
        {"current": {"temperature_2m": True}},
    ],
)
def test_weather_forecast_invalid_payload_returns_502(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, bad_payload: dict
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "geocoding-api.open-meteo.com":
            return httpx.Response(200, json=SAMPLE_GEOCODING_RESPONSE)
        return httpx.Response(200, json=bad_payload)

    _patch_mock_httpx(monkeypatch, handler)

    response = client.get("/api/weather", params={"city": "São Paulo"})
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "INVALID_WEATHER_RESPONSE"


def test_weather_forecast_invalid_json_returns_502(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "geocoding-api.open-meteo.com":
            return httpx.Response(200, json=SAMPLE_GEOCODING_RESPONSE)
        return httpx.Response(200, content=b"{invalid json", headers={"Content-Type": "application/json"})

    _patch_mock_httpx(monkeypatch, handler)

    response = client.get("/api/weather", params={"city": "São Paulo"})
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "INVALID_WEATHER_RESPONSE"


def test_weather_missing_optional_fields_and_empty_daily(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "geocoding-api.open-meteo.com":
            return httpx.Response(200, json=SAMPLE_GEOCODING_RESPONSE)
        return httpx.Response(
            200,
            json={
                "current": {
                    "temperature_2m": 18.0,
                }
            },
        )

    _patch_mock_httpx(monkeypatch, handler)

    response = client.get("/api/weather", params={"city": "São Paulo"})
    assert response.status_code == 200
    data = response.json()
    assert data["current"]["temperature"] == 18.0
    assert data["current"]["apparent_temperature"] is None
    assert data["current"]["relative_humidity"] is None
    assert data["current"]["is_day"] is None
    assert data["current"]["precipitation"] is None
    assert data["current"]["weather_code"] is None
    assert data["current"]["wind_speed"] is None
    assert data["daily"] == []
    assert data["current_units"]["temperature"] == "°C"
