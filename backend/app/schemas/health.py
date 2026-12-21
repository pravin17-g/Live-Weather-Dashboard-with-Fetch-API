"""Health check response schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class ServiceAvailability(BaseModel):
    """Availability status of backend services without exposing credentials."""

    weather_api: Literal["available", "not_implemented"] = Field(
        description="Status of the Open-Meteo weather integration.",
    )
    gemini_ai: Literal["configured", "not_configured"] = Field(
        description="Whether a Gemini API key is configured on the server.",
    )


class HealthResponse(BaseModel):
    """Structured response for GET /api/health."""

    status: Literal["ok"] = "ok"
    app_name: str
    version: str
    environment: str
    services: ServiceAvailability
