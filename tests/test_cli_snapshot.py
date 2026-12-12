"""Keep private project bodies, locations and user choices out of the web build."""

import argparse
import json
from unittest.mock import patch

from fastapi.testclient import TestClient

import main
from app import create_app


def test_snapshot_cli_is_stable_and_local(tmp_path):
    project = tmp_path / "workspace"
    project.mkdir()
    (project / "orders.py").write_text(
        'def main():\n    """private docs"""\n    return total()\n\ndef total():\n    return "secret value"\n'
    )
    out = tmp_path / "out" / "export.vibegraph.json"
    args = argparse.Namespace(target=str(project), out=str(out))
    main.handle_snapshot(args)
    first = out.read_bytes()
    main.handle_snapshot(args)
    assert first == out.read_bytes()
    assert b"private docs" not in first
    assert b"secret value" not in first
    assert str(tmp_path).encode() not in first
    payload = json.loads(first)
    assert payload["format"] == "vibegraph/1"
    assert any(
        e["source"] == "main" and e["target"] == "total" for e in payload["edges"]
    )
    assert all("file" not in n["data"] for n in payload["nodes"])


def test_start_serves_graph_only_for_that_process(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr("tools.frontend.EXPLORER", tmp_path / "explorer")
    project = tmp_path / "app.py"
    project.write_text("def run():\n    return 123\n")
    assets = tmp_path / "explorer" / "dist"
    assets.mkdir(parents=True)
    (assets / "index.html").write_text("test")
    with patch("main.uvicorn.run") as run, patch("main.webbrowser.open") as browser:
        main.handle_start(argparse.Namespace(target=str(project), no_browser=True))
    browser.assert_not_called()
    assert list(assets.iterdir()) == [assets / "index.html"]
    assert not (tmp_path / "explorer" / "public" / "graph_data.json").exists()
    local = TestClient(run.call_args.args[0])
    response = local.get("/api/local-graph")
    assert response.status_code == 200
    assert "no-store" in response.headers["cache-control"]
    assert response.json()["name"] == "app.py"
    assert (
        local.get(
            "/api/local-graph", headers={"Sec-Fetch-Site": "cross-site"}
        ).status_code
        == 403
    )
    assert TestClient(create_app()).get("/api/local-graph").status_code == 404


def test_git_revision_comparison_preserves_checkout_and_scope(tmp_path):
    import subprocess
    import pytest
    from analyst.revision import revision_snapshot

    def git(*args):
        return subprocess.run(
            ["git", "-C", str(tmp_path), *args], check=True, capture_output=True
        ).stdout

    git("init", "-q")
    (tmp_path / "unrelated.py").write_text("def hidden(): pass\n")
    root = tmp_path / "my project"
    root.mkdir()
    source = root / "price.py"
    source.write_text("def final():\n    return 50\n")
    git("add", ".")
    git(
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "commit",
        "-m",
        "base",
    )
    source.write_text("def final():\n    return 75\n")
    status = git("status", "--porcelain")
    output = tmp_path / "review.vibegraph.json"
    main.handle_snapshot(
        argparse.Namespace(target=str(root), base="HEAD", out=str(output))
    )
    pair = json.loads(output.read_text())
    old = {n["id"]: n["data"] for n in pair["baseline"]["nodes"]}
    new = {n["id"]: n["data"] for n in pair["nodes"]}
    assert "hidden" not in old
    assert new["final"]["path"] == old["final"]["path"] == "price.py"
    assert old["final"]["fingerprint"] != new["final"]["fingerprint"]
    assert source.read_text().endswith("75\n")
    assert b"return 50" not in output.read_bytes()
    output.unlink()
    assert git("status", "--porcelain") == status
    with pytest.raises(ValueError, match="Git revision"):
        revision_snapshot(root, "--help")
    with pytest.raises(ValueError, match="project directory"):
        revision_snapshot(source, "HEAD")


def test_review_cli_uses_browser_engine_and_local_git(tmp_path):
    import shutil
    import subprocess
    import sys
    from pathlib import Path
    import pytest
    from tools.example_project import write_sources

    if not shutil.which("node"):
        pytest.skip("CLI review uses Node.js, covered by the browser CI job")
    root = tmp_path / "checkout"
    write_sources(root, 100)

    def run(*args):
        return subprocess.run(
            list(args), cwd=root, check=True, capture_output=True, encoding="utf-8"
        ).stdout

    run("git", "init", "-q")
    run("git", "add", ".")
    run(
        "git",
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "commit",
        "-m",
        "price",
    )
    write_sources(root, 150)
    cli = [sys.executable, str(Path(main.__file__).resolve()), "review", "."]
    result = run(*cli)
    assert result.startswith("# VibeGraph")
    assert "1 change · 2 callers · 1 test candidate\n" in result
    assert "store/pricing.py:1" in result and "test_threshold" in result
    assert (
        "shipping_quote" not in result
        and "amount" not in result
        and str(tmp_path) not in result
    )
    raw = run(*cli, "--format", "json")
    assert str(tmp_path) not in raw and "amount" not in raw and "fingerprint" not in raw
    from validate_report import check_review

    document = json.loads(raw)
    check_review(document)
    assert document["format"] == "vibegraph-review/1"
    assert document["counts"] == {"changes": 1, "callers": 2, "testCandidates": 1}
    assert document["changes"][0]["path"] == "store/pricing.py"
    assert document["callers"][0]["evidence"]["lines"] == [5]
    assert document["testCandidates"][0]["symbol"] == "test_threshold"
    outfile = tmp_path / "new" / "review.md"
    run(*cli, "--base", "HEAD", "--lang", "tr", "--depth", "1", "--out", str(outfile))
    turkish = outfile.read_text(encoding="utf-8")
    assert "Test adayları" in turkish and "test_threshold" not in turkish
    assert "checkout.py:4" in turkish
    write_sources(root, 100)
    file = root / "ui" / "Price.tsx"
    file.write_text(file.read_text().replace("strong", "em"))
    assert "Receipt.tsx" not in run(*cli)
    assert "Receipt.tsx" in run(*cli, "--include-jsx")


def test_checkout_example_is_reproducible_and_reloads_when_overwritten(tmp_path):
    import json
    import os
    import subprocess
    import sys
    import zipfile
    from tools.example_project import build

    build(tmp_path)
    build(tmp_path / "repeat")
    for version, expected in (("before", "90.0"), ("after", "100")):
        name = f"checkout-{version}.zip"
        assert (tmp_path / name).read_bytes() == (
            tmp_path / "repeat" / name
        ).read_bytes()
        with zipfile.ZipFile(tmp_path / name) as archive:
            archive.extractall(tmp_path / "project")
        # Simulate unzip tools writing both versions in the same second.
        os.utime(
            tmp_path / "project/checkout/store/pricing.py", (1000000000, 1000000000)
        )
        result = subprocess.run(
            [
                sys.executable,
                "-c",
                "from store.checkout import checkout; print(checkout(100)['total'])",
            ],
            cwd=tmp_path / "project/checkout",
            capture_output=True,
            check=True,
            text=True,
        )
        assert result.stdout.strip() == expected
    saved = json.loads(
        (tmp_path / "checkout.vibegraph.json").read_text(encoding="utf-8")
    )
    assert saved["baseline"]["nodes"] and saved["nodes"]


def test_local_cli_honors_git_rules_without_hiding_work_in_progress(tmp_path):
    import subprocess
    from analyst.revision import working_tree_paths

    def git(*args):
        subprocess.run(["git", *args], cwd=tmp_path, check=True, capture_output=True)

    git("init", "-q")
    root = tmp_path / "project"
    root.mkdir()
    stored = root / "tracked.py"
    stored.write_text("def original(): pass\n")
    git("add", ".")
    git(
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "commit",
        "-m",
        "initial",
    )
    (tmp_path / ".gitignore").write_text(
        "tracked.py\nprivate.py\nscratch/\n", encoding="utf-8"
    )
    (tmp_path / "outside.py").write_text("def outside_scope(): pass\n")
    (root / "private.py").write_text("def personal_tool(): pass\n")
    (root / "scratch").mkdir()
    (root / "scratch" / "notes.js").write_text("function scratch() {}")
    (root / "new code.ts").write_text("export function useful() {}")
    assert working_tree_paths(root) == {"tracked.py", "new code.ts"}
    assert working_tree_paths(root / "private.py") is None
    data = main._snapshot_data(argparse.Namespace(target=str(root), base="HEAD"))
    assert {n["data"]["path"] for n in data["nodes"]} == {"tracked.py", "new code.ts"}
    assert {n["data"]["path"] for n in data["baseline"]["nodes"]} == {"tracked.py"}
    assert "personal_tool" not in json.dumps(data)


def test_local_git_failure_never_silently_scans_ignored_files(tmp_path):
    import pytest
    from analyst.revision import working_tree_paths

    assert working_tree_paths(tmp_path) is None
    (tmp_path / ".git").mkdir()
    with patch("analyst.revision.shutil.which", return_value=None):
        with pytest.raises(SystemExit, match="Git's file list"):
            main.local_analyzer(tmp_path)


def test_folders_compare_at_matching_roots_without_git(tmp_path, monkeypatch):
    import sys
    from tools.example_project import write_sources

    old = tmp_path / "Sürüm 1" / "checkout"
    new = tmp_path / "Sürüm 2" / "checkout"
    write_sources(old, 100)
    write_sources(new, 150)
    report = tmp_path / "comparison.json"
    monkeypatch.setattr(
        sys,
        "argv",
        ["main.py", "snapshot", str(new), "--before", str(old), "--out", str(report)],
    )
    with patch("main.revision_snapshot") as git:
        main.main()
    git.assert_not_called()
    raw = report.read_text(encoding="utf-8")
    pair = json.loads(raw)
    assert pair["name"] == "checkout"
    assert pair["baseline"]["name"] == "checkout · before"
    assert "Sürüm" not in raw and "return round" not in raw

    def signatures(part):
        return {
            n["id"]: n["data"]["fingerprint"]
            for n in part["nodes"]
            if "fingerprint" in n["data"]
        }

    actual, prior = signatures(pair), signatures(pair["baseline"])
    assert actual.keys() == prior.keys()
    assert len([key for key in actual if actual[key] != prior[key]]) == 1


def test_folder_review_exposes_warnings_and_test_evidence(
    tmp_path, monkeypatch, capsys
):
    import sys
    import shutil
    import pytest
    from tools.example_project import write_sources
    from validate_report import check_review

    if not shutil.which("node"):
        pytest.skip("Node.js is needed to exercise the shared review engine")
    old, new = tmp_path / "older", tmp_path / "newer"
    write_sources(old, 100)
    write_sources(new, 150)
    (old / "broken.py").write_text("def incomplete(\n")
    monkeypatch.setattr(
        sys,
        "argv",
        ["main.py", "review", str(new), "--before", str(old), "--format", "json"],
    )
    main.main()
    output = capsys.readouterr()
    report = json.loads(output.out)
    check_review(report)
    assert "broken.py" in output.err
    assert "partial_graph" in report["warnings"]
    assert report["counts"] == {"changes": 1, "callers": 2, "testCandidates": 1}
    assert report["testCandidates"][0]["symbol"] == "test_threshold"
    assert "shipping_quote" not in output.out


def test_folder_comparison_requires_existing_roots_and_a_single_baseline(
    tmp_path, monkeypatch
):
    import pytest
    import sys

    source = tmp_path / "single.py"
    source.write_text("def example(): pass\n")
    for before in [source, tmp_path / "missing", ""]:
        with pytest.raises(SystemExit, match="directories"):
            main._snapshot_data(argparse.Namespace(target=tmp_path, before=before))
    for command in [
        ["review", "--base", "HEAD"],
        ["analyze"],
        ["context", "--symbol", "x"],
    ]:
        monkeypatch.setattr(
            sys, "argv", ["main.py", *command, "--before", str(tmp_path)]
        )
        with pytest.raises(SystemExit) as err:
            main.main()
        assert err.value.code == 2
