"""Compare the grader with the shipped fixtures and verify the wire contract."""

import base64
import json
import shutil
import subprocess
import sys
from io import BytesIO
from zipfile import ZipFile
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient
import httpx
from openai import OpenAI, NotFoundError
import pytest

from app import create_app
from app.ai_models import PROVIDERS
from app.dependencies import provider_catalog
from app.lab.engine import (
    EXERCISES,
    MODES,
    PUBLISHED,
    REVISION,
    TASKS,
    grade,
    messages,
    schedule,
    public_catalog,
)
from tools.agent_lab import generate_local, main as run_command, plan, score, schemas
from tools.build_lab import build, CATALOG

VALID = {"file": "store/pricing.py", "value": 100, "test": "tests/test_checkout.py"}


@pytest.mark.parametrize("case_id", EXERCISES)
def test_only_instructions_differ(case_id):
    task = TASKS[case_id]
    base, brief, skill = [messages(case_id, mode) for mode in MODES]
    assert base[0] == brief[0] == skill[0]
    for prompt in [base, brief, skill]:
        assert prompt[1]["content"].startswith(task["request"])
        assert prompt[1]["content"].endswith(public_catalog()["instructions"])
    assert task["brief"] not in base[1]["content"]
    assert task["brief"] in brief[1]["content"] and task["brief"] in skill[1]["content"]
    assert public_catalog()["skill"] in skill[1]["content"]
    assert public_catalog()["skill"] not in brief[1]["content"]
    assert EXERCISES[case_id].entry in task["brief"]


@pytest.mark.skipif(
    not shutil.which("node"), reason="Rebuilding briefs requires Node.js"
)
def test_no_drift_from_the_real_context_command_and_skill():
    assert CATALOG.read_text(encoding="utf-8") == build()


@pytest.mark.parametrize("seed", [0, 1, 2, 5, 41, 65535])
def test_balanced_reproducible_schedule(seed):
    cases = list(TASKS)
    rows = schedule(cases, 3, seed)
    assert rows == schedule(cases, 3, seed) and len(rows) == 27
    for case in cases:
        runs = [r for r in rows if r["caseId"] == case]
        for offset in range(3):
            assert {r["mode"] for r in runs[offset::3]} == set(MODES)
        for turn in range(1, 4):
            assert {r["mode"] for r in runs if r["round"] == turn} == set(MODES)


@pytest.mark.parametrize(
    "args",
    [
        ([], 1, 1),
        (["bad"], 1, 0),
        (["checkout"] * 2, 1, 0),
        (["export"], 6, 0),
        (["export"], 1, 65536),
    ],
)
def test_invalid_plan(args):
    with pytest.raises(ValueError):
        schedule(*args)


def test_probes_match_actual_maintainer_owned_examples(tmp_path):
    # This subprocess executes only trusted fixture code from this test suite,
    # with preselected constants. User and model text never enter it.
    scripts = {
        "checkout": """from store.api import checkout,invoice
def run():
    return checkout(99), checkout(100), checkout(101), invoice(299)
""",
        "export": """from exports.router import export_csv,preview
def run():
    return export_csv(range(19)), export_csv(range(20)), export_csv(range(21)), preview(range(30))
""",
        "reminder": """from notify.routes import reminder_due,invoice_due
def run():
    return reminder_due(0),reminder_due(2),reminder_due(1000),invoice_due(2)
""",
    }
    # Check every permitted setting in all six source paths against the real
    # fixture functions. Nothing from a model is evaluated or imported.
    for case_id, example in EXERCISES.items():
        root = tmp_path / case_id
        for relative, src in example.files.items():
            file = root / relative
            file.parent.mkdir(exist_ok=True, parents=True)
            file.write_text(src, encoding="utf-8")
        for file_name in TASKS[case_id]["files"]:
            trial = (
                scripts[case_id]
                + """
import importlib,json
module=importlib.import_module(%r)
answers=[]
for value in range(1,1001):
    module.LIMIT=value
    answers.append(run())
print(json.dumps(answers))
"""
                % file_name[:-3].replace("/", ".")
            )
            (root / "probe.py").write_text(trial)
            raw = subprocess.check_output(
                [sys.executable, "-B", "probe.py"], cwd=root, timeout=15
            )
            assert json.loads(raw) == [
                list(example.probe(file_name, v)) for v in range(1, 1001)
            ]


def test_repair_and_test_are_independent_metrics():
    valid = grade("checkout", json.dumps(VALID))
    wrong = grade("checkout", json.dumps({**VALID, "test": "tests/test_invoice.py"}))
    assert valid["checks"] == wrong["checks"] == 4
    assert valid["testOk"] and not wrong["testOk"]
    other = grade("checkout", json.dumps({**VALID, "file": "store/trade.py"}))
    assert not other["fileOk"] and other["checks"] < 4 and other["testOk"]
    assert grade("checkout", "```json\n" + json.dumps(VALID) + "\n```") == valid


@pytest.mark.parametrize(
    "answer",
    [
        "",
        "[]",
        "{",
        "[] extra",
        '{"file":"a","file":"b"}',
        json.dumps({**VALID, "file": "../private.py"}),
        json.dumps({**VALID, "test": []}),
        json.dumps({**VALID, "value": True}),
        json.dumps({**VALID, "value": 1.1}),
        json.dumps({**VALID, "value": 1001}),
        json.dumps({**VALID, "explanation": "unneeded"}),
        "x" * 8193,
        "[" * 2000,
    ],
)
def test_invalid_completion_counts_as_a_failure_and_is_not_reflected(answer):
    assert grade("checkout", answer) == {
        "edit": None,
        "checks": 0,
        "fileOk": False,
        "testOk": False,
    }


def test_external_results_require_every_trial_in_order():
    p = plan(["checkout"], 1, 3)
    answers = [
        {**row, "text": json.dumps(VALID), "elapsedMs": 150}
        for row in schedule(["checkout"], 1, 3)
    ]
    report = score(p, answers, model="A")
    assert all(
        row["inputTokens"] is None and "text" not in row and row["checks"] == 4
        for row in report["rows"]
    )
    for rows in [answers[1:], answers[::-1], [{**a, "elapsedMs": -1} for a in answers]]:
        with pytest.raises(ValueError):
            score(p, rows, model="A")


@pytest.fixture
def api():
    with TestClient(create_app()) as client:
        yield client


def test_get_only_needs_the_bundled_data(api):
    with patch("app.dependencies.get_teacher_for_request") as teacher:
        data = api.get("/api/lab").json()
    teacher.assert_not_called()
    assert data["revision"] == REVISION
    assert "openrouter" not in data["system"].lower()
    assert set(data["outputLimits"]) == set(PROVIDERS)
    assert data["outputLimits"]["openai"] == 1024
    assert data["outputLimits"]["ollama"] == 160
    for report in data["recordings"]:
        assert report["revision"] == REVISION
        assert len(report["rows"]) == 3 * len(report["cases"]) * report["repeats"]
        assert len(report["ggufSha256"]) == 64
        for row in report["rows"]:
            expected = grade(row["caseId"], json.dumps(row["edit"]))
            assert all(row[key] == val for key, val in expected.items())
            assert "text" not in row and "messages" not in row


def test_trial_never_uses_a_server_key_or_caller_supplied_prompt(api, monkeypatch):
    monkeypatch.setenv("ALLOW_SERVER_FALLBACK_KEY", "true")
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-only")
    payload = {
        "revision": REVISION,
        "caseId": "checkout",
        "mode": "prompt",
        "model": "anything",
    }
    with patch("app.dependencies.get_teacher_for_request") as teacher:
        for extra, status in [
            ({}, 401),
            ({"prompt": "hello"}, 422),
            ({"mode": "bad"}, 422),
            ({"caseId": "missing"}, 400),
            ({"revision": "old"}, 409),
        ]:
            response = api.post("/api/lab/trial", json={**payload, **extra})
            assert response.status_code == status
        teacher.assert_not_called()


@pytest.mark.parametrize("provider", PROVIDERS)
def test_trial_makes_one_request_with_fixed_messages_and_tracks_actual_usage(
    api, provider, monkeypatch
):
    monkeypatch.setenv("VIBEGRAPH_OLLAMA_MODELS", "local:demo")
    model = next(p["defaultModel"] for p in provider_catalog() if p["id"] == provider)
    headers = {"X-VibeGraph-Provider": provider, "Accept-Language": "tr"}
    if provider != "ollama":
        headers["Authorization"] = "Bearer test-only"
    sent = []
    catalog = api.get("/api/lab").json()
    preview_limit = catalog["outputLimits"][provider]

    def response(req):
        sent.append(req)
        body = json.loads(req.content)
        assert body.get("max_output_tokens", body.get("max_tokens")) == preview_limit
        text = json.dumps(VALID)
        if PROVIDERS[provider].protocol == "responses":
            assert body["input"] == messages("checkout", "skill")
            assert body["store"] is False
            return httpx.Response(
                200,
                json={
                    "object": "response",
                    "id": "r",
                    "status": "completed",
                    "usage": {
                        "input_tokens": 121,
                        "output_tokens": 23,
                        "total_tokens": 144,
                    },
                    "output": [
                        {
                            "type": "message",
                            "role": "assistant",
                            "content": [
                                {"type": "output_text", "text": text, "annotations": []}
                            ],
                        }
                    ],
                },
            )
        assert body["messages"] == messages("checkout", "skill")
        return httpx.Response(
            200,
            json={
                "object": "chat.completion",
                "choices": [
                    {
                        "index": 0,
                        "finish_reason": "stop",
                        "message": {"role": "assistant", "content": text},
                    }
                ],
                "usage": {
                    "prompt_tokens": 121,
                    "completion_tokens": 23,
                    "total_tokens": 144,
                },
            },
        )

    def sdk(**kwargs):
        return OpenAI(
            http_client=httpx.Client(transport=httpx.MockTransport(response)), **kwargs
        )

    with patch("teacher.openrouter_teacher.OpenAI", side_effect=sdk):
        result = api.post(
            "/api/lab/trial",
            json={
                "revision": REVISION,
                "caseId": "checkout",
                "mode": "skill",
                "model": model,
            },
            headers=headers,
        )
    assert result.status_code == 200 and len(sent) == 1
    data = result.json()
    assert data["provider"] == provider and data["model"] == model
    expected_mode = (
        "prompt" if provider in {"anthropic", "together", "xai"} else "object"
    )
    assert data["decoding"] == expected_mode == catalog["responseModes"][provider]
    assert data["inputTokens"] == 121 and data["outputTokens"] == 23
    assert data["checks"] == 4 and data["fileOk"] and data["testOk"]
    assert "test-only" not in result.text


def test_transport_failures_are_not_bad_scores(api):
    payload = {
        "revision": REVISION,
        "caseId": "checkout",
        "mode": "skill",
        "model": "test",
    }
    fake = SimpleNamespace(provider_id="openrouter", client=None, model_name="test")
    with (
        patch("app.dependencies.get_teacher_for_request", return_value=fake),
        patch(
            "app.routers.lab.request_model", side_effect=RuntimeError("PRIVATE BODY")
        ) as request,
    ):
        response = api.post(
            "/api/lab/trial",
            json=payload,
            headers={"Authorization": "Bearer test-only"},
        )
    request.assert_called_once()
    assert (
        response.status_code == 502
        and "PRIVATE BODY" not in response.text
        and "checks" not in response.json()
    )


def test_each_published_score_range_matches_the_local_oracle():
    rules = public_catalog()["rubric"]
    for name, case in EXERCISES.items():
        assert rules[name]["target"] == case.target
        assert rules[name]["test"] == case.test
        for path in TASKS[name]["files"]:
            low = 0
            for high, checks in rules[name]["ranges"][path]:
                assert low < high <= 1000 and 0 <= checks <= 4
                for value in range(low + 1, high + 1):
                    actual = case.probe(path, value)
                    assert checks == sum(
                        x == y for x, y in zip(actual, case.expected, strict=True)
                    )
                low = high
            assert low == 1000


def test_cli_plan_to_external_report_with_no_model_network_or_raw_responses(tmp_path):
    command = [
        sys.executable,
        "-m",
        "tools.agent_lab",
        "--cases",
        "checkout",
        "--repeats",
        "1",
        "--seed",
        "17",
    ]
    plan_file, answers, result = (
        tmp_path / name for name in ("plan.json", "answers.json", "report.json")
    )
    subprocess.run(
        [*command, "--plan", "--out", str(plan_file)], check=True, timeout=30
    )
    spec = json.loads(plan_file.read_bytes())
    assert spec == plan(["checkout"], 1, 17)
    meta = {k: spec[k] for k in ("revision", "repeats", "seed", "cases")}
    rows = [
        {**row, "text": json.dumps(VALID) if i else "REDACT THIS", "elapsedMs": i + 2}
        for i, row in enumerate(schedule(["checkout"], 1, 17))
    ]

    def run(data, out=result):
        answers.write_text(json.dumps(data), encoding="utf-8")
        return subprocess.run(
            [
                *command,
                "--model",
                "Example runner",
                "--answers",
                str(answers),
                "--out",
                str(out),
            ],
            capture_output=True,
            timeout=30,
        )

    data = {**meta, "rows": rows}
    assert run(data).returncode == 0
    raw = result.read_text(encoding="utf-8")
    doc = json.loads(raw)
    assert all(doc[key] == value for key, value in meta.items())
    assert doc["provider"] == "external" and doc["model"] == "Example runner"
    assert [r["checks"] for r in doc["rows"]] == [0, 4, 4]
    assert all(term not in raw for term in ["REDACT", "messages", "text", "system"])
    assert run({**data, "revision": "old"}).returncode == 2
    assert run({**data, "rows": rows[1:]}).returncode == 2
    assert run(data, answers).returncode == 2
    assert result.read_text(encoding="utf-8") == raw
    assert json.loads(answers.read_bytes()) == data


@pytest.mark.parametrize("bad_label", ["  ", "a\nb", "a\u202eb", "a" * 121])
def test_cli_rejects_nonportable_model_labels(bad_label):
    with pytest.raises(ValueError, match="model label"):
        score(plan(["export"], 1, 1), [], model=bad_label)


def test_cli_schema_must_match_the_saved_plan(tmp_path, monkeypatch, capsys):
    plan_path = tmp_path / "nested/plan.json"
    answers = tmp_path / "private.json"
    result = tmp_path / "measurements.json"
    argv = ["lab", "--cases", "checkout", "--repeats", "1", "--seed", "0"]
    monkeypatch.setattr(
        sys, "argv", [*argv, "--plan", "--constrain-json", "--out", str(plan_path)]
    )
    run_command()
    spec = json.loads(plan_path.read_bytes())
    assert spec["schemas"] == schemas(["checkout"])
    assert spec["decoding"] == "schema"
    data = {k: spec[k] for k in ["cases", "revision", "seed", "repeats", "decoding"]}
    data["rows"] = [
        {**row, "text": json.dumps(VALID), "elapsedMs": 67}
        for row in schedule(["checkout"], 1, 0)
    ]
    answers.write_text(json.dumps(data))
    external = [
        *argv,
        "--answers",
        str(answers),
        "--model",
        "Tool",
        "--out",
        str(result),
    ]
    monkeypatch.setattr(sys, "argv", external)
    with pytest.raises(SystemExit) as rejected:
        run_command()
    assert rejected.value.code == 2 and not result.exists()
    assert "decoding policy" in capsys.readouterr().err
    monkeypatch.setattr(sys, "argv", [*external, "--constrain-json"])
    run_command()
    report = json.loads(result.read_bytes())
    assert report["decoding"] == "schema"
    assert [r["checks"] for r in report["rows"]] == [4, 4, 4]
    assert all(
        r["inputTokens"] is None and r["outputTokens"] is None for r in report["rows"]
    )
    output = capsys.readouterr()
    assert output.out == "" and output.err.count("1/1 repairs") == 3


@pytest.mark.parametrize(
    ("source", "message"),
    [
        (["--gguf", "missing.gguf"], "needs --runtime and --model"),
        (["--answers", "missing.json"], "needs --model"),
        (["--plan", "--seed", "-1"], "Invalid repeat count or seed"),
        (["--plan", "--cases", "checkout", "checkout"], "distinct exercises"),
    ],
)
def test_cli_rejects_invalid_requests_before_writing(
    tmp_path, monkeypatch, capsys, source, message
):
    path = tmp_path / "out.json"
    monkeypatch.setattr(sys, "argv", ["lab", *source, "--out", str(path)])
    with pytest.raises(SystemExit) as err:
        run_command()
    assert err.value.code == 2 and message in capsys.readouterr().err
    assert not path.exists()


def test_cli_rejects_oversized_answers_and_input_overwrite(
    tmp_path, monkeypatch, capsys
):
    source = tmp_path / "input.json"
    source.write_bytes(b"x" * (2 * 1024 * 1024 + 1))
    for dest, message in [(source, "separate"), (tmp_path / "out.json", "2 MiB")]:
        monkeypatch.setattr(
            sys,
            "argv",
            ["lab", "--answers", str(source), "--model", "Runner", "--out", str(dest)],
        )
        with pytest.raises(SystemExit) as err:
            run_command()
        assert err.value.code == 2 and message in capsys.readouterr().err
    assert source.stat().st_size == 2 * 1024 * 1024 + 1


def test_records_are_present_and_same_version():
    records = public_catalog()["recordings"]
    # The two published sets must cover the same four models and inputs.
    # If a prompt, score or file changes, fail CI rather than silently dropping a pair.
    assert len(records) == 2 * len(PUBLISHED) == 8
    pairs = {}
    for record in records:
        assert record["provider"] == "local"
        assert record["runner"] == {
            "threads": 3,
            "contextSize": 2048,
            "maxTokens": 160,
            "temperature": 0.2,
            "topP": 0.95,
            "nodeLlamaCpp": "3.22.4",
        }
        pairs.setdefault(record["ggufSha256"], {})[record.get("decoding", "prompt")] = (
            record
        )
        assert record["cases"] == list(TASKS)
        assert record["repeats"] == 3 and record["seed"] == 41
        assert all(
            type(row["inputTokens"]) is int
            and type(row["outputTokens"]) is int
            and 0 < row["inputTokens"] <= record["runner"]["contextSize"]
            and 0 <= row["outputTokens"] <= record["runner"]["maxTokens"]
            and row["elapsedMs"] > 0
            for row in record["rows"]
        )
        assert [
            {k: row[k] for k in ("caseId", "round", "mode")} for row in record["rows"]
        ] == schedule(list(TASKS), 3, 41)
    assert len(pairs) == len(PUBLISHED)
    for pair in pairs.values():
        assert set(pair) == {"prompt", "schema"}
        assert pair["prompt"]["model"] == pair["schema"]["model"]
        assert [r["inputTokens"] for r in pair["prompt"]["rows"]] == [
            r["inputTokens"] for r in pair["schema"]["rows"]
        ]


def test_external_checkout_kit_has_a_reproducible_failure_and_fix(tmp_path):
    data = public_catalog()["starter"]
    assert data["revision"].startswith("checkout-")
    with ZipFile(BytesIO(base64.b64decode(data["zip"], validate=True))) as kit:
        for name in kit.namelist():
            assert name.startswith("checkout-lab/") and ".." not in name
        kit.extractall(tmp_path)
    root = tmp_path / "checkout-lab"
    for name, body in EXERCISES["checkout"].files.items():
        assert (root / name).read_text(encoding="utf-8") == body

    def check(status, count):
        result = subprocess.run(
            [sys.executable, "-B", "check.py"],
            cwd=root,
            capture_output=True,
            timeout=10,
        )
        assert result.returncode == status
        xml = (root / "results.xml").read_text(encoding="utf-8")
        assert xml.count("<testcase") == 4 and xml.count("<failure") == count
        assert len(set(data["testNames"])) == 4
        for name in data["testNames"]:
            assert f'<testcase name="{name}"' in xml
        assert 'tests="4"' in xml and f'failures="{count}"' in xml

    check(1, 2)
    pricing = root / "store/pricing.py"
    pricing.write_text(pricing.read_text().replace("150", "100"), encoding="utf-8")
    check(0, 0)
    trade = root / "store/trade.py"
    trade.write_text(trade.read_text().replace("300", "100"), encoding="utf-8")
    check(1, 1)


def test_decoding_schema_only_contains_the_published_options():
    shapes = schemas(list(TASKS))
    for case, task in TASKS.items():
        shape = shapes[case]
        assert set(shape["required"]) == {"file", "test", "value"}
        assert not shape["additionalProperties"]
        assert shape["properties"] == {
            "file": {"enum": task["files"]},
            "test": {"enum": task["tests"]},
            "value": {"type": "integer"},
        }


@pytest.mark.skipif(not shutil.which("node"), reason="CPU benchmark needs Node.js")
def test_runtime_contract_large_plans_and_isolated_sessions(tmp_path):
    # This tiny adapter asserts the optional runner lifecycle. It loads no model,
    # makes no requests, and verifies a plan larger than a single pipe buffer.
    runtime = tmp_path / "node_modules/node-llama-cpp"
    runtime.mkdir(parents=True)
    (runtime / "package.json").write_text(
        '{"name":"node-llama-cpp","type":"module","main":"index.js"}'
    )
    (runtime / "index.js").write_text(
        """
import assert from 'node:assert/strict';
const noop=()=>{};
let open=0;
class Session {
  constructor({contextSequence,systemPrompt}){
    assert(systemPrompt);
    this.seq=contextSequence;
    this.used=false;
  }
  async prompt(text,{grammar,temperature,maxTokens}){
    assert(text);
    assert.equal(this.used,false);
    this.used=true;
    assert.equal(maxTokens,160);
    assert.equal(temperature,0.2);
    if(!grammar) return 'warmup';
    assert.equal(grammar.properties.value.type,'integer');
    return JSON.stringify({
      file:grammar.properties.file.enum[0],
      value:19,
      test:grammar.properties.test.enum[0]
    });
  }
  dispose(){assert.equal(this.used,true)}
}
const model={
  async createContext({threads,contextSize}){
    assert.equal(threads,3);
    assert.equal(contextSize,2048);
    assert.equal(open++,0);
    return {getSequence:()=>({tokenMeter:{getState:()=>({usedInputTokens:56,usedOutputTokens:12})}}),dispose(){open--}};
  },
  dispose(){assert.equal(open,0)}
};
export const getLlama=async options=>{
  assert.equal(options.gpu,false);
  assert.equal(options.build,'never');
  return {loadModel:async ()=>model, createGrammarForJsonSchema:async shape=>shape,dispose:noop};
};
export const LlamaChatSession=Session;
""",
        encoding="utf-8",
    )
    local = tmp_path / "placeholder.gguf"
    local.write_bytes(b"fixture")
    full = plan(list(TASKS), 5, 65535)
    assert len(json.dumps(full)) > 65536
    report = generate_local(
        full, local, tmp_path, "Local runtime contract", constrained=True
    )
    assert report["runner"]["threads"] == 3 and report["runner"]["contextSize"] == 2048
    assert report["decoding"] == "schema"
    assert len(report["rows"]) == 45 and len(report["ggufSha256"]) == 64
    assert all(
        row["edit"] and row["inputTokens"] == 56 and row["outputTokens"] == 12
        for row in report["rows"]
    )
    # Check JSON keys, not substrings of legitimate settings such as contextSize.
    encoded = json.dumps(report)
    assert '"text":' not in encoded
    assert '"messages":' not in encoded
    assert all(
        set(row)
        == {
            "caseId",
            "round",
            "mode",
            "edit",
            "checks",
            "fileOk",
            "testOk",
            "inputTokens",
            "outputTokens",
            "elapsedMs",
        }
        for row in report["rows"]
    )


def test_unavailable_model_has_a_safe_actionable_error(api):
    fake = SimpleNamespace(provider_id="ollama", model_name="test", client=None)
    response = httpx.Response(
        404,
        request=httpx.Request("POST", "http://localhost/"),
        json={"error": "sensitive provider text"},
    )
    missing = NotFoundError("sensitive provider text", response=response, body=None)
    payload = {
        "revision": REVISION,
        "caseId": "checkout",
        "mode": "prompt",
        "model": "test",
    }
    with (
        patch("app.dependencies.get_teacher_for_request", return_value=fake),
        patch("app.routers.lab.request_model", side_effect=missing) as call,
    ):
        result = api.post(
            "/api/lab/trial", json=payload, headers={"X-VibeGraph-Provider": "ollama"}
        )
    assert result.status_code == 404 and "AI Settings" in result.text
    assert "sensitive" not in result.text
    call.assert_called_once()
