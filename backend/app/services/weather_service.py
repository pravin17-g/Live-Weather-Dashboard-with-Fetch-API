"""Async Open-Meteo geocoding and forecast service.

Never fabricates weather data and always enforces explicit request timeouts.
"""

from __future__ import annotations

import logging
import math
import unicodedata
from typing import Any

import httpx
from fastapi import status

from app.schemas.weather import (
    CityLocation,
    CurrentUnits,
    CurrentWeather,
    DailyForecastItem,
    DailyUnits,
    WeatherResponse,
)
from app.utils.exceptions import AppError

logger = logging.getLogger("weather_dashboard.weather")

GEOCODING_ENDPOINT = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_ENDPOINT = "https://api.open-meteo.com/v1/forecast"

FORECAST_DAYS = 5
MAX_CITY_LENGTH = 100
ALLOWED_PUNCTUATION = frozenset(".,'-()")

CURRENT_FIELDS = (
    "temperature_2m",
    "relative_humidity_2m",
    "apparent_temperature",
    "is_day",
    "precipitation",
    "weather_code",
    "wind_speed_10m",
)

DAILY_FIELDS = (
    "weather_code",
    "temperature_2m_max",
    "temperature_2m_min",
    "precipitation_probability_max",
)


def _is_valid_city_char(ch: str) -> bool:
    """Allow Unicode letters, combining marks, spaces, and common city punctuation."""
    if ch.isspace() or ch in ALLOWED_PUNCTUATION:
        return True
    category = unicodedata.category(ch)
    return category.startswith(("L", "M"))


def validate_city_name(raw_city: str | None) -> str:
    """Validate and normalize a user-supplied city search string."""
    normalized = " ".join(str(raw_city or "").strip().split())

    if not normalized:
        raise AppError(
            "Please enter a city name.",
            code="INVALID_CITY",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    if len(normalized) > MAX_CITY_LENGTH:
        raise AppError(
            "City name is too long. Please shorten your search.",
            code="INVALID_CITY",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    has_letter = any(unicodedata.category(ch).startswith("L") for ch in normalized)
    all_valid = all(_is_valid_city_char(ch) for ch in normalized)
    if not has_letter or not all_valid:
        raise AppError(
            "Please enter a valid city name.",
            code="INVALID_CITY",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    return normalized


def _to_finite_float_or_none(value: Any) -> float | None:
    """Convert numeric input to a finite float, rejecting booleans/NaN/Inf."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    result = float(value)
    return result if math.isfinite(result) else None


def _to_int_or_none(value: Any) -> int | None:
    """Convert integer WMO weather code safely."""
    num = _to_finite_float_or_none(value)
    if num is None or not num.is_integer():
        return None
    return int(num)


def _read_unit(units_obj: dict[str, Any] | None, key: str, fallback: str) -> str:
    """Read a non-empty string unit label with a safe default."""
    if not isinstance(units_obj, dict):
        return fallback
    value = units_obj.get(key)
    if isinstance(value, str) and value.strip():
        return value.strip()
    return fallback


async def _get_json(
    client: httpx.AsyncClient,
    url: str,
    params: dict[str, Any],
    *,
    service_name: str,
) -> dict[str, Any]:
    """Perform a GET request and return a validated JSON dictionary."""
    try:
        response = await client.get(
            url,
            params=params,
            headers={"Accept": "application/json"},
        )
    except httpx.TimeoutException as exc:
        logger.warning("%s request timed out", service_name)
        raise AppError(
            "Weather service timed out. Please try again shortly.",
            code="WEATHER_API_TIMEOUT",
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
        ) from exc
    except httpx.RequestError as exc:
        logger.warning("%s network error: %s", service_name, type(exc).__name__)
        raise AppError(
            "Weather service is temporarily unavailable. Please try again shortly.",
            code="WEATHER_API_UNAVAILABLE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        ) from exc

    if response.status_code != status.HTTP_200_OK:
        logger.warning("%s returned HTTP %s", service_name, response.status_code)
        raise AppError(
            "Weather service is temporarily unavailable. Please try again shortly.",
            code="WEATHER_API_UNAVAILABLE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        )

    try:
        payload = response.json()
    except ValueError as exc:
        logger.warning("%s returned invalid JSON", service_name)
        raise AppError(
            "Received unexpected weather data. Please try again.",
            code="INVALID_WEATHER_RESPONSE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        ) from exc

    if not isinstance(payload, dict):
        raise AppError(
            "Received unexpected weather data. Please try again.",
            code="INVALID_WEATHER_RESPONSE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        )

    return payload


def _normalize_city_result(raw: Any) -> CityLocation:
    """Validate and normalize the top geocoding result."""
    if not isinstance(raw, dict):
        raise AppError(
            "Received unexpected weather data. Please try again.",
            code="INVALID_WEATHER_RESPONSE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        )

    name = raw.get("name")
    latitude = _to_finite_float_or_none(raw.get("latitude"))
    longitude = _to_finite_float_or_none(raw.get("longitude"))

    if (
        not isinstance(name, str)
        or not name.strip()
        or latitude is None
        or not (-90.0 <= latitude <= 90.0)
        or longitude is None
        or not (-180.0 <= longitude <= 180.0)
    ):
        raise AppError(
            "Received unexpected weather data. Please try again.",
            code="INVALID_WEATHER_RESPONSE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        )

    country = raw.get("country") if isinstance(raw.get("country"), str) else ""
    admin1 = raw.get("admin1") if isinstance(raw.get("admin1"), str) else ""
    timezone = raw.get("timezone") if isinstance(raw.get("timezone"), str) else ""

    return CityLocation(
        name=name.strip(),
        country=country.strip(),
        admin1=admin1.strip(),
        latitude=latitude,
        longitude=longitude,
        timezone=timezone.strip(),
    )


def normalize_forecast_payload(city: CityLocation, payload: dict[str, Any]) -> WeatherResponse:
    """Normalize and validate an Open-Meteo Forecast API response."""
    raw_current = payload.get("current")
    if not isinstance(raw_current, dict):
        raise AppError(
            "Received unexpected weather data. Please try again.",
            code="INVALID_WEATHER_RESPONSE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        )

    temperature = _to_finite_float_or_none(raw_current.get("temperature_2m"))
    if temperature is None:
        raise AppError(
            "Received unexpected weather data. Please try again.",
            code="INVALID_WEATHER_RESPONSE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        )

    is_day_raw = raw_current.get("is_day")
    if is_day_raw == 1 and not isinstance(is_day_raw, bool):
        is_day: bool | None = True
    elif is_day_raw == 0 and not isinstance(is_day_raw, bool):
        is_day = False
    else:
        is_day = None

    current_units_raw = payload.get("current_units")
    current_units_obj = current_units_raw if isinstance(current_units_raw, dict) else None

    daily_units_raw = payload.get("daily_units")
    daily_units_obj = daily_units_raw if isinstance(daily_units_raw, dict) else None

    daily_items: list[DailyForecastItem] = []
    raw_daily = payload.get("daily")
    if isinstance(raw_daily, dict):
        dates = raw_daily.get("time") if isinstance(raw_daily.get("time"), list) else []
        weather_codes = (
            raw_daily.get("weather_code") if isinstance(raw_daily.get("weather_code"), list) else []
        )
        max_temps = (
            raw_daily.get("temperature_2m_max")
            if isinstance(raw_daily.get("temperature_2m_max"), list)
            else []
        )
        min_temps = (
            raw_daily.get("temperature_2m_min")
            if isinstance(raw_daily.get("temperature_2m_min"), list)
            else []
        )
        precip_probs = (
            raw_daily.get("precipitation_probability_max")
            if isinstance(raw_daily.get("precipitation_probability_max"), list)
            else []
        )

        for idx, raw_date in enumerate(dates[:FORECAST_DAYS]):
            if not isinstance(raw_date, str) or not raw_date.strip():
                continue
            daily_items.append(
                DailyForecastItem(
                    date=raw_date.strip(),
                    weather_code=_to_int_or_none(
                        weather_codes[idx] if idx < len(weather_codes) else None
                    ),
                    temp_max=_to_finite_float_or_none(
                        max_temps[idx] if idx < len(max_temps) else None
                    ),
                    temp_min=_to_finite_float_or_none(
                        min_temps[idx] if idx < len(min_temps) else None
                    ),
                    precipitation_probability=_to_finite_float_or_none(
                        precip_probs[idx] if idx < len(precip_probs) else None
                    ),
                )
            )

    timezone = payload.get("timezone") if isinstance(payload.get("timezone"), str) else ""
    tz_abbr = (
        payload.get("timezone_abbreviation")
        if isinstance(payload.get("timezone_abbreviation"), str)
        else ""
    )
    current_time = raw_current.get("time") if isinstance(raw_current.get("time"), str) else ""

    return WeatherResponse(
        city=city,
        timezone=timezone.strip(),
        timezone_abbreviation=tz_abbr.strip(),
        current=CurrentWeather(
            time=current_time.strip(),
            temperature=temperature,
            apparent_temperature=_to_finite_float_or_none(raw_current.get("apparent_temperature")),
            relative_humidity=_to_finite_float_or_none(raw_current.get("relative_humidity_2m")),
            is_day=is_day,
            precipitation=_to_finite_float_or_none(raw_current.get("precipitation")),
            weather_code=_to_int_or_none(raw_current.get("weather_code")),
            wind_speed=_to_finite_float_or_none(raw_current.get("wind_speed_10m")),
        ),
        current_units=CurrentUnits(
            temperature=_read_unit(current_units_obj, "temperature_2m", "°C"),
            apparent_temperature=_read_unit(current_units_obj, "apparent_temperature", "°C"),
            relative_humidity=_read_unit(current_units_obj, "relative_humidity_2m", "%"),
            precipitation=_read_unit(current_units_obj, "precipitation", "mm"),
            wind_speed=_read_unit(current_units_obj, "wind_speed_10m", "km/h"),
        ),
        daily=daily_items,
        daily_units=DailyUnits(
            temp_max=_read_unit(daily_units_obj, "temperature_2m_max", "°C"),
            temp_min=_read_unit(daily_units_obj, "temperature_2m_min", "°C"),
            precipitation_probability=_read_unit(
                daily_units_obj, "precipitation_probability_max", "%"
            ),
        ),
    )


async def fetch_city_location(client: httpx.AsyncClient, city_name: str) -> CityLocation:
    """Resolve a validated city name to coordinates via Open-Meteo Geocoding."""
    payload = await _get_json(
        client,
        GEOCODING_ENDPOINT,
        {
            "name": city_name,
            "count": 1,
            "language": "en",
            "format": "json",
        },
        service_name="Open-Meteo Geocoding",
    )

    results = payload.get("results")
    if not isinstance(results, list) or len(results) == 0:
        raise AppError(
            "City not found. Please check the city name.",
            code="CITY_NOT_FOUND",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    return _normalize_city_result(results[0])


async def fetch_weather_for_city(
    raw_city: str | None,
    *,
    timeout_seconds: float = 15.0,
    client: httpx.AsyncClient | None = None,
) -> WeatherResponse:
    """Validate city, geocode via Open-Meteo, and return normalized weather + 5-day forecast."""
    city_name = validate_city_name(raw_city)

    if client is not None:
        city = await fetch_city_location(client, city_name)
        forecast_payload = await _get_json(
            client,
            FORECAST_ENDPOINT,
            {
                "latitude": city.latitude,
                "longitude": city.longitude,
                "current": ",".join(CURRENT_FIELDS),
                "daily": ",".join(DAILY_FIELDS),
                "forecast_days": FORECAST_DAYS,
                "timezone": "auto",
            },
            service_name="Open-Meteo Forecast",
        )
        return normalize_forecast_payload(city, forecast_payload)

    timeout = httpx.Timeout(timeout_seconds)
    async with httpx.AsyncClient(timeout=timeout) as owned_client:
        city = await fetch_city_location(owned_client, city_name)
        forecast_payload = await _get_json(
            owned_client,
            FORECAST_ENDPOINT,
            {
                "latitude": city.latitude,
                "longitude": city.longitude,
                "current": ",".join(CURRENT_FIELDS),
                "daily": ",".join(DAILY_FIELDS),
                "forecast_days": FORECAST_DAYS,
                "timezone": "auto",
            },
            service_name="Open-Meteo Forecast",
        )
        return normalize_forecast_payload(city, forecast_payload)
