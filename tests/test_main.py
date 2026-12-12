"""Start from another working directory without building the target project."""

from argparse import Namespace
from pathlib import Path
import asyncio
import os
import subprocess
from unittest.mock import AsyncMock, call, patch

import pytest

import main
from tools import frontend


@pytest.fixture()
def project(tmp_path, monkeypatch):
    viewer = tmp_path / "vibegraph" / "explorer"
    viewer.mkdir(parents=True)
    monkeypatch.setattr(frontend, "EXPLORER", viewer)
    checkout = tmp_path / "checkout"
    (checkout / "explorer").mkdir(parents=True)
    (checkout / "run.py").write_text("def run():\n    return True\n")
    monkeypatch.chdir(checkout)
    monkeypatch.setenv("HOST", "127.0.0.1")
    monkeypatch.setenv("PORT", "8000")
    return Namespace(target=".", base=None, no_browser=False)


def test_start_npm_found(project):
    with (
        patch("shutil.which", return_value="/bin/npm") as which,
        patch("subprocess.run") as run,
        patch("main.LocalServer") as server,
        patch("main.webbrowser.open") as browser,
    ):
        main.handle_start(project)
        which.assert_called_once_with("npm.cmd" if os.name == "nt" else "npm")
        assert run.call_args_list == [
            call(["/bin/npm", "ci"], cwd=frontend.EXPLORER, check=True),
            call(["/bin/npm", "run", "build"], cwd=frontend.EXPLORER, check=True),
        ]
        assert not frontend.EXPLORER.is_relative_to(Path.cwd())
        server.return_value.run.assert_called_once()
        assert server.return_value.url == "http://127.0.0.1:8000/?project=local"
        browser.assert_not_called()


@pytest.mark.parametrize("ready", [True, False])
def test_browser_only_opens_after_successful_startup(ready):
    with (
        patch("uvicorn.Server.startup", new_callable=AsyncMock),
        patch("main.webbrowser.open") as browser,
    ):
        server = main.LocalServer(main.uvicorn.Config(main.create_app()))
        server.url = "http://127.0.0.1:8000/?project=local"
        server.started = ready
        asyncio.run(server.startup())
        if ready:
            browser.assert_called_once_with(server.url)
        else:
            browser.assert_not_called()


def test_start_npm_not_found(project):
    with (
        patch("shutil.which", return_value=None),
        patch("subprocess.run") as build,
        patch("main.LocalServer") as server,
        pytest.raises(SystemExit, match="Node.js and npm"),
    ):
        main.handle_start(project)
    server.assert_not_called()
    build.assert_not_called()


def test_start_npm_subprocess_error(project):
    with (
        patch("shutil.which", return_value="/bin/npm"),
        patch(
            "subprocess.run",
            side_effect=subprocess.CalledProcessError(1, ["npm", "ci"]),
        ),
        patch("main.LocalServer") as server,
        patch("webbrowser.open") as browser,
        pytest.raises(SystemExit, match="Could not build"),
    ):
        main.handle_start(project)
    server.assert_not_called()
    browser.assert_not_called()


def test_nonexistent_project_does_not_start(tmp_path):
    with pytest.raises(SystemExit):
        main.handle_start(Namespace(target=str(tmp_path / "missing"), no_browser=True))
