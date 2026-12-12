"""Shared dependencies and AI configuration helpers for the VibeGraph API."""

import os
from urllib.parse import urlsplit

from analyst.analyzer import MAX_FILE_SIZE
from fastapi import HTTPException, Request

from analyst.exporter import GraphExporter
from app.ai_models import CURATED_MODELS, DEFAULT_OPENROUTER_MODEL, PROVIDERS
from teacher.openrouter_teacher import OpenRouterTeacher


OPENROUTER_BASE_URL = PROVIDERS["openrouter"].endpoint
DEFAULT_MAX_UPLOAD_BYTES = 25 * 1024 * 1024

teacher = None
exporter = GraphExporter()


def _env_flag(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def get_default_model() -> str:
    model_name = (os.getenv("OPENROUTER_DEFAULT_MODEL") or "").strip()
    return model_name or DEFAULT_OPENROUTER_MODEL


def get_allowed_models() -> list[str]:
    models: list[str] = []
    configured = (os.getenv("OPENROUTER_ALLOWED_MODELS") or "").split(",")
    for candidate in [get_default_model(), *CURATED_MODELS, *configured]:
        model_name = (candidate or "").strip()
        if model_name and model_name not in models:
            models.append(model_name)
    return models


def _get_bearer_token(request: Request) -> str | None:
    authorization = request.headers.get("Authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer":
        return None
    cleaned = token.strip()
    return cleaned or None


def is_server_fallback_enabled() -> bool:
    if not _env_flag("ALLOW_SERVER_FALLBACK_KEY", default=False):
        return False
    return bool((os.getenv("OPENROUTER_API_KEY") or "").strip())


def get_max_upload_bytes() -> int:
    raw_value = os.getenv("VIBEGRAPH_MAX_UPLOAD_BYTES", str(DEFAULT_MAX_UPLOAD_BYTES))
    try:
        parsed = int(raw_value)
    except (TypeError, ValueError):
        return DEFAULT_MAX_UPLOAD_BYTES
    return parsed if parsed > 0 else DEFAULT_MAX_UPLOAD_BYTES


def get_public_upload_config() -> dict[str, int]:
    return {
        "maxTotalBytes": get_max_upload_bytes(),
        "maxPerFileBytes": MAX_FILE_SIZE,
    }


def provider_catalog() -> list[dict[str, object]]:
    result: list[dict[str, object]] = []
    for key, profile in PROVIDERS.items():
        models = (
            get_allowed_models()
            if key == "openrouter"
            else list(profile.configured_models())
        )
        if not models:
            continue
        server_access = key == "ollama" or (
            key == "openrouter" and is_server_fallback_enabled()
        )
        result.append(
            {
                "id": key,
                "name": profile.name,
                "host": urlsplit(profile.endpoint).hostname,
                "defaultModel": models[0],
                "allowedModels": models,
                "requiresUserKey": not server_access,
            }
        )
    return result


def get_public_ai_config() -> dict[str, object]:
    return {
        "provider": "openrouter",
        "providers": provider_catalog(),
        "defaultModel": get_default_model(),
        "allowedModels": get_allowed_models(),
        "requiresUserKey": not is_server_fallback_enabled(),
        "uploadLimits": get_public_upload_config(),
    }


def resolve_model_name(requested_model: str | None) -> str:
    model_name = (requested_model or "").strip() or get_default_model()
    allowed_models = get_allowed_models()
    if model_name not in allowed_models:
        raise HTTPException(
            status_code=400,
            detail=(f"Unsupported model. Allowed models: {', '.join(allowed_models)}"),
        )
    return model_name


def resolve_openrouter_api_key(request: Request) -> str:
    bearer_token = _get_bearer_token(request)
    if bearer_token:
        return bearer_token

    if is_server_fallback_enabled():
        return os.getenv("OPENROUTER_API_KEY", "").strip()

    raise HTTPException(
        status_code=401,
        detail="OpenRouter API key required. Open AI Settings to continue.",
    )


def get_teacher_for_request(
    request: Request,
    requested_model: str | None = None,
):
    if teacher is not None:
        return teacher

    provider_id = (
        request.headers.get("X-VibeGraph-Provider", "openrouter").strip().lower()
    )
    profile = PROVIDERS.get(provider_id)
    if profile is None or not profile.configured_models():
        raise HTTPException(status_code=400, detail="Provider is not enabled.")
    if provider_id == "openrouter":
        key = resolve_openrouter_api_key(request)
        model = resolve_model_name(requested_model)
    else:
        allowed = profile.configured_models()
        model = (requested_model or "").strip() or allowed[0]
        if model not in allowed:
            raise HTTPException(
                status_code=400, detail="Unsupported model for this provider."
            )
        token = _get_bearer_token(request)
        if provider_id == "ollama":
            if token:
                raise HTTPException(
                    status_code=400, detail="Do not send a key to Ollama."
                )
            key = "ollama"
        elif not token:
            # A deployment's OpenRouter key must never leave its own provider.
            raise HTTPException(
                status_code=401, detail=f"{profile.name} API key required."
            )
        else:
            key = token

    return OpenRouterTeacher(
        api_key=key,
        model_name=model,
        base_url=profile.endpoint,
        provider_id=provider_id,
        answer_language="tr"
        if request.headers.get("Accept-Language", "").lower().startswith("tr")
        else "en",
        http_referer=os.getenv(
            "OPENROUTER_HTTP_REFERER", "https://vibegraph.vercel.app"
        ),
        app_title=os.getenv("OPENROUTER_APP_TITLE", "VibeGraph"),
    )
