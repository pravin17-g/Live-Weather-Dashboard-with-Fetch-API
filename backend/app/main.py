"""FastAPI application entrypoint and factory for the Live Weather Dashboard backend."""

from __future__ import annotations

import logging

from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.requests import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import Settings, get_settings
from app.routes.ai import router as ai_router
from app.routes.health import router as health_router
from app.routes.weather import router as weather_router
from app.utils.exceptions import error_payload, register_exception_handlers
from app.utils.rate_limit import SlidingWindowRateLimiter

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)


class RequestSizeLimitMiddleware:
    """Reject HTTP requests whose Content-Length or streamed body exceeds max_bytes."""

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request = Request(scope, receive)
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                if int(content_length) > self.max_bytes:
                    response = JSONResponse(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        content=error_payload(
                            "PAYLOAD_TOO_LARGE",
                            "Request body exceeds the maximum allowed size.",
                        ),
                    )
                    await response(scope, receive, send)
                    return
            except ValueError:
                pass

        received_bytes = 0

        async def limited_receive() -> Message:
            nonlocal received_bytes
            message = await receive()
            if message["type"] == "http.request":
                body = message.get("body", b"")
                received_bytes += len(body)
                if received_bytes > self.max_bytes:
                    raise _PayloadTooLargeError()
            return message

        try:
            await self.app(scope, limited_receive, send)
        except _PayloadTooLargeError:
            response = JSONResponse(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                content=error_payload(
                    "PAYLOAD_TOO_LARGE",
                    "Request body exceeds the maximum allowed size.",
                ),
            )
            await response(scope, receive, send)


class _PayloadTooLargeError(Exception):
    """Internal sentinel raised when streamed request body exceeds limit."""


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    cfg = settings or get_settings()

    app = FastAPI(
        title=cfg.app_name,
        version=cfg.app_version,
        description=(
            "FastAPI backend for the Live Weather Dashboard providing Open-Meteo "
            "weather data and secure Google Gemini AI weather insights."
        ),
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )

    if settings is not None:
        app.dependency_overrides[get_settings] = lambda: cfg

    app.state.ai_rate_limiter = SlidingWindowRateLimiter(
        max_requests=cfg.ai_rate_limit_per_minute,
        window_seconds=60.0,
    )

    # Enforce request-size limit before routing.
    app.add_middleware(RequestSizeLimitMiddleware, max_bytes=cfg.max_request_size_bytes)

    # Restrict CORS to configured frontend origins only.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.frontend_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )

    register_exception_handlers(app)

    app.include_router(health_router)
    app.include_router(weather_router)
    app.include_router(ai_router)

    return app


app = create_app()
