"""Run the same Agent Lab exercises on a local CPU or grade saved replies."""

import argparse
import hashlib
import json
import re
from pathlib import Path
import shutil
import subprocess
import sys
import unicodedata

from app.lab.engine import (
    EXERCISES,
    MAX_ROUNDS,
    MODES,
    REPORT_FORMAT,
    REVISION,
    TASKS,
    grade,
    messages,
    schedule,
)

ROOT = Path(__file__).resolve().parents[1]


def plan(cases: list[str], repeats: int, seed: int) -> dict:
    trials = [
        {**row, "messages": messages(row["caseId"], row["mode"])}
        for row in schedule(cases, repeats, seed)
    ]
    return {
        "format": "vibegraph-plan/1",
        "revision": REVISION,
        "cases": cases,
        "repeats": repeats,
        "seed": seed,
        "trials": trials,
    }


def _metric(value: object, *, optional: bool = False) -> int | None:
    if optional and value is None:
        return None
    if type(value) is not int or value < 0 or value > 1_000_000_000:
        raise ValueError("Measurements must be nonnegative integers")
    return value


def score(
    plan_data: dict, responses: list, *, model: str, provider: str = "external"
) -> dict:
    if (
        not isinstance(model, str)
        or not model.strip()
        or len(model) > 120
        or any(unicodedata.category(ch) in ("Cc", "Cf", "Zl", "Zp") for ch in model)
    ):
        raise ValueError("Choose a short model label")
    if not isinstance(responses, list) or len(responses) != len(plan_data["trials"]):
        raise ValueError("One reply is required for every planned trial")
    rows = []
    for trial, response in zip(plan_data["trials"], responses, strict=True):
        identity = {k: trial[k] for k in ("caseId", "mode", "round")}
        if (
            not isinstance(response, dict)
            or any(response.get(k) != v for k, v in identity.items())
            or type(response.get("round")) is not int
            or not isinstance(response.get("text"), str)
        ):
            raise ValueError(
                "Each reply needs the planned case, mode, round and text in order"
            )
        rows.append(
            {
                **identity,
                **grade(trial["caseId"], response["text"]),
                "elapsedMs": _metric(response.get("elapsedMs")),
                "inputTokens": _metric(response.get("inputTokens"), optional=True),
                "outputTokens": _metric(response.get("outputTokens"), optional=True),
            }
        )
    return {
        "format": REPORT_FORMAT,
        "revision": REVISION,
        "provider": provider,
        "model": model,
        "cases": plan_data["cases"],
        "repeats": plan_data["repeats"],
        "seed": plan_data["seed"],
        "rows": rows,
    }


def schemas(cases: list[str]) -> dict:
    """Only encode options already visible to the model. The rubric stays out."""
    return {
        case_id: {
            "type": "object",
            "properties": {
                "file": {"enum": TASKS[case_id]["files"]},
                "value": {"type": "integer"},
                "test": {"enum": TASKS[case_id]["tests"]},
            },
            "additionalProperties": False,
            "required": ["file", "value", "test"],
        }
        for case_id in cases
    }


def generate_local(
    spec: dict, path: Path, runtime: Path, label: str, *, constrained: bool = False
) -> dict:
    if not path.is_file() or not runtime.is_dir():
        raise ValueError(
            "Select a local GGUF file and a directory with node-llama-cpp installed"
        )
    node = shutil.which("node")
    if not node:
        raise ValueError("Node.js is required for the optional CPU runner")
    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    package = json.loads(
        (runtime / "node_modules/node-llama-cpp/package.json").read_bytes()
    )
    version = package.get("version", "unknown")
    if not isinstance(version, str) or not re.fullmatch(
        r"[0-9A-Za-z.+-]{1,40}", version
    ):
        raise ValueError("Unexpected node-llama-cpp version")
    settings = {
        "threads": 3,
        "contextSize": 2048,
        "maxTokens": 160,
        "temperature": 0.2,
        "topP": 0.95,
    }
    payload = {**spec, "settings": settings}
    if constrained:
        payload["schemas"] = schemas(spec["cases"])
    result = subprocess.run(
        [
            node,
            str(ROOT / "tools/local_lab.mjs"),
            str(path.resolve()),
            str(runtime.resolve()),
        ],
        input=json.dumps(payload).encode(),
        stdout=subprocess.PIPE,
        check=True,
    )
    report = score(spec, json.loads(result.stdout), model=label, provider="local")
    if constrained:
        report["decoding"] = "schema"
    report["runner"] = {**settings, "nodeLlamaCpp": version}
    report["ggufSha256"] = digest
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument(
        "--plan", action="store_true", help="Write prompts without running a model"
    )
    source.add_argument(
        "--gguf", type=Path, help="Run a trusted local GGUF model with node-llama-cpp"
    )
    source.add_argument(
        "--answers", type=Path, help="Grade the ordered replies to a matching plan"
    )
    parser.add_argument(
        "--runtime", type=Path, help="npm prefix of the optional node-llama-cpp runtime"
    )
    parser.add_argument(
        "--constrain-json",
        action="store_true",
        help="Add file/test enums and an integer field to a plan, enforce them for GGUF, or label a matching external run",
    )
    parser.add_argument("--model", help="Model and runner label to show in the report")
    parser.add_argument(
        "--cases", nargs="+", choices=tuple(EXERCISES), default=list(EXERCISES)
    )
    parser.add_argument(
        "--repeats", type=int, choices=range(1, MAX_ROUNDS + 1), default=3
    )
    parser.add_argument("--seed", type=int, default=41)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    try:
        spec = plan(args.cases, args.repeats, args.seed)
        if any(
            path and path.resolve() == args.out.resolve()
            for path in (args.answers, args.gguf)
        ):
            parser.error("Keep the input and output files separate")
        if args.plan:
            doc = spec
            if args.constrain_json:
                doc = {**spec, "schemas": schemas(spec["cases"]), "decoding": "schema"}
        elif args.gguf:
            if not args.runtime or not args.model:
                parser.error("--gguf needs --runtime and --model")
            doc = generate_local(
                spec,
                args.gguf,
                args.runtime,
                args.model,
                constrained=args.constrain_json,
            )
        else:
            if not args.model:
                parser.error("--answers needs --model")
            if args.answers.stat().st_size > 2 * 1024 * 1024:
                parser.error("Reply files are limited to 2 MiB")
            data = json.loads(args.answers.read_bytes())
            if (
                not isinstance(data, dict)
                or type(data.get("repeats")) is not int
                or type(data.get("seed")) is not int
                or any(
                    data.get(k) != spec[k]
                    for k in ("revision", "cases", "repeats", "seed")
                )
            ):
                parser.error(
                    "Use answers for the current revision, cases, repeats and seed"
                )
            if data.get("decoding", "prompt") != (
                "schema" if args.constrain_json else "prompt"
            ):
                parser.error(
                    "Match --constrain-json to the decoding policy used to generate these replies"
                )
            doc = score(spec, data.get("rows"), model=args.model)
            if args.constrain_json:
                doc["decoding"] = "schema"
        args.out.parent.mkdir(exist_ok=True, parents=True)
        args.out.write_text(
            json.dumps(doc, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
            newline="\n",
        )
    except (OSError, ValueError, RecursionError, subprocess.CalledProcessError) as exc:
        parser.error(str(exc))
    if not args.plan:
        for mode in MODES:
            rows = [r for r in doc["rows"] if r["mode"] == mode]
            passed = sum(r["checks"] == 4 for r in rows)
            selected = sum(r["testOk"] for r in rows)
            invalid = sum(r["edit"] is None for r in rows)
            print(
                f"{mode:8} {passed}/{len(rows)} repairs, {selected} relevant tests, {invalid} invalid replies",
                file=sys.stderr,
            )


if __name__ == "__main__":
    main()
