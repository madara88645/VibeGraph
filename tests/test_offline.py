"""A report is self-contained and treats repository metadata as data."""

import argparse
import base64
import hashlib
import json
import re

import pytest

import main
from tools import offline


def element(html, name):
    match = re.search(rf'id="{name}">(.*?)</script>', html, re.DOTALL)
    assert match
    return json.loads(match.group(1)) if match.group(1) else None


def test_offline_does_not_execute_labels():
    assets = {"logo": "data:,", "source": "</script><script>alert(1)</script>"}
    snapshot = {
        "format": "vibegraph/1",
        "name": "</ScRiPt> <article> & Çağrı",
        "nodes": [{"id": "<Counter/>"}],
    }
    script = 'console.log("application")'
    digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    html = offline.render_report(script, ".welcome{}", assets, snapshot)
    assert html.lower().count("</script>") == 3
    assert "<article>" not in html
    assert element(html, "vg-project") == snapshot
    assert element(html, "vg-assets") == assets
    assert f"script-src 'sha256-{digest}'" in html
    assert "connect-src 'none'" in html
    assert "default-src 'none'" in html
    assert element(offline.render_report("", "", assets), "vg-project") is None
    for js, css in [("</SCRIPT >", "a"), ("a", "</Style>")]:
        with pytest.raises(ValueError, match="closing tag"):
            offline.render_report(js, css, assets)


def test_cli_report_uses_only_portable_fields(tmp_path, monkeypatch):
    assets = tmp_path / "offline"
    assets.mkdir()
    monkeypatch.setattr(offline, "OFFLINE", assets)
    with pytest.raises(ValueError, match="rebuild the viewer"):
        offline.save_report(tmp_path / "missing.html")
    (assets / "viewer.js").write_text("/* app */")
    (assets / "viewer.css").write_text("/* style */")
    code = tmp_path / "customer.py"
    code.write_text(
        'def enqueue():\n    """Private queue doc"""'
        + '\n    return "user-only-value"\n'
    )
    out = tmp_path / "reports" / "test.html"
    main.handle_report(
        argparse.Namespace(target=str(code), out=str(out), rebuild=False)
    )
    html = out.read_text(encoding="utf-8")
    assert str(tmp_path) not in html
    assert "Private queue doc" not in html and "user-only-value" not in html
    graph = element(html, "vg-project")
    assert graph["format"] == "vibegraph/1"
    assert any(n["id"] == "enqueue" for n in graph["nodes"])
    assert all("file" not in n["data"] for n in graph["nodes"])
    demo = element(html, "vg-assets")
    assert demo["steps"]
    assert demo["logo"].startswith("data:image/svg+xml;base64,")
    assert all(path.startswith("app/demo_project/") for path in demo["sources"])
    assert "customer.py" not in str(demo)


def test_missing_npm_gives_actionable_message(monkeypatch):
    monkeypatch.setattr("tools.frontend.shutil.which", lambda *_: None)
    with pytest.raises(ValueError, match="Node.js and npm"):
        offline.build_viewer(offline=True)
