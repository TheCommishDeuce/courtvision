"""The release script deploy.sh writes, copied to a host and run there.

Only the release block of deploy.sh (write the script, then either stop for
--bundle or scp + ssh it) is executed, against a fake staged release and a
fake host directory. `id`, `systemctl`, `git`, `scp` and `ssh` are stubbed:
no build, network or real service is touched.
"""
from __future__ import annotations

import os
from pathlib import Path
import subprocess

import pytest


DEPLOY_SCRIPT = Path(__file__).resolve().parents[1] / "deploy" / "deploy.sh"
RELEASE = "courtvision-release-abc1234.sh"


def _release_block() -> str:
    source = DEPLOY_SCRIPT.read_text()
    _, start, rest = source.partition('step "Writing the release script"\n')
    assert start and 'step "Deployment complete"' in rest, "Release block markers must remain identifiable"
    return start + rest


def _stub(path: Path, body: str) -> None:
    path.write_text("#!/bin/sh\n" + body)
    path.chmod(0o755)


@pytest.fixture()
def host(tmp_path: Path):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    host_tmp = tmp_path / "host-tmp"
    host_tmp.mkdir()
    _stub(bin_dir / "git", 'case "$1" in rev-parse) echo abc1234 ;; log) echo "Test release" ;; esac\n')
    _stub(bin_dir / "id", '[ "$1" = "-u" ] && echo 0 || exec /usr/bin/id "$@"\n')
    _stub(bin_dir / "systemctl", 'echo "systemctl $*" >> "$CALL_LOG"\n')
    # scp -q FILE HOST:/tmp/NAME and ssh HOST CMD, with the host's /tmp at $HOST_TMP.
    _stub(bin_dir / "scp", 'echo "scp $*" >> "$CALL_LOG"; cp "$2" "$HOST_TMP/${3##*/}"\n')
    _stub(bin_dir / "ssh", 'echo "ssh $*" >> "$CALL_LOG"; '
                           'exec bash -c "$(printf %s "$2" | sed "s|/tmp/|$HOST_TMP/|g")"\n')

    # The staged release: what git archive + the build would produce.
    stage = tmp_path / "stage dir"
    (stage / "deploy").mkdir(parents=True)
    (stage / "frontend" / "dist" / "assets").mkdir(parents=True)
    (stage / "frontend" / "dist" / "index.html").write_text("new build")
    (stage / "frontend" / "dist" / "assets" / "index-new.js").write_text("new bundle")
    (stage / "app.py").write_text("new code")
    # Never shipped, even if a release ever carried one.
    (stage / "data").mkdir()
    (stage / "data" / "tennis.duckdb").write_text("db from the release")
    # install.sh stand-in: records its arguments and what it can see.
    (stage / "deploy" / "install.sh").write_text(
        'echo "install $*" >> "$CALL_LOG"\n'
        'test -t 0 || read -r leaked && echo "stdin leaked: $leaked" >> "$CALL_LOG" || true\n'
    )

    # The host as a previous release left it.
    remote = tmp_path / "opt courtvision"
    (remote / "data").mkdir(parents=True)
    (remote / "venv" / "bin").mkdir(parents=True)
    (remote / "frontend" / "dist" / "assets").mkdir(parents=True)
    (remote / "old-module").mkdir()
    (remote / ".env").write_text("SECRET=1")
    (remote / "data" / "tennis.duckdb").write_text("db")
    (remote / "venv" / "bin" / "python").write_text("venv")
    (remote / "app.py").write_text("old code")
    (remote / "frontend" / "dist" / "assets" / "index-old.js").write_text("old bundle")
    (remote / "old-module" / "gone.py").write_text("stale")

    env = {
        "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
        "CALL_LOG": str(tmp_path / "calls.log"),
        "HOST_TMP": str(host_tmp),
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


def _deploy(env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    script = 'step() { echo "==> $1"; }\n' + _release_block()
    return subprocess.run(["bash", "-eu", "-c", script], env=env, capture_output=True, text=True)


def _write_bundle(tmp_path: Path, env: dict[str, str]) -> Path:
    result = _deploy(env)
    assert result.returncode == 0, result.stderr
    assert f"scp {tmp_path / RELEASE} root@example.invalid:/tmp/ && ssh root@example.invalid " \
           f"'bash /tmp/{RELEASE} && rm /tmp/{RELEASE}'" in result.stdout.replace("\\ ", " ")
    assert not Path(env["STAGE"] + ".tar.gz").exists()
    return tmp_path / RELEASE


def _run(bundle: Path, env: dict[str, str], how: str) -> subprocess.CompletedProcess[str]:
    if how == "file":  # scp'd to the host, then `ssh host 'bash /tmp/<release>'`
        return subprocess.run(["bash", str(bundle)], stdin=subprocess.DEVNULL, env=env,
                              capture_output=True, text=True)
    with bundle.open() as stdin:  # `ssh host 'bash -s' < release`
        return subprocess.run(["bash", "-s"], stdin=stdin, env=env, capture_output=True, text=True)


def _assert_deployed(remote: Path, env: dict[str, str]) -> None:
    assert (remote / "app.py").read_text() == "new code"
    assert (remote / "frontend" / "dist" / "index.html").read_text() == "new build"
    assert (remote / "frontend" / "dist" / "assets" / "index-new.js").read_text() == "new bundle"
    # What the previous release had and this one does not is removed.
    assert not (remote / "frontend" / "dist" / "assets" / "index-old.js").exists()
    assert not (remote / "old-module").exists()
    # Server-owned state survives, and is never overwritten from the release.
    assert (remote / ".env").read_text() == "SECRET=1"
    assert (remote / "data" / "tennis.duckdb").read_text() == "db"
    assert (remote / "venv" / "bin" / "python").read_text() == "venv"

    calls = Path(env["CALL_LOG"]).read_text().splitlines()
    assert calls[-1] == (
        f"install {remote} courtvision python3.12 http://127.0.0.1:8010/api/health http://127.0.0.1:8010"
    )
    assert not any("stdin leaked" in call for call in calls), "install steps must not read the script's stdin"


@pytest.mark.parametrize("how", ["file", "stdin"])
def test_release_script_installs_and_keeps_server_state(host, how):
    tmp_path, remote, env = host
    result = _run(_write_bundle(tmp_path, env), env, how)
    assert result.returncode == 0, result.stderr
    _assert_deployed(remote, env)


def test_default_mode_copies_with_scp_and_runs_over_ssh(host):
    tmp_path, remote, env = host
    env = {**env, "BUNDLE": "0"}
    result = _deploy(env)
    assert result.returncode == 0, result.stderr
    _assert_deployed(remote, env)

    calls = Path(env["CALL_LOG"]).read_text().splitlines()
    assert any(c.startswith("scp -q ") and c.endswith(f" root@example.invalid:/tmp/{RELEASE}") for c in calls)
    assert f"ssh root@example.invalid bash /tmp/{RELEASE} && rm /tmp/{RELEASE}" in calls
    # Removed from the host once it succeeded; the local copy is temporary.
    assert not (Path(env["HOST_TMP"]) / RELEASE).exists()
    assert not (tmp_path / RELEASE).exists()


def test_failed_default_deploy_leaves_the_script_on_the_host(host):
    _, _, env = host
    _stub(Path(env["PATH"].split(os.pathsep)[0]) / "id", "echo 1000\n")
    result = _deploy({**env, "BUNDLE": "0"})
    assert result.returncode != 0
    assert (Path(env["HOST_TMP"]) / RELEASE).exists()


def test_corrupt_release_changes_nothing(host):
    tmp_path, remote, env = host
    bundle = _write_bundle(tmp_path, env)
    lines = bundle.read_text().splitlines(keepends=True)
    start = next(i for i, line in enumerate(lines) if line.rstrip().endswith("<<'COURTVISION_PAYLOAD'"))
    line = lines[start + 2]
    lines[start + 2] = ("B" if line[0] == "A" else "A") + line[1:]
    bundle.write_text("".join(lines))

    result = _run(bundle, env, "file")
    assert result.returncode != 0
    assert "checksum mismatch" in result.stderr
    assert (remote / "app.py").read_text() == "old code"
    assert (remote / "old-module" / "gone.py").exists()
    assert "install" not in Path(env["CALL_LOG"]).read_text()


@pytest.mark.parametrize("problem,message", [
    ("not_root", "run as root"),
    ("no_unit", "no systemd unit named courtvision"),
    ("no_dir", "does not exist"),
])
def test_release_refuses_before_touching_the_host(host, problem, message):
    tmp_path, remote, env = host
    bundle = _write_bundle(tmp_path, env)
    bin_dir = Path(env["PATH"].split(os.pathsep)[0])
    if problem == "not_root":
        _stub(bin_dir / "id", "echo 1000\n")
    elif problem == "no_unit":
        _stub(bin_dir / "systemctl", "exit 1\n")
    else:
        remote.rename(remote.with_name("elsewhere"))

    result = _run(bundle, env, "file")
    assert result.returncode != 0
    assert message in result.stderr
    if problem != "no_dir":
        assert (remote / "old-module" / "gone.py").exists()
