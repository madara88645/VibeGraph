"""Routes for frontend AI configuration discovery."""

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from teacher.transport import provider_error

import app.dependencies as deps
from app.rate_limit import CHAT_LIMIT, limiter

router = APIRouter(prefix="/api", tags=["ai"])


@router.get("/ai-config", summary="Public AI provider configuration")
@limiter.limit(CHAT_LIMIT)
def get_ai_config(request: Request):
    """Return safe frontend-facing AI configuration details."""
    return deps.get_public_ai_config()


class ModelCheck(BaseModel):
    model: str = Field(min_length=1, max_length=120)


@router.post("/ai-check", summary="Check catalog access without sending project code")
@limiter.limit(CHAT_LIMIT)
def check_connection(request: Request, selection: ModelCheck):
    teacher = deps.get_teacher_for_request(request, selection.model)
    try:
        listed = teacher.check_connection()
    except Exception as exc:
        status, message = provider_error(teacher.provider_id, exc)
        raise HTTPException(status_code=status, detail=message) from None
    return {"provider": teacher.provider_id, "model": selection.model, "listed": listed}
