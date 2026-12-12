"""Build only the viewer beside this installation, never code under the target."""

import os
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
EXPLORER = ROOT / "explorer"


def build_viewer(*, offline: bool = False) -> None:
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        raise ValueError("The initial viewer build needs Node.js and npm.")
    task = "build:offline" if offline else "build"
    try:
        if not (EXPLORER / "node_modules").is_dir():
            subprocess.run([npm, "ci"], cwd=EXPLORER, check=True)
        subprocess.run([npm, "run", task], cwd=EXPLORER, check=True)
    except (OSError, subprocess.CalledProcessError) as exc:
        raise ValueError("Could not build the viewer. Check npm output above.") from exc


def ensure_viewer() -> None:
    if not (EXPLORER / "dist" / "index.html").is_file():
        build_viewer()
