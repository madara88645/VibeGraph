"""Fixed provider destinations and server-controlled model lists."""

from dataclasses import dataclass
import os
import re

DEFAULT_OPENROUTER_MODEL = "deepseek/deepseek-v4-flash"

CURATED_MODELS = [
    "deepseek/deepseek-v4-flash",
    "qwen/qwen3-coder-30b-a3b-instruct",
    "google/gemini-3.1-flash-lite",
    "anthropic/claude-sonnet-4.6",
]


@dataclass(frozen=True)
class Provider:
    key: str
    name: str
    endpoint: str
    models: tuple[str, ...]
    protocol: str = "chat"

    def configured_models(self) -> tuple[str, ...]:
        # A deployment can update retired models without accepting a client URL.
        raw = os.getenv(f"VIBEGRAPH_{self.key.upper()}_MODELS", "")
        configured = dict.fromkeys(
            model.strip()
            for model in raw.split(",")
            if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/:-]{0,119}", model.strip())
        )
        return tuple(configured) or self.models


PROVIDERS = {
    p.key: p
    for p in (
        Provider(
            "openrouter",
            "OpenRouter",
            "https://openrouter.ai/api/v1",
            tuple(CURATED_MODELS),
        ),
        Provider(
            "openai",
            "OpenAI",
            "https://api.openai.com/v1",
            ("gpt-5.4-mini", "gpt-5.5"),
            "responses",
        ),
        Provider(
            "anthropic",
            "Anthropic",
            "https://api.anthropic.com/v1",
            ("claude-sonnet-4-6", "claude-opus-5-5"),
        ),
        Provider(
            "gemini",
            "Google Gemini",
            "https://generativelanguage.googleapis.com/v1beta/openai",
            ("gemini-3.1-flash-lite", "gemini-4-hydrogen"),
        ),
        Provider(
            "deepseek",
            "DeepSeek",
            "https://api.deepseek.com",
            ("deepseek-flash", "deepseek-v4-pro"),
        ),
        Provider(
            "groq",
            "Groq",
            "https://api.groq.com/openai/v1",
            ("llama-3.3-70b-versatile", "llama-3.1-8b-instant"),
        ),
        Provider(
            "mistral",
            "Mistral",
            "https://api.mistral.ai/v1",
            ("mistral-small-latest", "mistral-large-latest"),
        ),
        Provider("xai", "xAI", "https://api.x.ai/v1", ("grok-4.7",), "responses"),
        Provider(
            "together",
            "Together AI",
            "https://api.together.ai/v1",
            ("Qwen/Qwen3.6-Plus",),
        ),
        # Local to the backend, not the browser. Deliberately off unless an
        # operator lists installed models via VIBEGRAPH_OLLAMA_MODELS.
        Provider("ollama", "Ollama", "http://127.0.0.1:11434/v1", ()),
    )
}
