"""The release bundle of `deploy.sh --bundle`, run as an operator would run it.

Only the bundle-writing block of deploy.sh is executed, against a fake staged
release and a fake host directory; `id`, `systemctl` and `git` are stubbed.
No build, SSH, network or real service is touched.
"""
from __future__ import annotations

import os
from pathlib import Path
import subprocess

import pytest


DEPLOY_SCRIPT = Path(__file__).resolve().parents[1] / "deploy" / "deploy.sh"


def _bundle_block() -> str:
    source = DEPLOY_SCRIPT.read_text()
    _, start, rest = source.partition('if [ "$BUNDLE" -eq 1 ]; then\n')
    block, end, _ = rest.partition("# ── Sync")
    assert start and end, "Bundle block markers must remain identifiable"
    return start + block


def _stub(path: Path, body: str) -> None:
    path.write_text("#!/bin/sh\n" + body)
    path.chmod(0o755)


@pytest.fixture()
def host(tmp_path: Path):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    _stub(bin_dir / "git", 'case "$1" in rev-parse) echo abc1234 ;; log) echo "Test release" ;; esac\n')
    _stub(bin_dir / "id", '[ "$1" = "-u" ] && echo 0 || exec /usr/bin/id "$@"\n')
    _stub(bin_dir / "systemctl", 'echo "systemctl $*" >> "$CALL_LOG"\n')

    # The staged release: what git archive + the build would produce.
    stage = tmp_path / "stage dir"
    (stage / "deploy").mkdir(parents=True)
    (stage / "frontend" / "dist").mkdir(parents=True)
    (stage / "frontend" / "dist" / "index.html").write_text("new build")
    (stage / "app.py").write_text("new code")
    # install.sh stand-in: records its arguments and what it can see.
    (stage / "deploy" / "install.sh").write_text(
        'echo "install $*" >> "$CALL_LOG"\n'
        'test -t 0 || read -r leaked && echo "stdin leaked: $leaked" >> "$CALL_LOG" || true\n'
    )

    # The host as a previous deploy left it.
    remote = tmp_path / "opt courtvision"
    (remote / "data").mkdir(parents=True)
    (remote / "venv" / "bin").mkdir(parents=True)
    (remote / ".env").write_text("SECRET=1")
    (remote / "data" / "tennis.duckdb").write_text("db")
    (remote / "venv" / "bin" / "python").write_text("venv")
    (remote / "app.py").write_text("old code")
    (remote / "removed-since.py").write_text("stale")
    # A previous release: git archive stamps files with that commit's time.
    for path in remote.rglob("*"):
        os.utime(path, (1_700_000_000, 1_700_000_000))

    env = {
        "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
        "CALL_LOG": str(tmp_path / "calls.log"),
        "STAGE": str(stage),
        "BUNDLE": "1",
        "BUNDLE_DIR": str(tmp_path),
        "REMOTE_HOST": "root@example.invalid",
        "REMOTE_DIR": str(remote),
        "SERVICE_NAME": "courtvision",
        "PYTHON_BIN": "python3.12",
        "HEALTH_URL": "http://127.0.0.1:8010/api/health",
        "BASE_URL": "http://127.0.0.1:8010",
    }
    return tmp_path, remote, env


def _write_bundle(tmp_path: Path, env: dict[str, str]) -> Path:
    script = 'step() { echo "==> $1"; }\n' + _bundle_block()
    result = subprocess.run(["bash", "-eu", "-c", script], env=env, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    bundle = tmp_path / "courtvision-release-abc1234.sh"
    assert bundle.is_file()
    assert "ssh root@example.invalid 'bash -s' <" in result.stdout
    assert not Path(env["STAGE"] + ".tar.gz").exists()
    return bundle


def _run_over_ssh(bundle: Path, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    # `ssh host 'bash -s' < bundle`: the script arrives on stdin, as it does there.
    with bundle.open() as stdin:
        return subprocess.run(["bash", "-s"], stdin=stdin, env=env, capture_output=True, text=True)


def test_bundle_syncs_release_and_keeps_server_state(host):
    tmp_path, remote, env = host
    result = _run_over_ssh(_write_bundle(tmp_path, env), env)
    assert result.returncode == 0, result.stderr

    assert (remote / "app.py").read_text() == "new code"
    assert (remote / "frontend" / "dist" / "index.html").read_text() == "new build"
    assert not (remote / "removed-since.py").exists()
    # Server-owned state survives.
    assert (remote / ".env").read_text() == "SECRET=1"
    assert (remote / "data" / "tennis.duckdb").read_text() == "db"
    assert (remote / "venv" / "bin" / "python").read_text() == "venv"

    calls = Path(env["CALL_LOG"]).read_text().splitlines()
    assert calls[-1] == (
        f"install {remote} courtvision python3.12 http://127.0.0.1:8010/api/health http://127.0.0.1:8010"
    )
    assert not any("stdin leaked" in call for call in calls), "install steps must not read the script's stdin"


def test_corrupt_bundle_changes_nothing(host):
    tmp_path, remote, env = host
    bundle = _write_bundle(tmp_path, env)
    lines = bundle.read_text().splitlines(keepends=True)
    start = next(i for i, line in enumerate(lines) if line.rstrip().endswith("<<'COURTVISION_PAYLOAD'"))
    line = lines[start + 2]
    lines[start + 2] = ("B" if line[0] == "A" else "A") + line[1:]
    bundle.write_text("".join(lines))

    result = _run_over_ssh(bundle, env)
    assert result.returncode != 0
    assert "checksum mismatch" in result.stderr
    assert (remote / "app.py").read_text() == "old code"
    assert (remote / "removed-since.py").exists()
    assert "install" not in Path(env["CALL_LOG"]).read_text()


@pytest.mark.parametrize("problem,message", [
    ("not_root", "run as root"),
    ("no_unit", "no systemd unit named courtvision"),
    ("no_dir", "does not exist"),
])
def test_bundle_refuses_before_touching_the_host(host, problem, message):
    tmp_path, remote, env = host
    bundle = _write_bundle(tmp_path, env)
    bin_dir = Path(env["PATH"].split(os.pathsep)[0])
    if problem == "not_root":
        _stub(bin_dir / "id", 'echo 1000\n')
    elif problem == "no_unit":
        _stub(bin_dir / "systemctl", "exit 1\n")
    else:
        env = {**env}
        remote.rename(remote.with_name("elsewhere"))

    result = _run_over_ssh(bundle, env)
    assert result.returncode != 0
    assert message in result.stderr
    if problem != "no_dir":
        assert (remote / "removed-since.py").exists()
