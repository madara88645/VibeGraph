"""Build a single, network-free VibeGraph viewer with optional project structure."""

import base64
import hashlib
import json
from pathlib import Path
import re

from app.lab.engine import public_catalog
from app.services.learning_path import build_learning_path
from tools.frontend import EXPLORER, ROOT, build_viewer

PUBLIC = EXPLORER / "public"
OFFLINE = EXPLORER / "dist-offline" / "assets"


def _json_script(data: dict) -> str:
    """Repository text is data, even when an identifier closes a script tag."""
    return (
        json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        .replace("&", r"\u0026")
        .replace("<", r"\u003c")
        .replace(">", r"\u003e")
    )


def _asset(suffix: str) -> str:
    matches = list(OFFLINE.glob(f"*.{suffix}"))
    if len(matches) != 1:
        raise ValueError("Run npm run build:offline in explorer to rebuild the viewer.")
    return matches[0].read_text(encoding="utf-8")


def _demo() -> dict:
    def read(name: str):
        return json.loads((PUBLIC / name).read_text(encoding="utf-8"))

    graph = read("demo_graph_data.json")
    symbols = [
        node for node in graph["nodes"] if node["data"]["type"] in {"function", "class"}
    ]
    calls = [edge for edge in graph["edges"] if edge["data"]["kind"] == "calls"]
    logo = base64.b64encode((PUBLIC / "vibegraph-mark.svg").read_bytes()).decode(
        "ascii"
    )
    # All bundled source is from the reviewed Daily Planner and Agent Lab
    # examples. Never read source files from project metadata or user input.
    examples = [
        "analytics.py",
        "api.py",
        "planner.py",
        "test_planner.py",
        "ui.ts",
        "web.js",
    ]
    sources = {
        f"app/demo_project/{name}": (ROOT / "app" / "demo_project" / name).read_text(
            encoding="utf-8"
        )
        for name in examples
    }
    return {
        "logo": "data:image/svg+xml;base64," + logo,
        "graph": graph,
        "lab": public_catalog(),
        "answers": read("demo_ai_content.json"),
        "previous": read("demo_baseline.vibegraph.json"),
        "steps": build_learning_path(symbols, calls),
        "sources": sources,
    }


def render_report(
    script: str, css: str, assets: dict, project: dict | None = None
) -> str:
    if re.search(r"</script", script, re.I) or re.search(r"</style", css, re.I):
        raise ValueError("Unexpected closing tag in the application bundle.")
    digest = base64.b64encode(hashlib.sha256(script.encode("utf-8")).digest()).decode(
        "ascii"
    )
    policy = (
        f"default-src 'none'; script-src 'sha256-{digest}'; style-src 'unsafe-inline'; "
        "img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"
    )
    return f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="{policy}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="icon" type="image/svg+xml" href="{assets["logo"]}">
<title>VibeGraph · Offline code explorer</title>
<style>{css}</style>
</head><body>
<noscript>Enable JavaScript to explore this local map.</noscript>
<div id="root"></div>
<script type="application/json" id="vg-assets">{_json_script(assets)}</script>
<script type="application/json" id="vg-project">{_json_script(project) if project else ""}</script>
<script type="module">{script}</script>
<!-- VibeGraph, GNU AGPL v3. Source: https://github.com/madara88645/VibeGraph -->
</body></html>
"""


def save_report(
    output: Path, project: dict | None = None, rebuild: bool = False
) -> None:
    if rebuild or not OFFLINE.is_dir():
        build_viewer(offline=True)
    content = render_report(_asset("js"), _asset("css"), _demo(), project)
    output.parent.mkdir(exist_ok=True, parents=True)
    output.write_text(content, encoding="utf-8", newline="\n")
