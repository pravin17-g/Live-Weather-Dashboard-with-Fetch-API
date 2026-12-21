"""Thread-safe in-memory sliding-window rate limiter for AI endpoints."""

from __future__ import annotations

import math
import threading
import time
from collections import defaultdict, deque

from fastapi import Request, status

from app.utils.exceptions import AppError


class SlidingWindowRateLimiter:
    """Simple per-client sliding-window limiter with bounded memory cleanup."""

    def __init__(self, max_requests: int, window_seconds: float = 60.0) -> None:
        if max_requests < 1:
            raise ValueError("max_requests must be at least 1")
        if window_seconds <= 0:
            raise ValueError("window_seconds must be positive")
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str) -> None:
        """Record a hit for key or raise AppError(429) if the limit is exceeded."""
        now = time.monotonic()
        cutoff = now - self.window_seconds

        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self.max_requests:
                retry_after = max(1, math.ceil(self.window_seconds - (now - bucket[0])))
                raise AppError(
                    "Too many AI requests. Please wait a moment before trying again.",
                    code="RATE_LIMIT_EXCEEDED",
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    headers={"Retry-After": str(retry_after)},
                )

            bucket.append(now)

            # Periodically prune stale empty keys if dict grows large.
            if len(self._hits) > 1024:
                stale_keys = [k for k, dq in self._hits.items() if not dq or dq[-1] <= cutoff]
                for stale_key in stale_keys:
                    del self._hits[stale_key]

    def reset(self) -> None:
        """Clear all recorded rate-limit state."""
        with self._lock:
            self._hits.clear()


def get_client_ip(request: Request) -> str:
    """Return client IP safely without trusting arbitrary unvalidated headers."""
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


async def enforce_ai_rate_limit(request: Request) -> None:
    """FastAPI dependency enforcing the app's configured AI rate limit."""
    limiter: SlidingWindowRateLimiter | None = getattr(request.app.state, "ai_rate_limiter", None)
    if limiter is None:
        return
    limiter.check(get_client_ip(request))
