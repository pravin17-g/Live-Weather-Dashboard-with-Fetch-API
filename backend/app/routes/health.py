"""Health check endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.config import Settings, get_settings
from app.schemas.health import HealthResponse, ServiceAvailability

router = APIRouter(prefix="/api", tags=["Health"])


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Check backend health and service availability",
)
async def get_health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return service status and availability without exposing any secrets."""
    return HealthResponse(
        status="ok",
        app_name=settings.app_name,
        version=settings.app_version,
        environment=settings.environment,
        services=ServiceAvailability(
            weather_api="available",
            gemini_ai="configured" if settings.is_gemini_configured else "not_configured",
        ),
    )
