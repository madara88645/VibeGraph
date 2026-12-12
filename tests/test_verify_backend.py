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
        "[PASS] /api/lab",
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
    assert seen == ["/api/health", "/api/languages", "/api/ai-config", "/api/lab"]
    out = capsys.readouterr().out
    assert out.count("[FAIL]") == 4
    assert "sensitive details" not in out


@pytest.mark.parametrize("problem", ["old_revision", "missing_pair", "no_reports"])
def test_rejects_inconsistent_public_measurements(problem, capsys):
    with TestClient(create_app()) as client:
        catalog = client.get("/api/lab").json()
        if problem == "old_revision":
            catalog["recordings"][0]["revision"] = "previous-version"
        elif problem == "missing_pair":
            catalog["recordings"][0]["rows"].pop()
        else:
            catalog["recordings"] = []

        def handler(request):
            assert request.method == "GET" and "authorization" not in request.headers
            if request.url.path == "/api/lab":
                return httpx.Response(200, json=catalog)
            return httpx.Response(200, json=client.get(request.url.path).json())

        with httpx.Client(
            transport=httpx.MockTransport(handler), base_url="http://test"
        ) as verifier:
            assert not verify(verifier)
    output = capsys.readouterr().out
    assert output.count("[PASS]") == 3
    assert "[FAIL] /api/lab did not return the expected JSON" in output
