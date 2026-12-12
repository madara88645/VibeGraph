"""Agent exports should not guess which symbol to inspect or require network access."""

from pathlib import Path
import shutil
import subprocess
import sys

import pytest

import main
from tools.example_project import write_sources

node_required = pytest.mark.skipif(not shutil.which("node"), reason="Requires Node.js")


@pytest.fixture
def context(tmp_path):
    root = tmp_path / "checkout"
    write_sources(root)
    (root / "store" / "nested.py").write_text(
        "class Cart:\n    def price(self):\n        return 99\n",
        encoding="utf-8",
    )

    def run(*args):
        return subprocess.run(
            [sys.executable, str(Path(main.__file__).resolve()), "context", ".", *args],
            cwd=root,
            capture_output=True,
            encoding="utf-8",
            timeout=30,
        )

    return run


@node_required
def test_context_resolves_names_and_paths_without_a_git_repository(context, tmp_path):
    result = context(
        "--symbol",
        "store/pricing.py:2",
        "--lang",
        "tr",
        "--task",
        "debug",
        "--budget",
        "500",
        "--goal",
        "Check the price",
    )
    assert result.returncode == 0, result.stderr
    assert "Check the price" in result.stdout and "İnceleme sırası" in result.stdout
    assert "checkout L5 → total" in result.stdout and "test_threshold" in result.stdout
    assert len(result.stdout) <= 2001
    assert all(
        token not in result.stdout
        for token in ("shipping_quote", "amount", "discount", "return ", str(tmp_path))
    )
    output = tmp_path / "brief" / "cart.md"
    result = context(
        "--symbol", r"store\nested.py:3:9", "--task", "explain", "--out", str(output)
    )
    assert result.returncode == 0, result.stderr
    assert "# VibeGraph · Cart.price" in output.read_text(encoding="utf-8")
    assert "return 99" not in output.read_text(encoding="utf-8")


@node_required
def test_context_does_not_treat_jsx_as_a_call_without_opt_in(context):
    plain = context("--symbol", "Price")
    with_jsx = context("--symbol", "Price", "--include-jsx")
    assert plain.returncode == with_jsx.returncode == 0
    assert "Receipt" not in plain.stdout
    assert "Receipt" in with_jsx.stdout and "→ JSX → Price" in with_jsx.stdout


@node_required
def test_ambiguous_symbol_and_bad_location_require_a_new_choice(context):
    ambiguous = context("--symbol", "total")
    assert ambiguous.returncode and not ambiguous.stdout
    assert "pricing.py:1" in ambiguous.stderr and "shipping.py:1" in ambiguous.stderr
    missing = context("--symbol", "store/pricing.py:1999")
    assert (
        missing.returncode
        and not missing.stdout
        and "No matching definition" in missing.stderr
    )


@pytest.mark.parametrize(
    "args",
    [
        ["context"],
        ["context", "--symbol", "   "],
        ["review", "--symbol", "x"],
        ["snapshot", "--format", "json"],
        ["context", "--symbol", "x", "--depth", "1"],
        ["context", "--symbol", "x", "--goal", "x" * 481],
        ["export", "--include-jsx"],
    ],
)
def test_incompatible_agent_options_explain_usage(args, monkeypatch):
    monkeypatch.setattr(sys, "argv", ["main.py", *args])
    with pytest.raises(SystemExit) as exc:
        main.main()
    assert exc.value.code == 2


def test_agents_require_node(monkeypatch):
    monkeypatch.setattr(main.shutil, "which", lambda _: None)
    monkeypatch.setattr(sys, "argv", ["main.py", "review"])
    with pytest.raises(SystemExit, match="Install Node.js"):
        main.main()
