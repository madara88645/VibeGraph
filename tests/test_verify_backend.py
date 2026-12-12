"""Exercise the real backend verification contract and its failure paths."""

import httpx
import pytest
from fastapi.testclient import TestClient

from app import create_app
from verify_backend import verify


def test_live_app_contract(capsys):
    with TestClient(create_app()) as client:
        assert verify(client)
    assert capsys.readouterr().out.splitlines() == [
        "[PASS] /api/health",
        "[PASS] /api/languages",
        "[PASS] /api/ai-config",
    ]


@pytest.mark.parametrize(
    "failure", ["offline", "error", "invalid", "empty", "bad_status"]
)
def test_reports_bad_endpoint_without_echoing_response(failure, capsys):
    seen = []

    def handler(request):
        assert request.method == "GET"
        assert "authorization" not in request.headers
        seen.append(request.url.path)
        if failure == "offline":
            raise httpx.ConnectError("sensitive details")
        if failure == "error":
            return httpx.Response(503, text="sensitive details")
        if failure == "invalid":
            return httpx.Response(200, text="sensitive details")
        if failure == "empty":
            return httpx.Response(200, json=[])
        return httpx.Response(
            200, json={"status": "bad", "languages": [], "providers": []}
        )

    with httpx.Client(
        transport=httpx.MockTransport(handler), base_url="http://test"
    ) as client:
        assert not verify(client)
    assert seen == ["/api/health", "/api/languages", "/api/ai-config"]
    out = capsys.readouterr().out
    assert out.count("[FAIL]") == 3
    assert "sensitive details" not in out
