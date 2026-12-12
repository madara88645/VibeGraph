"""VibeGraph FastAPI application factory."""

import asyncio
import json
import logging
import os
import time
import urllib.parse
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from app.rate_limit import limiter
from app.utils.security import PROJECT_ROOT
from app.routers import (
    ai,
    chat,
    explain,
    ghost,
    health,
    languages,
    lab,
    learning,
    upload,
)

logger = logging.getLogger(__name__)


class JSONFormatter(logging.Formatter):
    """Structured JSON log formatter."""

    def format(self, record: logging.LogRecord) -> str:
        log_entry = {
            "timestamp": self.formatTime(record),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if hasattr(record, "request_id"):
            log_entry["request_id"] = record.request_id
        if record.exc_info and record.exc_info[1]:
            log_entry["exception"] = str(record.exc_info[1])
        return json.dumps(log_entry)


def configure_logging() -> None:
    """Set up structured JSON logging for production."""
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    if root.handlers:
        return

    handler = logging.StreamHandler()
    handler.setFormatter(JSONFormatter())
    root.addHandler(handler)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Add security headers to every response."""

    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )
        # PNG generation decodes the in-memory SVG as an image. Keep scripts
        # same-origin and grant data/blob URLs solely to the image decoder.
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
        )
        response.headers["Permissions-Policy"] = (
            "geolocation=(), microphone=(), camera=()"
        )

        # Prevent caching for sensitive API responses
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = (
                "no-store, no-cache, must-revalidate, max-age=0"
            )
            response.headers["Pragma"] = "no-cache"

        return response


class RequestIDMiddleware(BaseHTTPMiddleware):
    """Attach a unique request ID to each request for tracing."""

    async def dispatch(self, request: Request, call_next) -> Response:
        request_id = str(uuid.uuid4())[:8]
        request.state.request_id = request_id

        start = time.perf_counter()
        response = await call_next(request)
        duration_ms = round((time.perf_counter() - start) * 1000)

        response.headers["X-Request-ID"] = request_id
        logger.info(
            "%s %s %s %dms",
            request.method,
            request.url.path,
            response.status_code,
            duration_ms,
            extra={"request_id": request_id},
        )
        return response


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Delete expired uploads at startup, then keep sweeping them in the
    background until shutdown, so they are deleted on a quiet server too."""
    await upload.sweep_expired_uploads()
    cleanup_task = asyncio.create_task(
        upload.run_upload_cleanup_periodically(), name="upload-cleanup"
    )
    try:
        yield
    finally:
        cleanup_task.cancel()
        # gather() returns the task's CancelledError instead of raising it,
        # but still raises if this shutdown is itself cancelled.
        await asyncio.gather(cleanup_task, return_exceptions=True)


def create_app(*, local_graph: dict | None = None) -> FastAPI:
    """Create and configure the FastAPI application."""
    configure_logging()

    application = FastAPI(
        title="VibeGraph API",
        version="1.0.0",
        description=(
            "VibeGraph turns Python, JavaScript and TypeScript projects into "
            "interactive call graphs and provides AI explanations, chat, Ghost Runner "
            "narration and learning paths with optional model providers."
        ),
        contact={
            "name": "VibeGraph",
            "url": "https://github.com/madara88645/VibeGraph",
        },
        license_info={
            "name": "AGPL-3.0",
            "url": "https://github.com/madara88645/VibeGraph/blob/main/LICENSE",
        },
        lifespan=lifespan,
    )

    # Rate limiting
    application.state.limiter = limiter
    application.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)  # type: ignore[arg-type]

    # FastAPI middleware executes LIFO. We add SlowAPIMiddleware first (so it runs *after* ProxyHeadersMiddleware)
    application.add_middleware(SlowAPIMiddleware)

    # Add ProxyHeadersMiddleware to properly extract client IPs from X-Forwarded-For
    # when behind reverse proxies (like Fly.io). We use LIFO execution so this runs before SlowAPI.
    trusted_proxies = os.getenv("VIBEGRAPH_TRUSTED_PROXIES", "127.0.0.1")
    application.add_middleware(
        ProxyHeadersMiddleware,  # type: ignore[arg-type]
        trusted_hosts=trusted_proxies,
    )

    # Request ID tracing
    application.add_middleware(RequestIDMiddleware)

    # Security headers
    application.add_middleware(SecurityHeadersMiddleware)

    # PERFORMANCE OPTIMIZATION (Bolt): Compress large JSON payloads (e.g., AST graphs)
    application.add_middleware(GZipMiddleware, minimum_size=1000)

    # CORS
    cors_origins = os.getenv(
        "VIBEGRAPH_CORS_ORIGINS", "http://localhost:5173,http://localhost:8000"
    )
    # Sanitize origins: strip whitespace and filter empty strings
    origins_list = [
        origin.strip() for origin in cors_origins.split(",") if origin.strip()
    ]

    # Validate origins to prevent insecure wildcard bypasses (e.g. " * ")
    allowed_domains_env = os.getenv("VIBEGRAPH_ALLOWED_CORS_DOMAINS")
    allowed_domains = []
    if allowed_domains_env:
        allowed_domains = [
            d.strip() for d in allowed_domains_env.split(",") if d.strip()
        ]

    validated_origins = []
    for origin in origins_list:
        if origin == "*":
            if allowed_domains:
                logger.warning(
                    "Wildcard CORS origin '*' is blocked when VIBEGRAPH_ALLOWED_CORS_DOMAINS is strictly enforced."
                )
                continue
            validated_origins.append(origin)
        elif origin.startswith("http://") or origin.startswith("https://"):
            if allowed_domains:
                parsed = urllib.parse.urlparse(origin)
                if parsed.hostname not in allowed_domains:
                    logger.warning(
                        f"Blocked CORS origin due to domain mismatch: {origin}"
                    )
                    continue
            validated_origins.append(origin)
        else:
            logger.warning(f"Invalid CORS origin removed: {origin}")

    # Prevent insecure combinations of wildcard origins with credentials
    allow_credentials = "*" not in validated_origins

    application.add_middleware(
        CORSMiddleware,
        allow_origins=validated_origins,
        allow_credentials=allow_credentials,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "X-VibeGraph-Provider"],
    )

    # Validation error handler
    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ):
        """Prevent input reflection and information disclosure in validation errors."""
        errors = exc.errors()
        for error in errors:
            error.pop("input", None)
            error.pop("url", None)
        return JSONResponse(
            status_code=422,
            content={"detail": jsonable_encoder(errors)},
        )

    # Global exception handler
    @application.exception_handler(Exception)
    async def global_exception_handler(request: Request, exc: Exception):
        """Catch-all to prevent leaking stack traces to the client."""
        logger.error(
            f"Unhandled exception during {request.method} {request.url.path}: {exc}",
            exc_info=True,
        )
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error"},
        )

    # Register routers
    application.include_router(health.router)
    application.include_router(ai.router)
    application.include_router(lab.router)
    application.include_router(explain.router)
    application.include_router(chat.router)
    application.include_router(learning.router)
    application.include_router(upload.router)
    application.include_router(ghost.router)
    application.include_router(languages.router)

    if local_graph is not None:
        # The deployed service has no route for the CLI's in-memory snapshot.
        @application.get("/api/local-graph", include_in_schema=False)
        async def get_local_graph(request: Request) -> Response:
            if request.headers.get("sec-fetch-site") == "cross-site":
                return Response(status_code=403)
            return JSONResponse(local_graph, headers={"Cache-Control": "no-store"})

    # Mount static files (Frontend build)
    static_dir = os.path.join(PROJECT_ROOT, "explorer", "dist")
    if os.path.exists(static_dir):
        application.mount(
            "/", StaticFiles(directory=static_dir, html=True), name="static"
        )

    return application


app = create_app()
