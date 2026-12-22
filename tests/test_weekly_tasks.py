"""run_weekly_tasks.sh, the cron job on the host, run from a fake install.

The scraper, the pipeline and `curl` are stubbed: no network, no real data.
"""
from __future__ import annotations

import fcntl
import os
from pathlib import Path
import shutil
import subprocess
import sys

import duckdb
import pytest


SCRIPT = Path(__file__).resolve().parents[1] / "run_weekly_tasks.sh"

# Stands in for venv/bin/python: fakes the two entry points, and runs
# everything else (the match-count comparison) for real.
PYTHON_STUB = f"""#!/bin/sh
case "$1" in
run_scraper.py)
    echo "$*" >> calls.log
    [ -z "$SCRAPE_FAILS" ] || exit 1
    for tour in $SCRAPED_TOURS; do touch data/parquet/$tour/one.parquet data/parquet/$tour/two.parquet; done ;;
run_pipeline.py)
    echo "$*" >> calls.log
    [ -z "$PIPELINE_FAILS" ] || exit 1
    cp built.duckdb "$3" ;;
*) exec {sys.executable} "$@" ;;
esac
"""


def _write_db(path: Path, atp: int, wta: int) -> None:
    con = duckdb.connect(str(path))
    con.execute("CREATE TABLE matches_main (tour VARCHAR)")
    con.execute("INSERT INTO matches_main SELECT 'M' FROM range(?)", [atp])
    con.execute("INSERT INTO matches_main SELECT 'F' FROM range(?)", [wta])
    con.close()


def _counts(path: Path) -> tuple[int, int]:
    con = duckdb.connect(str(path), read_only=True)
    try:
        return con.execute(
            "SELECT count(*) FILTER (tour = 'M'), count(*) FILTER (tour = 'F') FROM matches_main"
        ).fetchone()
    finally:
        con.close()


class Host:
    def __init__(self, root: Path, bin_dir: Path) -> None:
        self.root = root
        self.live = root / "data" / "tennis.duckdb"
        self.env = {
            "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
            "SCRAPED_TOURS": "atp wta",
            "MIN_FRESH": "2",
        }

    def run(self, *args: str, **env: str) -> subprocess.CompletedProcess:
        # From another directory, as cron does.
        return subprocess.run(
            [str(self.root / SCRIPT.name), *args], cwd="/", env={**self.env, **env},
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=60,
        )

    def calls(self) -> list[str]:
        log = self.root / "calls.log"
        return log.read_text().splitlines() if log.exists() else []


@pytest.fixture()
def host(tmp_path: Path) -> Host:
    root = tmp_path / "opt courtvision"
    for tour in ("atp", "wta"):
        (root / "data" / "parquet" / tour).mkdir(parents=True)
        old = root / "data" / "parquet" / tour / "retired.parquet"
        old.touch()
        os.utime(old, (0, 0))
    (root / "data" / "reference").mkdir()
    for name in ("atp_players_cleaned.csv", "wta_players_cleaned.csv"):
        (root / "data" / "reference" / name).write_text("name\n")
    (root / "venv" / "bin").mkdir(parents=True)
    stub = root / "venv" / "bin" / "python"
    stub.write_text(PYTHON_STUB)
    stub.chmod(0o755)
    shutil.copy(SCRIPT, root)
    _write_db(root / "data" / "tennis.duckdb", 1000, 1000)
    _write_db(root / "built.duckdb", 1010, 1005)

    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    curl = bin_dir / "curl"
    curl.write_text('#!/bin/sh\n[ -z "$API_DOWN" ] || exit 22\necho \'{"total_matches":1}\'\n')
    curl.chmod(0o755)
    return Host(root, bin_dir)


def test_script_is_executable_because_cron_runs_it_directly() -> None:
    assert os.access(SCRIPT, os.X_OK)


def test_refresh_scrapes_rebuilds_and_swaps(host: Host) -> None:
    result = host.run()
    assert result.returncode == 0, result.stdout
    assert host.calls() == ["run_scraper.py --mode incremental", "run_pipeline.py --db data/tennis.next.duckdb"]
    assert _counts(host.live) == (1010, 1005)
    assert _counts(host.root / "data" / "tennis.prev.duckdb") == (1000, 1000)
    assert not (host.root / "data" / "tennis.next.duckdb").exists()
    (log,) = (host.root / "data" / "logs").glob("weekly-*.log")
    assert "Done." in log.read_text()


def test_events_refresh_needs_no_fresh_player_files(host: Host) -> None:
    result = host.run("--events", SCRAPED_TOURS="")
    assert result.returncode == 0, result.stdout
    assert host.calls() == ["run_scraper.py --mode events", "run_pipeline.py --db data/tennis.next.duckdb"]
    assert _counts(host.live) == (1010, 1005)


def test_a_failed_events_scrape_leaves_the_live_database_as_it_was(host: Host) -> None:
    assert host.run("--events", SCRAPE_FAILS="1").returncode == 1
    assert _counts(host.live) == (1000, 1000)


def test_skip_scrape_only_rebuilds(host: Host) -> None:
    assert host.run("--skip-scrape").returncode == 0
    assert host.calls() == ["run_pipeline.py --db data/tennis.next.duckdb"]


@pytest.mark.parametrize("env, message", [
    ({"SCRAPE_FAILS": "1"}, "the scraper failed"),
    ({"SCRAPED_TOURS": "atp"}, "only 0 fresh wta player files"),
    ({"PIPELINE_FAILS": "1"}, "the pipeline failed"),
    ({"API_DOWN": "1"}, "the previous one is back"),
])
def test_failures_leave_the_live_database_as_it_was(host: Host, env: dict, message: str) -> None:
    result = host.run(**env)
    assert result.returncode == 1
    assert message in result.stdout
    assert _counts(host.live) == (1000, 1000)


def test_lost_matches_are_refused_unless_accepted(host: Host) -> None:
    (host.root / "built.duckdb").unlink()
    _write_db(host.root / "built.duckdb", 1010, 900)
    result = host.run("--skip-scrape")
    assert result.returncode == 1
    assert "WTA lost more than 1%" in result.stdout
    assert _counts(host.live) == (1000, 1000)

    assert host.run("--skip-scrape", "--accept-shrink").returncode == 0
    assert _counts(host.live) == (1010, 900)


def test_missing_history_is_refused_before_scraping(host: Host) -> None:
    (host.root / "data" / "parquet" / "wta" / "retired.parquet").unlink()
    result = host.run()
    assert result.returncode == 1
    assert "data/parquet/wta has no player files" in result.stdout
    assert host.calls() == []


def test_overlapping_runs_are_refused(host: Host) -> None:
    with open(host.root / "data" / "weekly.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        result = host.run()
    assert result.returncode == 1
    assert "still running" in result.stdout
    assert host.calls() == []
