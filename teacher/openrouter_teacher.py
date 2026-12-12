import hashlib
import json
import logging
import os
import re
from collections import OrderedDict
from dataclasses import dataclass, field
from threading import RLock

from dotenv import load_dotenv
from openai import (
    APIConnectionError,
    APITimeoutError,
    OpenAI,
    RateLimitError,
    APIStatusError,
)
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)
from app.ai_models import DEFAULT_OPENROUTER_MODEL, PROVIDERS
from teacher.transport import output_text, provider_error, request_model, tokens
from teacher.contract import (
    TeacherReferences,
    display_path,
    build_chat_user_prompt,
    build_contract_system_prompt,
    build_explain_user_prompt,
    build_ghost_user_prompt,
    build_refine_learning_user_prompt,
    build_suggest_learning_user_prompt,
    extract_node_ids_from_summary,
    normalize_chat_text,
    normalize_explain_payload,
    normalize_ghost_payload,
    normalize_learning_steps,
)

load_dotenv()

_provider_retry = retry(
    stop=stop_after_attempt(2),
    wait=wait_exponential(multiplier=1, min=1, max=10),
    retry=retry_if_exception_type(
        (APIConnectionError, APITimeoutError, RateLimitError)
    ),
    reraise=True,
)

_TONE_MAP = {
    "beginner": "Explain to a newcomer. Define unfamiliar terms and show one small example.",
    "intermediate": "Explain to a junior developer. Balance clarity and technical terms.",
    "advanced": "Explain to a senior engineer. Focus on performance, memory, and advanced patterns.",
}

_FALLBACK = {
    "analogy": "The AI got a bit confused.",
    "technical": "Could not parse the response.",
    "key_takeaway": "AI output format error.",
}

_MAX_CACHE_SIZE = 256


def _repair_truncated_json(text: str) -> dict | None:
    """Best-effort recovery of a JSON object that was truncated before it was
    closed (e.g. the model hit its token limit mid-response). Returns the parsed
    dict if it can be safely closed, otherwise ``None``."""
    start = text.find("{")
    if start == -1:
        return None
    in_string = False
    escaped = False
    stack: list[str] = []
    for ch in text[start:]:
        if in_string:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_string = False
            continue
        if ch == '"':
            in_string = True
        elif ch == "{":
            stack.append("}")
        elif ch == "[":
            stack.append("]")
        elif ch in "}]" and stack:
            stack.pop()
    candidate = text[start:]
    if in_string:
        candidate += '"'
    # Drop a dangling colon/comma that would otherwise be invalid before close.
    candidate = re.sub(r"[:,]\s*$", "", candidate.rstrip())
    candidate += "".join(reversed(stack))
    try:
        result = json.loads(candidate)
    except json.JSONDecodeError:
        return None
    return result if isinstance(result, dict) else None


def _try_parse_json(text: str) -> dict:
    """Attempt to parse JSON from *text*, stripping markdown fences if present.

    Falls back to a best-effort repair of responses truncated mid-object, a
    common cause of the "AI Formatting Error" when the model hits its token
    limit before closing the JSON."""
    cleaned = re.sub(r"^```(?:json)?\s*", "", text.strip())
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError as exc:
        repaired = _repair_truncated_json(cleaned)
        if repaired is not None:
            return repaired
        raise ValueError(text) from exc


@dataclass
class NarrateStepContext:
    code_snippet: str
    node_id: str
    file_path: str | None = None
    previous_node_id: str | None = None
    edge_context: str = ""
    strategy: str = "smart"
    callers: list[str] = field(default_factory=list)
    callees: list[str] = field(default_factory=list)
    neighbors: list[str] = field(default_factory=list)


class OpenRouterTeacher:
    """Shared teacher. Keep the historic class name for API and CLI clients."""

    def __init__(
        self,
        api_key: str | None = None,
        model_name: str | None = None,
        *,
        base_url: str = "https://openrouter.ai/api/v1",
        timeout_seconds: int | None = None,
        http_referer: str | None = None,
        app_title: str | None = None,
        provider_id: str = "openrouter",
        answer_language: str = "en",
    ):
        self.provider_id = provider_id
        self.answer_language = answer_language
        self.provider_name = PROVIDERS[provider_id].name
        self.api_key = api_key
        if provider_id == "openrouter" and base_url == PROVIDERS["openrouter"].endpoint:
            self.api_key = api_key or os.getenv("OPENROUTER_API_KEY")
        self.model_name = (
            model_name or os.getenv("OPENROUTER_DEFAULT_MODEL") or ""
        ).strip() or DEFAULT_OPENROUTER_MODEL
        self.timeout_seconds = timeout_seconds or int(
            os.getenv("OPENROUTER_TIMEOUT_SECONDS", "30")
        )
        self.base_url = base_url
        self.http_referer = (
            http_referer or os.getenv("OPENROUTER_HTTP_REFERER") or ""
        ).strip() or None
        self.app_title = (
            app_title or os.getenv("OPENROUTER_APP_TITLE") or ""
        ).strip() or None
        self._explain_cache: OrderedDict[str, dict] = OrderedDict()
        self._cache_lock = RLock()

        if not self.api_key:
            self.client = None
        else:
            self.client = OpenAI(
                api_key=self.api_key,
                base_url=self.base_url,
                timeout=self.timeout_seconds,
                default_headers=self._default_headers(),
                max_retries=0,  # One retry layer, never retry a partial stream.
            )

    def _default_headers(self) -> dict[str, str]:
        if self.provider_id != "openrouter":
            return {}
        headers: dict[str, str] = {}
        if self.http_referer:
            headers["HTTP-Referer"] = self.http_referer
        if self.app_title:
            headers["X-Title"] = self.app_title
        return headers

    @_provider_retry
    def _complete(self, **kwargs):
        response = request_model(
            self.client, self.provider_id, self.answer_language, **kwargs
        )
        return output_text(response, self.provider_id)

    def check_connection(self) -> bool:
        """Read the provider catalog. No code, conversation or generation."""
        if not self.client:
            raise ValueError("Missing client")
        page = self.client.models.list()
        return any(
            model.id in {self.model_name, f"models/{self.model_name}"}
            for model in page.data
        )

    def explain_code(
        self,
        code_snippet: str,
        context: str = "",
        level: str = "intermediate",
        node_id: str = "",
        file_path: str | None = None,
        callers: list[str] | None = None,
        callees: list[str] | None = None,
        neighbors: list[str] | None = None,
    ) -> dict:
        if not self.client:
            return {
                "analogy": "API Key Missing",
                "technical": "OpenRouter API key is required.",
                "key_takeaway": "Add a valid key in AI Settings.",
            }

        tone = _TONE_MAP.get(level, _TONE_MAP["intermediate"])
        refs = TeacherReferences(
            node_id=node_id,
            file_path=file_path,
            callers=callers or [],
            callees=callees or [],
            neighbors=neighbors or [],
        )
        user_prompt = build_explain_user_prompt(
            code_snippet=code_snippet,
            level_tone=tone,
            context=context,
            references=refs,
        )

        cache_key = hashlib.sha256(
            f"{self.model_name}|{user_prompt}".encode()
        ).hexdigest()
        with self._cache_lock:
            cached = self._explain_cache.get(cache_key)
            if cached is not None:
                self._explain_cache.move_to_end(cache_key)
                return cached

        try:
            raw = self._complete(
                model=self.model_name,
                messages=[
                    {
                        "role": "system",
                        "content": build_contract_system_prompt("explain-json"),
                    },
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.4,
                # The explain contract asks for analogy + key_takeaway + 7
                # grounded sections in a single JSON object. 600 tokens was too
                # small and the model's reply was frequently truncated mid-JSON,
                # which failed json.loads and surfaced as an "AI Formatting
                # Error". Give the structured payload enough room to complete.
                max_tokens=2000,
                top_p=1,
                stream=False,
                response_format={"type": "json_object"},
            )
            parsed = _try_parse_json(raw)
            result = (
                normalize_explain_payload(parsed, refs)
                if isinstance(parsed, dict)
                else {**_FALLBACK, "technical": "Could not parse the AI response."}
            )
            with self._cache_lock:
                self._explain_cache[cache_key] = result
                self._explain_cache.move_to_end(cache_key)
                if len(self._explain_cache) > _MAX_CACHE_SIZE:
                    self._explain_cache.popitem(last=False)
            return result
        except ValueError:
            return {
                "analogy": "AI Formatting Error",
                "technical": "The model did not return a valid structured answer.",
                "key_takeaway": "Try a smaller selection or another model.",
                "is_error": True,
            }
        except Exception as exc:
            status, message = provider_error(self.provider_id, exc)
            if not isinstance(exc, (APIConnectionError, APIStatusError)):
                message = "An unexpected error occurred."
            return {
                "analogy": "Invalid API Key" if status == 401 else "Connection Error",
                "technical": message,
                "key_takeaway": "Check your model and API key in AI Settings."
                if status in (400, 401)
                else "Try again in a moment.",
                "is_error": True,
            }

    def chat(
        self,
        code_snippet: str,
        question: str,
        history: list[dict] | None = None,
        project_context: str = "",
        node_id: str = "",
        file_path: str | None = None,
        callers: list[str] | None = None,
        callees: list[str] | None = None,
        neighbors: list[str] | None = None,
    ) -> str:
        if not self.client:
            return "OpenRouter API key missing. Add one in AI Settings."

        refs = TeacherReferences(
            node_id=node_id,
            file_path=file_path,
            callers=callers or [],
            callees=callees or [],
            neighbors=neighbors or [],
        )
        system_msg = build_contract_system_prompt("chat-json")
        user_msg = build_chat_user_prompt(
            code_snippet=code_snippet,
            question=question,
            project_context=project_context,
            references=refs,
        )

        messages: list[dict] = [{"role": "system", "content": system_msg}]
        if history:
            messages.extend(history)
        messages.append({"role": "user", "content": user_msg})

        try:
            raw = self._complete(
                model=self.model_name,
                messages=messages,
                temperature=0.5,
                max_tokens=800,
                top_p=1,
                stream=False,
                response_format={"type": "json_object"},
            )
            return normalize_chat_text(raw, refs)
        except Exception as exc:
            return provider_error(self.provider_id, exc)[1]

    def stream_chat(
        self,
        code_snippet: str,
        question: str,
        history: list[dict] | None = None,
        project_context: str = "",
        node_id: str = "",
        file_path: str | None = None,
        callers: list[str] | None = None,
        callees: list[str] | None = None,
        neighbors: list[str] | None = None,
    ):
        if not self.client:
            yield "API key missing. Add one in AI Settings."
            return
        refs = TeacherReferences(
            node_id=node_id,
            file_path=file_path,
            callers=callers or [],
            callees=callees or [],
            neighbors=neighbors or [],
        )
        context = {
            "selection": refs.render(),
            "code": code_snippet[:16000],
            "project": project_context[:4000],
            "question": question,
        }
        system = build_contract_system_prompt("chat-stream") + (
            " Answer the user's question directly in concise Markdown. "
            "Cite a concrete symbol or call site as evidence. For proposed edits, "
            "identify an affected caller and one test when the evidence supports it. "
            "Never claim to have run code or tests. Do not wrap the answer in JSON."
        )
        messages = [
            {"role": "system", "content": system},
            *(history or [])[-8:],
            {"role": "user", "content": json.dumps(context, ensure_ascii=False)},
        ]
        started = False
        try:
            stream = request_model(
                self.client,
                self.provider_id,
                self.answer_language,
                model=self.model_name,
                messages=messages,
                stream=True,
                max_tokens=1200,
            )
            for text in tokens(stream, self.provider_id):
                started = True
                yield text
            if not started:
                yield "No text returned. Try another model or shorten the question."
        except Exception as exc:
            message = provider_error(self.provider_id, exc)[1]
            yield ("\n\nResponse interrupted. " if started else "") + message

    def narrate_step(self, context: NarrateStepContext) -> dict:
        if not self.client:
            return {
                "narration": "OpenRouter API key missing; narration is unavailable.",
                "relationship": "",
                "importance": "low",
            }

        snippet_hash = hashlib.sha256(context.code_snippet.encode()).hexdigest()[:16]
        cache_key = hashlib.sha256(
            (
                f"ghost|{context.file_path or ''}|{context.node_id}|"
                f"{context.previous_node_id or ''}|{snippet_hash}|{self.model_name}"
            ).encode()
        ).hexdigest()
        with self._cache_lock:
            cached = self._explain_cache.get(cache_key)
            if cached is not None:
                self._explain_cache.move_to_end(cache_key)
                return cached

        transition = (
            f"The ghost just moved from '{context.previous_node_id}' to '{context.node_id}' "
            f"(strategy: {context.strategy})."
            if context.previous_node_id
            else f"The ghost starts at '{context.node_id}' (strategy: {context.strategy})."
        )

        refs = TeacherReferences(
            node_id=context.node_id,
            file_path=context.file_path,
            callers=context.callers,
            callees=context.callees,
            neighbors=context.neighbors,
        )
        system_msg = build_contract_system_prompt("ghost-json")
        user_prompt = build_ghost_user_prompt(
            transition=transition,
            edge_context=context.edge_context,
            code_snippet=context.code_snippet[:1500],
            references=refs,
        )

        try:
            raw = self._complete(
                model=self.model_name,
                messages=[
                    {"role": "system", "content": system_msg},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.5,
                max_tokens=150,
                top_p=1,
                stream=False,
                response_format={"type": "json_object"},
            )
            parsed = _try_parse_json(raw)
            result = (
                normalize_ghost_payload(parsed, refs)
                if isinstance(parsed, dict)
                else {
                    "narration": "",
                    "relationship": refs.render(),
                    "importance": "low",
                }
            )
            with self._cache_lock:
                self._explain_cache[cache_key] = result
                self._explain_cache.move_to_end(cache_key)
                if len(self._explain_cache) > _MAX_CACHE_SIZE:
                    self._explain_cache.popitem(last=False)
            return result
        except APITimeoutError:
            logging.warning("Timeout during ghost narration")
            return {
                "narration": "Narration timed out.",
                "relationship": "",
                "importance": "low",
            }
        except Exception as exc:
            provider_error(self.provider_id, exc)
            return {"narration": "", "relationship": "", "importance": "low"}

    def refine_learning_path(
        self,
        baseline_steps: list[dict],
        allowed_node_ids: list[str],
    ) -> list[dict]:
        if not self.client:
            return []

        # Send only the fields the model needs to reorder. Stripping `score`,
        # `signals`, `step`, etc. typically halves prompt input tokens for an
        # 8-step window without affecting refinement quality.
        slim_steps = [
            {
                key: display_path(step[key])
                if key == "file_path" and step[key]
                else step[key]
                for key in ("node_id", "node_name", "file_path", "reason")
                if key in step
            }
            for step in baseline_steps
        ]

        system_msg = build_contract_system_prompt("learning-path-refine")
        user_prompt = build_refine_learning_user_prompt(
            slim_steps=slim_steps,
            allowed_node_ids=allowed_node_ids,
        )

        try:
            raw = self._complete(
                model=self.model_name,
                messages=[
                    {"role": "system", "content": system_msg},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.2,
                max_tokens=700,
                top_p=1,
                stream=False,
                response_format={"type": "json_object"},
            )
            parsed = _try_parse_json(raw)
            steps = parsed.get("steps") if isinstance(parsed, dict) else []
            return normalize_learning_steps(
                steps,
                allowed_node_ids=allowed_node_ids,
                include_step_numbers=False,
            )
        except Exception as exc:
            provider_error(self.provider_id, exc)
            return []

    def suggest_learning_path(
        self,
        nodes_summary: str,
        edges_summary: str,
        file_path: str,
        allowed_node_ids: list[str] | None = None,
    ) -> list[dict]:
        if not self.client:
            return [
                {
                    "step": 1,
                    "node_id": "missing_key",
                    "reason": "OpenRouter API key missing.",
                }
            ]

        node_ids = allowed_node_ids or extract_node_ids_from_summary(nodes_summary)
        system_msg = build_contract_system_prompt("learning-path-suggest")
        user_prompt = build_suggest_learning_user_prompt(
            nodes_summary=nodes_summary,
            edges_summary=edges_summary,
            file_path=file_path,
            allowed_node_ids=node_ids,
        )

        try:
            raw = self._complete(
                model=self.model_name,
                messages=[
                    {"role": "system", "content": system_msg},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.3,
                max_tokens=600,
                top_p=1,
                stream=False,
                response_format={"type": "json_object"},
            )
            parsed = _try_parse_json(raw)
            if not isinstance(parsed, dict) or "steps" not in parsed:
                raise ValueError(raw)
            normalized = normalize_learning_steps(
                parsed["steps"],
                allowed_node_ids=node_ids,
                include_step_numbers=True,
            )
            if normalized:
                return normalized
            raise ValueError(raw)
        except ValueError:
            return [
                {
                    "step": 1,
                    "node_id": "parse_error",
                    "reason": "Could not parse the AI response.",
                }
            ]
        except Exception as exc:
            status, message = provider_error(self.provider_id, exc)
            code = {
                401: "auth_error",
                429: "rate_limit_error",
                400: "bad_request_error",
                504: "timeout",
            }.get(status, "connection_error")
            if not isinstance(exc, (APIConnectionError, APIStatusError)):
                code, message = "error", "An unexpected error occurred."
            return [{"step": 1, "node_id": code, "reason": message}]
