"""Gemini AI endpoints for weather insights and context-scoped questions."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.config import Settings, get_settings
from app.schemas.ai import (
    WeatherInsightsRequest,
    WeatherInsightsResponse,
    WeatherQuestionRequest,
    WeatherQuestionResponse,
)
from app.services.gemini_service import answer_weather_question, generate_weather_insights
from app.utils.rate_limit import enforce_ai_rate_limit

router = APIRouter(
    prefix="/api/ai",
    tags=["AI Weather Insights"],
    dependencies=[Depends(enforce_ai_rate_limit)],
)


@router.post(
    "/weather-insights",
    response_model=WeatherInsightsResponse,
    summary="Generate structured AI weather insights from provided weather data",
)
async def post_weather_insights(
    payload: WeatherInsightsRequest,
    settings: Settings = Depends(get_settings),
) -> WeatherInsightsResponse:
    """Explain supplied Open-Meteo weather conditions using Gemini."""
    return await generate_weather_insights(payload.weather, settings)


@router.post(
    "/weather-question",
    response_model=WeatherQuestionResponse,
    summary="Answer a question grounded strictly in the displayed weather context",
)
async def post_weather_question(
    payload: WeatherQuestionRequest,
    settings: Settings = Depends(get_settings),
) -> WeatherQuestionResponse:
    """Answer weather-related questions using Gemini without exposing general chat."""
    return await answer_weather_question(payload.weather, payload.question, settings)
