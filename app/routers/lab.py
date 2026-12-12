"""Opt-in evaluation on built-in examples. Never run generated code or accept prompts."""

import os
from time import perf_counter
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from openai import NotFoundError
from pydantic import BaseModel, ConfigDict, Field

from app import dependencies
from app.ai_models import PROVIDERS
from app.lab.engine import TASKS, REVISION, grade, messages, public_catalog
from app.rate_limit import limiter
from teacher.transport import (
    request_model,
    output_text,
    output_budget,
    provider_error,
    supports_json_object,
)

REQUEST_TOKENS = 160
router = APIRouter(prefix="/api/lab", tags=["agent lab"])


@router.get(
    "", summary="Read exercises and reference measurements without calling a model"
)
def catalog():
    return {
        **public_catalog(),
        "outputLimits": {p: output_budget(p, REQUEST_TOKENS) for p in PROVIDERS},
        "responseModes": {
            p: "object" if supports_json_object(p) else "prompt" for p in PROVIDERS
        },
    }


class Trial(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    revision: str = Field(min_length=1, max_length=64)
    caseId: str = Field(min_length=1, max_length=40)
    mode: Literal["prompt", "brief", "skill"]
    model: str = Field(min_length=1, max_length=120, pattern=r"^\S+$")


def _tokens(usage, chat_field: str, native_field: str) -> int | None:
    for field in (chat_field, native_field):
        value = getattr(usage, field, None)
        if type(value) is int and value >= 0:
            return value
    return None


@router.post("/trial", summary="Run and grade exactly one fixed benchmark prompt")
@limiter.limit(os.getenv("VIBEGRAPH_RATE_LIMIT_LAB", "45/minute"))
def trial(request: Request, selection: Trial):
    if selection.revision != REVISION:
        raise HTTPException(
            409, "The exercises changed. Reload Agent Lab before running."
        )
    if selection.caseId not in TASKS:
        raise HTTPException(400, "Unknown exercise.")
    provider = request.headers.get("X-VibeGraph-Provider", "openrouter").strip().lower()
    # Multiple calls can add up. Never spend the deployment's fallback key.
    if provider != "ollama" and not dependencies._get_bearer_token(request):
        raise HTTPException(401, "Agent Lab requires a personal key. Open AI Settings.")
    teacher = dependencies.get_teacher_for_request(request, selection.model)
    prompt = messages(selection.caseId, selection.mode)
    try:
        started = perf_counter()
        # No retry wrapper, history, source upload, or client-controlled endpoint.
        response = request_model(
            teacher.client,
            teacher.provider_id,
            "en",
            model=teacher.model_name,
            messages=prompt,
            max_tokens=REQUEST_TOKENS,
            temperature=0.2,
            response_format={"type": "json_object"},
        )
        elapsed = round((perf_counter() - started) * 1000)
        text = output_text(response, teacher.provider_id)
        usage = getattr(response, "usage", None)
    except NotFoundError:
        # A listed model name can still be unavailable for generation.
        raise HTTPException(
            status_code=404,
            detail="Model unavailable. Check the model ID in AI Settings.",
        ) from None
    except Exception as err:
        status, message = provider_error(teacher.provider_id, err)
        raise HTTPException(status_code=status, detail=message) from None
    return {
        "revision": REVISION,
        "provider": teacher.provider_id,
        "decoding": "object" if supports_json_object(teacher.provider_id) else "prompt",
        "model": teacher.model_name,
        "caseId": selection.caseId,
        "mode": selection.mode,
        "elapsedMs": elapsed,
        "inputTokens": _tokens(usage, "prompt_tokens", "input_tokens"),
        "outputTokens": _tokens(usage, "completion_tokens", "output_tokens"),
        **grade(selection.caseId, text),
    }
