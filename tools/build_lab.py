"""Regenerate the small, reviewed, network-independent benchmark catalog."""

import argparse
import json
from pathlib import Path
import subprocess
import shutil
from tempfile import TemporaryDirectory

from analyst.analyzer import CodeAnalyzer
from analyst.exporter import portable_snapshot
from app.lab.tasks import EXERCISES
from tools.frontend import ROOT

CATALOG = ROOT / "app" / "lab" / "briefs.json"


def build() -> str:
    node = shutil.which("node")
    if not node:
        raise SystemExit("Node.js is required to build the example briefs.")
    skill = (
        (ROOT / "skills/vibegraph-trace/SKILL.md").read_text(encoding="utf-8").strip()
    )
    briefs = {}
    for name, exercise in EXERCISES.items():
        with TemporaryDirectory() as directory:
            for relative, source in exercise.files.items():
                dest = Path(directory, relative)
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_text(source, encoding="utf-8", newline="\n")
            result = CodeAnalyzer().analyze_file(directory)
            if result.get("error") or result.get("errors"):
                raise ValueError(f"Cannot analyze {name}")
            snapshot = portable_snapshot(result["graph"], name)
        options = {
            "command": "context",
            "language": "en",
            "task": "debug",
            "symbol": exercise.entry,
            "budget": 500,
        }
        output = subprocess.run(
            [node, str(ROOT / "tools/agent.mjs")],
            capture_output=True,
            check=True,
            input=json.dumps({"project": snapshot, "options": options}).encode(),
            timeout=30,
            cwd=ROOT,
        )
        briefs[name] = output.stdout.decode().strip()
    return (
        json.dumps({"skill": skill, "briefs": briefs}, ensure_ascii=False, indent=2)
        + "\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    content = build()
    if args.check:
        if CATALOG.read_text(encoding="utf-8") != content:
            raise SystemExit("Refresh the catalog with python -m tools.build_lab")
    else:
        CATALOG.write_text(content, encoding="utf-8", newline="\n")
