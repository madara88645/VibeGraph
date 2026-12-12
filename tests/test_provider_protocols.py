"""Exercise FastAPI, real SDK serialization and SSE parsing without a vendor call."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import httpx
from openai import OpenAI
import pytest
from fastapi.testclient import TestClient

from app import create_app
from app.ai_models import PROVIDERS
from app.dependencies import provider_catalog
from app.utils.security import UPLOAD_PREFIX


def answer(native):
    text = json.dumps(
        {
            "analogy": "A calculator",
            "technical": "An amount with a discount",
            "key_takeaway": "Check the threshold.",
        }
    )
    if native:
        return {
            "object": "response",
            "id": "resp_1",
            "status": "completed",
            "output": [
                {
                    "type": "message",
                    "role": "assistant",
                    "status": "completed",
                    "id": "msg_1",
                    "content": [
                        {"type": "output_text", "text": text, "annotations": []}
                    ],
                }
            ],
        }
    return {
        "object": "chat.completion",
        "choices": [
            {
                "index": 0,
                "finish_reason": "stop",
                "message": {"role": "assistant", "content": text},
            }
        ],
    }


def stream(native):
    for index, text in enumerate(["Check ", "total.", "\nTest."]):
        if native:
            data = {
                "type": "response.output_text.delta",
                "sequence_number": index,
                "content_index": 0,
                "output_index": 0,
                "item_id": "msg_1",
                "delta": text,
            }
        else:
            data = {
                "object": "chat.completion.chunk",
                "choices": [{"index": 0, "delta": {"content": text}}],
            }
        yield f"data: {json.dumps(data)}\n\n"
    yield "data: [DONE]\n\n"


@pytest.mark.parametrize("provider", PROVIDERS)
def test_real_sdk_protocol(provider, monkeypatch):
    monkeypatch.setenv("VIBEGRAPH_OLLAMA_MODELS", "local:demo")
    monkeypatch.setenv("ALLOW_SERVER_FALLBACK_KEY", "false")
    model = next(p["defaultModel"] for p in provider_catalog() if p["id"] == provider)
    profile = PROVIDERS[provider]
    native = profile.protocol == "responses"
    headers = {"X-VibeGraph-Provider": provider, "Accept-Language": "tr"}
    if provider != "ollama":
        headers["Authorization"] = "Bearer test-only"
    requests = []

    def respond(request):
        requests.append(request)
        if request.method == "GET":
            return httpx.Response(
                200, json={"object": "list", "data": [{"id": model, "object": "model"}]}
            )
        body = json.loads(request.content)
        if body.get("stream"):
            return httpx.Response(
                200,
                headers={"content-type": "text/event-stream"},
                text="".join(stream(native)),
            )
        return httpx.Response(200, json=answer(native))

    def sdk(**kwargs):
        return OpenAI(
            http_client=httpx.Client(transport=httpx.MockTransport(respond)), **kwargs
        )

    with (
        TemporaryDirectory(prefix=UPLOAD_PREFIX) as folder,
        patch("teacher.openrouter_teacher.OpenAI", side_effect=sdk),
        TestClient(create_app()) as client,
    ):
        file = Path(folder) / "billing.py"
        file.write_text(
            "def total(amount):\n    return amount * 0.9\n\nUNRELATED = 'hidden-record'\n"
        )
        node = {
            "file_path": str(file),
            "node_id": "total",
            "model": model,
            "start_line": 1,
            "end_line": 2,
            "callers": ["checkout"],
        }
        check = client.post("/api/ai-check", headers=headers, json={"model": model})
        assert check.status_code == 200 and check.json()["listed"]
        explain = client.post("/api/explain", headers=headers, json=node)
        assert explain.status_code == 200
        assert explain.json()["explanation"]["analogy"] == "A calculator"
        chat = client.post(
            "/api/chat/stream",
            headers=headers,
            json={**node, "question": "What should I run?"},
        )
        assert chat.status_code == 200
        assert "data: Check " in chat.text and "data: total." in chat.text
        assert "data: Test." in chat.text and chat.text.endswith("data: [DONE]\n\n")
    assert len(requests) == 3
    assert str(requests[0].url) == profile.endpoint + "/models"
    assert not requests[0].content
    for request in requests[1:]:
        assert request.headers["Authorization"] == (
            "Bearer ollama" if provider == "ollama" else "Bearer test-only"
        )
        assert str(request.url) == profile.endpoint + (
            "/responses" if native else "/chat/completions"
        )
        body = json.loads(request.content)
        assert body["model"] == model
        messages = body["input" if native else "messages"]
        assert "Turkish" in messages[0]["content"]
        prompt = messages[-1]["content"]
        assert "checkout" in prompt and "return amount * 0.9" in prompt
        assert UPLOAD_PREFIX not in prompt and "hidden-record" not in prompt
        if native:
            assert body["store"] is False


@pytest.mark.parametrize("path", ["explain", "chat", "chat/stream", "ghost-narrate"])
def test_expired_upload_never_triggers_inference(path):
    with TemporaryDirectory(prefix=UPLOAD_PREFIX) as folder:
        missing = Path(folder) / "billing.py"
    request = {
        "node_id": "total",
        "file_path": str(missing),
        "question": "How does it work?",
    }
    with (
        TestClient(create_app()) as client,
        patch("app.dependencies.get_teacher_for_request") as teacher,
    ):
        result = client.post(f"/api/{path}", json=request)
        assert result.status_code == 410 and "expired" in result.json()["detail"]
        teacher.assert_not_called()
        assert (
            "unavailable" in client.post("/api/snippet", json=request).json()["snippet"]
        )
