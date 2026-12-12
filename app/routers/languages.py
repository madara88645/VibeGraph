"""Discover the active server-side language registry at /api/languages.

Frontend file pickers also maintain a client allowlist so they can filter
sources before an upload, even while the server is unreachable.
"""

from fastapi import APIRouter, Request

from analyst.languages import all_languages
from app.rate_limit import limiter, CHAT_LIMIT

router = APIRouter(prefix="/api", tags=["languages"])


@router.get(
    "/languages",
    summary="List source languages VibeGraph can analyse",
)
@limiter.limit(CHAT_LIMIT)
def list_languages(request: Request) -> dict:
    return {"languages": all_languages()}
