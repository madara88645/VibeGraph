"""Build a source-free comparison baseline from the selected local Git tree.

Read blobs directly. There is no checkout, working tree mutation, archive
extraction, smudge filter or execution of code from the chosen revision.
"""

import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
from typing import Any

from analyst.analyzer import CodeAnalyzer, IGNORED_DIRS, MAX_FILE_SIZE
from analyst.exporter import portable_snapshot
from analyst.languages import get_analyzer_for_path

MAX_BASE_FILES = 10_000
MAX_BASE_BYTES = 64 * 1024 * 1024


def _git(directory: Path, *args: str, payload: bytes | None = None) -> bytes:
    program = shutil.which("git")
    if not program:
        raise ValueError("Install Git to compare against a revision.")
    try:
        return subprocess.run(
            [
                program,
                "--no-replace-objects",
                "--no-optional-locks",
                "-c",
                "core.fsmonitor=false",
                "-C",
                str(directory),
                *args,
            ],
            input=payload,
            capture_output=True,
            check=True,
            timeout=60,
            env={**os.environ, "GIT_NO_LAZY_FETCH": "1", "GIT_TERMINAL_PROMPT": "0"},
        ).stdout
    except (OSError, subprocess.SubprocessError) as exc:
        raise ValueError(
            "Cannot read this local Git revision. Check the repository, revision and available history."
        ) from exc


def working_tree_paths(root: Path) -> frozenset[str] | None:
    """Only the local CLI consults Git. Uploads never invoke Git.

    Include tracked files even if a later ignore rule matches them, along
    with new, nonignored files. Paths are relative to the selected subtree.
    Explicitly selected single files and plain folders are unaffected.
    """
    if not root.is_dir() or not any(
        (p / ".git").exists() for p in (root, *root.parents)
    ):
        return None
    try:
        raw = _git(
            root,
            "ls-files",
            "-z",
            "--cached",
            "--others",
            "--exclude-standard",
            "--",
            ".",
        )
    except ValueError as exc:
        raise ValueError(
            "Cannot read Git's file list. Check the local Git installation and repository permissions."
        ) from exc
    return frozenset(os.fsdecode(item) for item in raw.split(b"\0") if item)


def _copy_sources(root: Path, commit: str, out: Path) -> int:
    tree = _git(root, "ls-tree", "-rlz", commit, "--", ".")
    pending: list[tuple[Path, bytes, int]] = []
    skipped = 0
    total = 0
    for entry in tree.split(b"\0"):
        if not entry:
            continue
        metadata, raw_path = entry.split(b"\t", 1)
        mode, kind, oid, size_raw = metadata.split()
        if kind != b"blob" or mode not in {b"100644", b"100755"}:
            continue
        relative = PurePosixPath(os.fsdecode(raw_path))
        if (
            relative.is_absolute()
            or ".." in relative.parts
            or b"\\" in raw_path
            or b":" in raw_path
        ):
            raise ValueError("The revision contains an unsupported path.")
        if any(part in IGNORED_DIRS for part in relative.parts[:-1]):
            continue
        if get_analyzer_for_path(str(relative)) is None:
            continue
        size = int(size_raw)
        if size > MAX_FILE_SIZE:
            skipped += 1
            continue
        total += size
        if total > MAX_BASE_BYTES or len(pending) >= MAX_BASE_FILES:
            raise ValueError(
                "Select a smaller project directory (up to 64 MB and 10,000 source files)."
            )
        pending.append((out.joinpath(*relative.parts), oid, size))
    if not pending:
        raise ValueError("No supported sources at that revision in this directory.")

    raw = _git(
        root,
        "cat-file",
        "--batch",
        payload=b"".join(oid + b"\n" for _, oid, _ in pending),
    )
    offset = 0
    for file, oid, size in pending:
        end = raw.index(b"\n", offset)
        if raw[offset:end].split() != [oid, b"blob", str(size).encode()]:
            raise ValueError("A file could not be read from the revision.")
        start = end + 1
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(raw[start : start + size])
        offset = start + size + 1
    return skipped


def revision_snapshot(root: Path, revision: str) -> dict[str, Any]:
    if not root.is_dir():
        raise ValueError("Use a project directory with --base.")
    commit = (
        _git(
            root, "rev-parse", "--verify", "--end-of-options", f"{revision}^{{commit}}"
        )
        .strip()
        .decode()
    )
    if not re.fullmatch(r"[0-9a-f]{40,64}", commit):
        raise ValueError("Invalid Git revision.")
    with TemporaryDirectory(prefix="vibegraph-base-") as tmp:
        skipped = _copy_sources(root, commit, Path(tmp))
        result = CodeAnalyzer().analyze_file(tmp)
        if "error" in result or not result["graph"]:
            raise ValueError("The selected Git revision could not be analyzed.")
        name = f"{root.name[:158]} · {commit[:10]}"
        data = portable_snapshot(result["graph"], name)
        if skipped or result.get("errors"):
            data["meta"]["incomplete"] = True
        return data
