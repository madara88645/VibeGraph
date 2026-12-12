"""Exercise real provider request paths with in-memory SDK replacements only."""

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from openai import AuthenticationError

from app import create_app
from app.ai_models import PROVIDERS
from app.dependencies import get_teacher_for_request, provider_catalog
from app.routers.chat import format_sse_event
from teacher.contract import TeacherReferences, build_chat_user_prompt
from teacher.transport import output_text, provider_error, request_model, tokens


def request_for(key, token="example"):
    headers = {"X-VibeGraph-Provider": key, "Accept-Language": "tr"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return SimpleNamespace(headers=headers)


@pytest.mark.parametrize("key", PROVIDERS)
def test_provider_configuration_and_both_completions(key, monkeypatch):
    monkeypatch.setenv("VIBEGRAPH_OLLAMA_MODELS", "qwen3:8b")
    monkeypatch.setenv("OPENROUTER_API_KEY", "server-only")
    monkeypatch.setenv("ALLOW_SERVER_FALLBACK_KEY", "true")
    with patch("teacher.openrouter_teacher.OpenAI") as sdk:
        teacher = get_teacher_for_request(
            request_for(key, "" if key == "ollama" else "tab-only")
        )
    options = sdk.call_args.kwargs
    assert options["api_key"] == ("ollama" if key == "ollama" else "tab-only")
    assert options["base_url"] == PROVIDERS[key].endpoint
    assert "server-only" not in repr(provider_catalog())
    if key != "openrouter":
        assert options["default_headers"] == {}
    assert teacher.answer_language == "tr"

    kwargs = dict(
        model=teacher.model_name,
        messages=[{"role": "system", "content": "Return JSON."}],
        max_tokens=1200,
        temperature=0.4,
        top_p=1,
        response_format={"type": "json_object"},
    )
    client = sdk.return_value
    raw = request_model(client, key, "tr", **kwargs)
    if PROVIDERS[key].protocol == "responses":
        body = client.responses.create.call_args.kwargs
        assert body["store"] is False
        assert "Turkish" in body["input"][0]["content"]
        raw.output_text = "ok"
        stream = [
            SimpleNamespace(type="response.reasoning.delta", delta="skip"),
            SimpleNamespace(type="response.output_text.delta", delta="visible"),
        ]
    else:
        body = client.chat.completions.create.call_args.kwargs
        assert "Turkish" in body["messages"][0]["content"]
        if key == "anthropic":
            assert not {"top_p", "temperature", "response_format"}.intersection(body)
        raw.choices = [SimpleNamespace(message=SimpleNamespace(content="ok"))]
        stream = [
            SimpleNamespace(choices=[]),
            SimpleNamespace(
                choices=[SimpleNamespace(delta=SimpleNamespace(content="visible"))]
            ),
        ]
    assert output_text(raw, key) == "ok"
    assert list(tokens(stream, key)) == ["visible"]
    assert kwargs["messages"][0]["content"] == "Return JSON."


@pytest.mark.parametrize("provider", ["openai", "groq", "anthropic", "xai", "gemini"])
def test_openrouter_key_is_never_a_fallback_for_another_provider(provider, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "must-stay-on-router")
    with (
        patch("app.dependencies.is_server_fallback_enabled", return_value=True),
        patch("teacher.openrouter_teacher.OpenAI") as sdk,
    ):
        with pytest.raises(HTTPException) as failure:
            get_teacher_for_request(request_for(provider, ""))
        assert failure.value.status_code == 401
        with pytest.raises(HTTPException) as failure:
            get_teacher_for_request(request_for(provider), "not-listed")
        assert failure.value.status_code == 400
        sdk.assert_not_called()


def test_local_models_are_explicit_and_never_receive_a_browser_key(monkeypatch):
    monkeypatch.delenv("VIBEGRAPH_OLLAMA_MODELS", raising=False)
    assert "ollama" not in [p["id"] for p in provider_catalog()]
    for provider in ["ollama", "other", "https://example.com"]:
        with pytest.raises(HTTPException):
            get_teacher_for_request(request_for(provider))
    monkeypatch.setenv("VIBEGRAPH_OLLAMA_MODELS", "qwen3:8b, ,model name, qwen3:8b")
    assert PROVIDERS["ollama"].configured_models() == ("qwen3:8b",)
    with pytest.raises(HTTPException, match="Do not send a key"):
        get_teacher_for_request(request_for("ollama"))


def test_catalog_check_never_generates_text():
    client = TestClient(create_app())
    with patch("teacher.openrouter_teacher.OpenAI") as sdk:
        sdk.return_value.models.list.return_value.data = [
            SimpleNamespace(id="gpt-5.4-mini")
        ]
        result = client.post(
            "/api/ai-check",
            headers=request_for("openai").headers,
            json={"model": "gpt-5.4-mini"},
        )
        assert result.status_code == 200
        assert result.json() == {
            "provider": "openai",
            "model": "gpt-5.4-mini",
            "listed": True,
        }
        sdk.return_value.chat.completions.create.assert_not_called()
        sdk.return_value.responses.create.assert_not_called()


def test_real_stream_yields_separate_tokens_and_preserves_trailing_line_breaks():
    with patch("teacher.openrouter_teacher.OpenAI") as sdk:
        teacher = get_teacher_for_request(request_for("openai"))
    stream = MagicMock()
    stream.__iter__.return_value = iter(
        [
            SimpleNamespace(type="response.output_text.delta", delta=text)
            for text in ("First\n", "Second")
        ]
    )
    sdk.return_value.responses.create.return_value = stream
    assert list(teacher.stream_chat("def f(): pass", "How?")) == ["First\n", "Second"]
    assert format_sse_event("First\n") == "data: First\ndata: \n\n"
    stream.close.assert_called_once()
    assert sdk.return_value.responses.create.call_args.kwargs["stream"] is True


def test_errors_and_prompts_do_not_expose_private_locations_or_auth_details(caplog):
    exc = AuthenticationError(
        "secret-upstream-reply", response=MagicMock(status_code=401), body=None
    )
    status, text = provider_error("anthropic", exc)
    assert status == 401 and "Anthropic" in text
    assert "secret-upstream-reply" not in text + caplog.text
    refs = TeacherReferences(
        node_id="header", file_path="/tmp/vibegraph_upload_abc/repo/src/ui.tsx"
    )
    prompt = build_chat_user_prompt(
        code_snippet="export const title = '```';",
        question="?",
        project_context="",
        references=refs,
    )
    assert "/tmp/" not in prompt
    assert "repo/src/ui.tsx" in prompt
    assert "````tsx" in prompt


def test_learning_review_strips_upload_paths_and_windows_server_prefixes():
    with patch("teacher.openrouter_teacher.OpenAI") as sdk:
        teacher = get_teacher_for_request(request_for("openai"))
    sdk.return_value.responses.create.return_value.output_text = '{"steps": []}'
    teacher.refine_learning_path(
        [
            {"node_id": "save", "file_path": "/tmp/vibegraph_upload_x/pkg/save.py"},
            {"node_id": "run", "file_path": r"C:\private\app\run.py"},
        ],
        allowed_node_ids=["save", "run"],
    )
    payload = str(sdk.return_value.responses.create.call_args.kwargs["input"])
    assert "pkg/save.py" in payload and "run.py" in payload
    assert "private" not in payload and "vibegraph_upload" not in payload
