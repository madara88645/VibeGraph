"""Check the structure and counts of a VibeGraph review or a legacy test list."""

import argparse
import json
from pathlib import Path


def check_review(data: object) -> None:
    # Retain the original testing_report.json array contract.
    if isinstance(data, list):
        return
    if not isinstance(data, dict) or data.get("format") != "vibegraph-review/1":
        raise ValueError("Expected a JSON test list or a vibegraph-review/1 document.")
    depth = data.get("depth")
    if (
        type(depth) is not int
        or not 1 <= depth <= 10
        or data.get("analysis") != "static"
    ):
        raise ValueError("Invalid analysis type or review depth.")
    counts = data.get("counts")
    if not isinstance(counts, dict):
        raise ValueError("Missing review counts.")
    for key in ("changes", "callers", "testCandidates"):
        rows = data.get(key)
        if (
            not isinstance(rows, list)
            or type(counts.get(key)) is not int
            or len(rows) != counts[key]
        ):
            raise ValueError(f"Missing or inconsistent {key} count.")
        for row in rows:
            if not isinstance(row, dict) or not all(
                isinstance(row.get(field), str) and row[field]
                for field in ("symbol", "path", "type")
            ):
                raise ValueError(f"Missing symbol location in {key}.")
            if key == "changes" and row.get("kind") not in (
                "added",
                "removed",
                "changed",
            ):
                raise ValueError("Invalid change kind.")
            if key == "callers":
                distance, evidence = row.get("distance"), row.get("evidence")
                if type(distance) is not int or not 1 <= distance <= depth:
                    raise ValueError("Caller distance is outside the requested depth.")
                if not isinstance(evidence, dict) or evidence.get("version") not in (
                    "current",
                    "baseline",
                ):
                    raise ValueError("Missing caller evidence.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "file", type=Path, nargs="?", default=Path("testing_report.json")
    )
    path = parser.parse_args().file
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        check_review(data)
    except (OSError, ValueError) as exc:
        print(f"[FAIL] {exc}")
        return 1
    print(f"[PASS] {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
