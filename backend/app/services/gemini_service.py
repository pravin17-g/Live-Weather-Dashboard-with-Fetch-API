"""Secure Google Gemini API integration service for weather analysis.

Uses the official google-genai Python SDK exclusively on the server side.
Never logs API keys, never fabricates weather readings, and strictly validates
all structured responses before returning them to callers.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Callable, TypeVar

from fastapi import status
from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from pydantic import BaseModel, ValidationError

from app.config import Settings
from app.schemas.ai import (
    WeatherContext,
    WeatherInsightsPayload,
    WeatherInsightsResponse,
    WeatherQuestionPayload,
    WeatherQuestionResponse,
)
from app.utils.exceptions import AppError

logger = logging.getLogger("weather_dashboard.gemini")

SchemaT = TypeVar("SchemaT", bound=BaseModel)

INSIGHTS_SYSTEM_INSTRUCTION = (
    "You are a factual weather interpreter for the Live Weather Dashboard. "
    "Use ONLY the structured weather data supplied in the user prompt. "
    "Never invent, guess, or modify temperatures, forecasts, precipitation values, "
    "wind speeds, weather codes, or official weather alerts. "
    "If any field (such as apparent temperature, humidity, wind speed, precipitation, "
    "rain probability, or the five-day forecast) is null or missing, explicitly state "
    "that the information is unavailable. "
    "Write concise, practical, plain-language guidance tailored strictly to the provided data."
)

QUESTION_SYSTEM_INSTRUCTION = (
    "You are a scoped weather Q&A assistant for the Live Weather Dashboard. "
    "Answer ONLY questions about the currently displayed weather and five-day forecast "
    "provided in the JSON context (e.g., clothing, umbrella, outdoor activities, rain, wind, "
    "temperature comfort, tomorrow's outlook). "
    "If the user's question is unrelated to the supplied weather data (for example, coding, "
    "trivia, news, math, or general chat), set in_scope to false and politely state that you "
    "can only answer questions about the displayed weather data. "
    "Never invent readings, forecasts, or alerts. If required information is null or absent, "
    "explicitly explain what is unavailable in missing_data_note and answer only with what is present."
)


def _format_location(weather: WeatherContext) -> str:
    """Format display location safely without exposing coordinates."""
    parts = [weather.city.name]
    if weather.city.admin1 and weather.city.admin1.lower() != weather.city.name.lower():
        parts.append(weather.city.admin1)
    if weather.city.country:
        parts.append(weather.city.country)
    return ", ".join(part for part in parts if part)


def _build_weather_context_payload(weather: WeatherContext) -> dict[str, Any]:
    """Extract only relevant weather fields to minimize data sent to Gemini."""
    return {
        "location": _format_location(weather),
        "timezone": weather.timezone or weather.city.timezone or "unavailable",
        "timezone_abbreviation": weather.timezone_abbreviation or "unavailable",
        "condition_label": weather.condition_label or "not provided",
        "current": weather.current.model_dump(),
        "current_units": weather.current_units.model_dump(),
        "five_day_forecast": [day.model_dump() for day in weather.daily],
        "daily_units": weather.daily_units.model_dump(),
    }


def _create_default_client(settings: Settings) -> genai.Client:
    """Construct a Google Gen AI SDK client using server-side environment config."""
    timeout_ms = max(1000, int(settings.gemini_timeout * 1000))
    return genai.Client(
        api_key=settings.gemini_api_key,
        http_options=genai_types.HttpOptions(timeout=timeout_ms),
    )


def _map_genai_api_error(exc: genai_errors.APIError) -> AppError:
    """Convert google-genai APIError into a safe AppError without leaking secrets."""
    raw_status = getattr(exc, "code", None)
    status_name = str(getattr(exc, "status", "") or "").upper()
    message_text = str(getattr(exc, "message", "") or "").lower()

    if raw_status in (401, 403) or status_name in ("UNAUTHENTICATED", "PERMISSION_DENIED"):
        logger.warning("Gemini API authentication/authorization error (status=%s)", raw_status)
        return AppError(
            "AI service authentication failed. Please verify server configuration.",
            code="AI_AUTH_ERROR",
            status_code=status.HTTP_502_BAD_GATEWAY,
        )

    if (
        raw_status == 429
        or status_name == "RESOURCE_EXHAUSTED"
        or "quota" in message_text
        or "rate limit" in message_text
    ):
        logger.warning("Gemini API quota limit reached")
        return AppError(
            "AI service quota exceeded. Please try again later.",
            code="AI_QUOTA_EXCEEDED",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    if raw_status in (408, 504) or status_name == "DEADLINE_EXCEEDED":
        logger.warning("Gemini API request timed out (status=%s)", raw_status)
        return AppError(
            "AI service timed out. Please try again shortly.",
            code="AI_TIMEOUT",
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
        )

    logger.warning("Gemini API error (status=%s, code=%s)", raw_status, status_name or "unknown")
    return AppError(
        "AI service is temporarily unavailable. Please try again shortly.",
        code="AI_UNAVAILABLE",
        status_code=status.HTTP_502_BAD_GATEWAY,
    )


def _parse_and_validate_response(response: Any, schema_cls: type[SchemaT]) -> SchemaT:
    """Strictly parse and validate Gemini JSON text against the target Pydantic schema."""
    raw_text = getattr(response, "text", None)
    if not isinstance(raw_text, str) or not raw_text.strip():
        logger.warning("Gemini returned an empty response payload")
        raise AppError(
            "Received an invalid response from the AI service. Please try again.",
            code="INVALID_AI_RESPONSE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        )

    try:
        parsed_json = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        logger.warning("Gemini returned malformed JSON")
        raise AppError(
            "Received an invalid response from the AI service. Please try again.",
            code="INVALID_AI_RESPONSE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        ) from exc

    if not isinstance(parsed_json, dict):
        raise AppError(
            "Received an invalid response from the AI service. Please try again.",
            code="INVALID_AI_RESPONSE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        )

    try:
        return schema_cls.model_validate(parsed_json)
    except ValidationError as exc:
        logger.warning("Gemini response failed schema validation (%d errors)", exc.error_count())
        raise AppError(
            "Received an unexpected format from the AI service. Please try again.",
            code="INVALID_AI_RESPONSE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        ) from exc


async def _generate_structured(
    *,
    settings: Settings,
    system_instruction: str,
    prompt: str,
    response_schema: type[SchemaT],
    client_factory: Callable[[Settings], Any] | None = None,
) -> SchemaT:
    """Execute a bounded async Gemini request and validate its structured JSON output."""
    if not settings.is_gemini_configured:
        raise AppError(
            "AI features are not configured on the server.",
            code="AI_NOT_CONFIGURED",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    factory = client_factory or _create_default_client
    client = factory(settings)

    config = genai_types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.2,
        max_output_tokens=1024,
        response_mime_type="application/json",
        response_schema=response_schema,
    )

    try:
        response = await asyncio.wait_for(
            client.aio.models.generate_content(
                model=settings.gemini_model,
                contents=prompt,
                config=config,
            ),
            timeout=settings.gemini_timeout,
        )
    except (asyncio.TimeoutError, TimeoutError) as exc:
        logger.warning("Gemini request exceeded %.1fs timeout", settings.gemini_timeout)
        raise AppError(
            "AI service timed out. Please try again shortly.",
            code="AI_TIMEOUT",
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
        ) from exc
    except genai_errors.APIError as exc:
        raise _map_genai_api_error(exc) from exc
    except AppError:
        raise
    except Exception as exc:
        logger.error("Unexpected Gemini service failure: %s", type(exc).__name__)
        raise AppError(
            "AI service is temporarily unavailable. Please try again shortly.",
            code="AI_UNAVAILABLE",
            status_code=status.HTTP_502_BAD_GATEWAY,
        ) from exc

    return _parse_and_validate_response(response, response_schema)


async def generate_weather_insights(
    weather: WeatherContext,
    settings: Settings,
    *,
    client_factory: Callable[[Settings], Any] | None = None,
) -> WeatherInsightsResponse:
    """Generate structured weather insights grounded strictly in supplied Open-Meteo data."""
    context_json = json.dumps(_build_weather_context_payload(weather), ensure_ascii=False)
    prompt = (
        "Analyze the following verified weather data and return structured insights "
        "covering weather_summary, temperature_explanation, rain_probability_interpretation, "
        "wind_condition_explanation, clothing_suggestions, outdoor_activity_recommendations, "
        "weather_precautions, and short_term_practical_advice.\n\n"
        f"WEATHER_DATA_JSON:\n{context_json}"
    )

    insights = await _generate_structured(
        settings=settings,
        system_instruction=INSIGHTS_SYSTEM_INSTRUCTION,
        prompt=prompt,
        response_schema=WeatherInsightsPayload,
        client_factory=client_factory,
    )

    return WeatherInsightsResponse(
        city=_format_location(weather),
        model=settings.gemini_model,
        insights=insights,
    )


async def answer_weather_question(
    weather: WeatherContext,
    question: str,
    settings: Settings,
    *,
    client_factory: Callable[[Settings], Any] | None = None,
) -> WeatherQuestionResponse:
    """Answer a weather-scoped question using only the supplied Open-Meteo weather context."""
    context_json = json.dumps(_build_weather_context_payload(weather), ensure_ascii=False)
    prompt = (
        "Answer the user's question using ONLY the verified weather data below. "
        "If the question is outside weather/forecast context, set in_scope to false.\n\n"
        f"WEATHER_DATA_JSON:\n{context_json}\n\n"
        f"USER_QUESTION:\n{question}"
    )

    result = await _generate_structured(
        settings=settings,
        system_instruction=QUESTION_SYSTEM_INSTRUCTION,
        prompt=prompt,
        response_schema=WeatherQuestionPayload,
        client_factory=client_factory,
    )

    return WeatherQuestionResponse(
        city=_format_location(weather),
        question=question,
        model=settings.gemini_model,
        result=result,
    )
