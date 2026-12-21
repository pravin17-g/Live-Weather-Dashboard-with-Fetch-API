"""Application configuration loaded from environment variables.

Never logs or exposes secret values such as GEMINI_API_KEY.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_DIR / ".env"

# Load backend/.env if present; existing process env vars take precedence.
load_dotenv(dotenv_path=ENV_FILE, override=False)

DEFAULT_FRONTEND_ORIGINS: tuple[str, ...] = (
    "http://localhost:5500",
    "http://127.0.0.1:5500",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
)


def _parse_origins(raw_origins: str | None) -> list[str]:
    """Parse comma-separated CORS origins, ignoring blanks and trailing slashes."""
    if not raw_origins or not raw_origins.strip():
        return list(DEFAULT_FRONTEND_ORIGINS)

    origins: list[str] = []
    for item in raw_origins.split(","):
        cleaned = item.strip().rstrip("/")
        if cleaned and cleaned not in origins:
            origins.append(cleaned)
    return origins or list(DEFAULT_FRONTEND_ORIGINS)


def _parse_float(name: str, default: float, *, minimum: float = 1.0, maximum: float = 120.0) -> float:
    """Safely parse a bounded positive float environment variable."""
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = float(raw.strip())
    except ValueError as exc:
        raise ValueError(f"Environment variable {name} must be a valid number.") from exc
    if value < minimum or value > maximum:
        raise ValueError(f"Environment variable {name} must be between {minimum} and {maximum}.")
    return value


def _parse_int(name: str, default: int, *, minimum: int = 1, maximum: int = 10_485_760) -> int:
    """Safely parse a bounded positive integer environment variable."""
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw.strip())
    except ValueError as exc:
        raise ValueError(f"Environment variable {name} must be a valid integer.") from exc
    if value < minimum or value > maximum:
        raise ValueError(f"Environment variable {name} must be between {minimum} and {maximum}.")
    return value


@dataclass(frozen=True)
class Settings:
    """Immutable runtime settings for the FastAPI application."""

    app_name: str = "Live Weather Dashboard API"
    app_version: str = "1.0.0"
    environment: str = "development"
    gemini_api_key: str = field(default="", repr=False)
    gemini_model: str = "gemini-2.5-flash"
    weather_api_timeout: float = 15.0
    gemini_timeout: float = 30.0
    frontend_origins: tuple[str, ...] = DEFAULT_FRONTEND_ORIGINS
    ai_rate_limit_per_minute: int = 15
    max_request_size_bytes: int = 65_536

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"

    @property
    def is_gemini_configured(self) -> bool:
        """Return whether a non-empty Gemini API key is configured without exposing it."""
        return bool(self.gemini_api_key.strip())

    @classmethod
    def from_env(cls) -> Settings:
        """Build Settings from the current environment."""
        return cls(
            app_name=os.getenv("APP_NAME", "Live Weather Dashboard API").strip()
            or "Live Weather Dashboard API",
            app_version=os.getenv("APP_VERSION", "1.0.0").strip() or "1.0.0",
            environment=os.getenv("ENVIRONMENT", "development").strip().lower() or "development",
            gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
            gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash",
            weather_api_timeout=_parse_float("WEATHER_API_TIMEOUT", 15.0, minimum=1.0, maximum=60.0),
            gemini_timeout=_parse_float("GEMINI_TIMEOUT", 30.0, minimum=1.0, maximum=120.0),
            frontend_origins=tuple(_parse_origins(os.getenv("FRONTEND_ORIGINS"))),
            ai_rate_limit_per_minute=_parse_int(
                "AI_RATE_LIMIT_PER_MINUTE", 15, minimum=1, maximum=1000
            ),
            max_request_size_bytes=_parse_int(
                "MAX_REQUEST_SIZE_BYTES", 65_536, minimum=1024, maximum=1_048_576
            ),
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings.from_env()
