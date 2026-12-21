"""Weather endpoint backed by the async Open-Meteo service."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.config import Settings, get_settings
from app.schemas.weather import WeatherResponse
from app.services.weather_service import fetch_weather_for_city

router = APIRouter(prefix="/api", tags=["Weather"])


@router.get(
    "/weather",
    response_model=WeatherResponse,
    summary="Fetch current weather and five-day forecast for a city",
)
async def get_weather(
    city: str | None = Query(
        default=None,
        description="City name to geocode and retrieve weather for (e.g., London, Tokyo, São Paulo).",
    ),
    settings: Settings = Depends(get_settings),
) -> WeatherResponse:
    """Validate city input, geocode via Open-Meteo, and return normalized weather data."""
    return await fetch_weather_for_city(
        city,
        timeout_seconds=settings.weather_api_timeout,
    )
