"""Pydantic schemas for Gemini AI weather insights and question endpoints."""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator

from app.schemas.weather import (
    CityLocation,
    CurrentUnits,
    CurrentWeather,
    DailyForecastItem,
    DailyUnits,
)


class WeatherContext(BaseModel):
    """Structured weather context supplied by the frontend for AI analysis."""

    city: CityLocation
    timezone: str = Field(default="", max_length=100)
    timezone_abbreviation: str = Field(default="", max_length=32)
    current: CurrentWeather
    current_units: CurrentUnits = Field(default_factory=CurrentUnits)
    daily: list[DailyForecastItem] = Field(default_factory=list, max_length=5)
    daily_units: DailyUnits = Field(default_factory=DailyUnits)
    condition_label: str = Field(default="", max_length=100)


class WeatherInsightsRequest(BaseModel):
    """Request payload for POST /api/ai/weather-insights."""

    weather: WeatherContext


class WeatherInsightsPayload(BaseModel):
    """Validated structured weather explanation returned by Gemini."""

    weather_summary: str = Field(min_length=1, max_length=1000)
    temperature_explanation: str = Field(min_length=1, max_length=600)
    rain_probability_interpretation: str = Field(min_length=1, max_length=600)
    wind_condition_explanation: str = Field(min_length=1, max_length=600)
    clothing_suggestions: list[str] = Field(min_length=1, max_length=8)
    outdoor_activity_recommendations: list[str] = Field(min_length=1, max_length=8)
    weather_precautions: list[str] = Field(default_factory=list, max_length=8)
    short_term_practical_advice: str = Field(min_length=1, max_length=800)

    @field_validator("clothing_suggestions", "outdoor_activity_recommendations", "weather_precautions")
    @classmethod
    def clean_string_list(cls, items: list[str]) -> list[str]:
        cleaned = [item.strip() for item in items if isinstance(item, str) and item.strip()]
        return cleaned


class WeatherInsightsResponse(BaseModel):
    """API response returned by POST /api/ai/weather-insights."""

    city: str
    model: str
    insights: WeatherInsightsPayload


class WeatherQuestionRequest(BaseModel):
    """Request payload for POST /api/ai/weather-question."""

    weather: WeatherContext
    question: str = Field(min_length=2, max_length=300)

    @field_validator("question")
    @classmethod
    def validate_question(cls, value: str) -> str:
        normalized = " ".join(value.strip().split())
        if len(normalized) < 2:
            raise ValueError("Please enter a weather-related question.")
        return normalized


class WeatherQuestionPayload(BaseModel):
    """Validated structured weather answer returned by Gemini."""

    answer: str = Field(min_length=1, max_length=1200)
    in_scope: bool = True
    based_on_fields: list[str] = Field(default_factory=list, max_length=12)
    missing_data_note: str | None = Field(default=None, max_length=400)


class WeatherQuestionResponse(BaseModel):
    """API response returned by POST /api/ai/weather-question."""

    city: str
    question: str
    model: str
    result: WeatherQuestionPayload
