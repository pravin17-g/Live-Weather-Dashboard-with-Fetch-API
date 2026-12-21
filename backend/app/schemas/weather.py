"""Pydantic schemas for normalized weather API responses."""

from __future__ import annotations

from pydantic import BaseModel, Field


class CityLocation(BaseModel):
    """Normalized geocoded city metadata."""

    name: str
    country: str = ""
    admin1: str = ""
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    timezone: str = ""


class CurrentWeather(BaseModel):
    """Normalized current weather conditions."""

    time: str = ""
    temperature: float
    apparent_temperature: float | None = None
    relative_humidity: float | None = None
    is_day: bool | None = None
    precipitation: float | None = None
    weather_code: int | None = None
    wind_speed: float | None = None


class CurrentUnits(BaseModel):
    """Units for current weather fields."""

    temperature: str = "°C"
    apparent_temperature: str = "°C"
    relative_humidity: str = "%"
    precipitation: str = "mm"
    wind_speed: str = "km/h"


class DailyForecastItem(BaseModel):
    """Single day entry in the normalized five-day forecast."""

    date: str
    weather_code: int | None = None
    temp_max: float | None = None
    temp_min: float | None = None
    precipitation_probability: float | None = None


class DailyUnits(BaseModel):
    """Units for daily forecast fields."""

    temp_max: str = "°C"
    temp_min: str = "°C"
    precipitation_probability: str = "%"


class WeatherResponse(BaseModel):
    """Normalized response returned by GET /api/weather."""

    city: CityLocation
    timezone: str = ""
    timezone_abbreviation: str = ""
    current: CurrentWeather
    current_units: CurrentUnits
    daily: list[DailyForecastItem] = Field(default_factory=list)
    daily_units: DailyUnits
