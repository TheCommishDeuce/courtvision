"""The dependency step of deploy/install.sh, against fake venvs.

Only the block between the Dependencies markers runs; the venv's python and
uv are stubs that record their calls. Nothing is installed.
"""
from __future__ import annotations

import os
from pathlib import Path
import subprocess

import pytest


INSTALL_SCRIPT = Path(__file__).resolve().parents[1] / "deploy" / "install.sh"


def _dependency_block() -> str:
    source = INSTALL_SCRIPT.read_text()
    _, start, rest = source.partition("# --- Dependencies ")
    block, end, _ = rest.partition("# --- end dependencies ---")
    assert start and end, "Dependency block markers must remain identifiable"
    return block.split("\n", 1)[1]


def _stub(path: Path, body: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("#!/bin/sh\n" + body)
    path.chmod(0o755)


@pytest.fixture()
def app(tmp_path: Path):
    remote = tmp_path / "opt"
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    env = {"PATH": f"{bin_dir}{os.pathsep}/usr/bin{os.pathsep}/bin", "CALL_LOG": str(tmp_path / "calls.log"),
           "REMOTE_DIR": str(remote), "UV_PATHS": ""}  # only a uv stub on PATH counts
    return remote, bin_dir, env


def _venv_python(remote: Path, *, has_pip: bool, ensurepip_works: bool) -> None:
    # pip works once present (or after ensurepip creates the marker).
    marker = remote / "venv" / "pip-installed"
    if has_pip:
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.touch()
    _stub(remote / "venv" / "bin" / "python",
          f'echo "python $*" >> "$CALL_LOG"\n'
          f'if [ "$1 $2" = "-m pip" ]; then [ -f "{marker}" ]; exit; fi\n'
          f'if [ "$1 $2" = "-m ensurepip" ]; then {"touch " + repr(str(marker)) if ensurepip_works else "exit 1"}; fi\n')


def _run(remote: Path, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    script = f'cd "$REMOTE_DIR"\n{_dependency_block()}'
    return subprocess.run(["bash", "-eu", "-c", script], env=env, capture_output=True, text=True)


def _calls(env: dict[str, str]) -> list[str]:
    return Path(env["CALL_LOG"]).read_text().splitlines()


def test_venv_with_pip_uses_pip(app):
    remote, bin_dir, env = app
    _venv_python(remote, has_pip=True, ensurepip_works=False)
    _stub(bin_dir / "uv", 'echo "uv $*" >> "$CALL_LOG"\n')
    result = _run(remote, env)
    assert result.returncode == 0, result.stderr
    assert _calls(env)[-1] == "python -m pip install -r requirements.txt"
    assert not any(c.startswith("uv ") for c in _calls(env))


def test_venv_without_pip_installs_with_uv(app):
    remote, bin_dir, env = app
    _venv_python(remote, has_pip=False, ensurepip_works=False)
    _stub(bin_dir / "uv", 'echo "uv $*" >> "$CALL_LOG"\n')
    result = _run(remote, env)
    assert result.returncode == 0, result.stderr
    assert _calls(env)[-1] == "uv pip install --python venv/bin/python -r requirements.txt"


def test_venv_without_pip_or_uv_bootstraps_pip(app):
    remote, _, env = app
    _venv_python(remote, has_pip=False, ensurepip_works=True)
    result = _run(remote, env)
    assert result.returncode == 0, result.stderr
    calls = _calls(env)
    assert "python -m ensurepip --upgrade" in calls
    assert calls[-1] == "python -m pip install -r requirements.txt"


def test_no_way_to_install_stops_before_restart(app):
    remote, _, env = app
    _venv_python(remote, has_pip=False, ensurepip_works=False)
    result = _run(remote, env)
    assert result.returncode != 0
    assert "Install uv, or recreate the venv" in result.stderr
