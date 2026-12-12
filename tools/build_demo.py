"""Rebuild the public demo graph and an intentionally earlier version for Compare.

Run from the checkout root with python -m tools.build_demo.
"""

from collections import defaultdict
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory

from analyst.analyzer import CodeAnalyzer
from analyst.exporter import GraphExporter, portable_snapshot

DEMO = Path("app/demo_project")
PUBLIC = Path("explorer/public")


def build() -> None:
    result = CodeAnalyzer().analyze_file(str(DEMO))
    if result.get("errors"):
        raise ValueError(result["errors"])
    graph = result["graph"]
    GraphExporter().export_to_react_flow(graph, str(PUBLIC / "demo_graph_data.json"))
    with TemporaryDirectory(prefix="vibegraph-example-") as tmp:
        root = Path(tmp) / "daily"
        shutil.copytree(DEMO, root, ignore=shutil.ignore_patterns("__pycache__"))
        planner = root / "planner.py"
        text = planner.read_text(encoding="utf-8")
        revised = text.replace('35 if risk == "needs_focus_time" else 25', "25")
        if revised == text:
            raise ValueError("Update the sample for the current demo")
        planner.write_text(revised, encoding="utf-8")
        previous = CodeAnalyzer().analyze_file(str(root))
        baseline = portable_snapshot(previous["graph"], "Daily Planner · v1")
        (PUBLIC / "demo_baseline.vibegraph.json").write_text(
            json.dumps(baseline, ensure_ascii=False) + "\n", encoding="utf-8"
        )

    # Refresh references from the actual call graph, without mixing containment
    # and import edges into the explanations.
    callers = defaultdict(list)
    callees = defaultdict(list)
    for source, target, data in graph.edges(data=True):
        if data["edge_type"] == "calls":
            callers[target].append(source)
            callees[source].append(target)
    file = PUBLIC / "demo_ai_content.json"
    content = json.loads(file.read_text(encoding="utf-8"))
    entries = content["explanations"]
    for symbol, attrs in graph.nodes(data=True):
        entry = entries[symbol]
        if attrs.get("type") in {"class", "function"}:
            source = Path(attrs["file"]).read_text(encoding="utf-8").splitlines()
            entry["snippet"] = "\n".join(
                source[attrs["lineno"] - 1 : attrs["end_lineno"]]
            )
        incoming = ", ".join(sorted(callers[symbol])) or "None found"
        outgoing = ", ".join(sorted(callees[symbol])) or "None found"
        refs = f"\n\n### References\n- Callers · {incoming}\n- Calls · {outgoing}"
        for detail in entry["levels"].values():
            original = detail["technical"].split("\n### References")[0].rstrip()
            detail["technical"] = original + refs
        for qa in content["chat"]:
            if qa["nodeId"] == symbol:
                qa["answer"] = qa["answer"].split("\n### References")[0].rstrip() + refs
    content["explanations"] = {key: entries[key] for key in graph}
    file.write_text(
        json.dumps(content, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    build()
