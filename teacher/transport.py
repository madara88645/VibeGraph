"""Translate the teacher's constrained requests into supported vendor APIs.

Identity and secrets are resolved per request in app.dependencies. This adapter
owns wire differences only. Never accept a destination from the request body.
"""

from collections.abc import Iterator
import logging
from typing import Any

from openai import (
    APIConnectionError,
    APIStatusError,
    APITimeoutError,
    AuthenticationError,
    BadRequestError,
    RateLimitError,
)

from app.ai_models import PROVIDERS


def provider_error(provider: str, exc: Exception) -> tuple[int, str]:
    """Never reflect upstream bodies, request headers or code into error text."""
    name = PROVIDERS[provider].name
    logging.warning("%s request failed (%s)", name, type(exc).__name__)
    if isinstance(exc, AuthenticationError):
        return 401, f"{name} API key is invalid or expired. Check AI Settings."
    if isinstance(exc, RateLimitError):
        return 429, f"{name} reached a rate or billing limit. Check your plan."
    if isinstance(exc, APITimeoutError):
        return 504, f"{name} took too long. Try again in a moment."
    if isinstance(exc, APIConnectionError):
        return 502, f"Cannot reach {name}. Check connectivity and try again."
    if isinstance(exc, BadRequestError):
        return 400, f"{name} rejected the request. Check the model and input size."
    if isinstance(exc, APIStatusError):
        return 502, f"{name} returned HTTP {exc.status_code}. Check model access."
    return 502, f"{name} API error: An unexpected error occurred."


def supports_json_object(provider: str) -> bool:
    """Whether this adapter forwards the provider's JSON object option."""
    if PROVIDERS[provider].protocol == "responses":
        return provider == "openai"
    return provider not in {"anthropic", "together"}


def output_budget(provider: str, requested: int) -> int:
    """Match the tokens requested on the wire, including headroom for reasoning."""
    if PROVIDERS[provider].protocol == "responses" or provider in {
        "deepseek",
        "gemini",
        "together",
    }:
        return max(1024, requested * 2)
    return requested


def request_model(client: Any, provider: str, language: str, **options: Any) -> Any:
    """Use Responses for native Responses providers and Chat Completions elsewhere."""
    messages = [dict(m) for m in options.pop("messages")]
    if language == "tr" and messages and messages[0]["role"] == "system":
        messages[0]["content"] += (
            "\nWrite all explanatory text in Turkish. Preserve code identifiers, "
            "file names, required JSON keys and enum values exactly."
        )
    if PROVIDERS[provider].protocol == "responses":
        request: dict[str, Any] = {
            "model": options["model"],
            "input": messages,
            "stream": options.get("stream", False),
            "store": False,
            "max_output_tokens": output_budget(provider, options["max_tokens"]),
        }
        if supports_json_object(provider) and options.get("response_format"):
            request["text"] = {"format": options["response_format"]}
        return client.responses.create(**request)
    if not supports_json_object(provider):
        # Anthropic rejects json_object and restricts sampling knobs for
        # newer models. Retain the JSON contract in the prompt and parser.
        for key in ("response_format", "temperature", "top_p"):
            options.pop(key, None)
    if "max_tokens" in options:
        options["max_tokens"] = output_budget(provider, options["max_tokens"])
    return client.chat.completions.create(messages=messages, **options)


def output_text(completion: Any, provider: str) -> str:
    if PROVIDERS[provider].protocol == "responses":
        return completion.output_text or ""
    return completion.choices[0].message.content or ""


def tokens(stream: Any, provider: str) -> Iterator[str]:
    """Ignore private reasoning/tool events. Always close a cancelled stream."""
    native = PROVIDERS[provider].protocol == "responses"
    try:
        for item in stream:
            if native:
                if item.type in ("error", "response.failed", "response.incomplete"):
                    raise ValueError("Incomplete response")
                if item.type != "response.output_text.delta":
                    continue
                text = item.delta
            else:
                if not item.choices:
                    continue
                text = item.choices[0].delta.content
            if isinstance(text, str) and text:
                yield text
    finally:
        close = getattr(stream, "close", None)
        if close:
            close()
