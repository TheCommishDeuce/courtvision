#!/usr/bin/env bash
#
# Weekly data refresh, run by cron on the CourtVision host:
# scrape ranked players, rebuild the database, swap it in.
#
#   run_weekly_tasks.sh                  scrape every ranked player, rebuild, swap
#   run_weekly_tasks.sh --events         scrape new tournament pages instead (minutes, not hours)
#   run_weekly_tasks.sh --skip-scrape    rebuild and swap from the parquets on disk
#   run_weekly_tasks.sh --accept-shrink  swap even if the new database lost matches
#
# The database is built in a staging file and renamed over the live one, because
# DuckDB lets no other process open a file that is being written: the site keeps
# serving the old data until the new file is complete. Any failure leaves the
# live database as it was. An interrupted scrape resumes if rerun within a day.
#
# Ships with each release: a deploy deletes files here that it does not ship.
# Logs: data/logs/weekly-<start>.log
set -euo pipefail

# Everything runs inside main(), which bash parses whole before running: a
# deploy may overwrite this file while a scrape is in progress.
main() {
    cd "$(dirname "${BASH_SOURCE[0]}")"
    local python=venv/bin/python
    local live=data/tennis.duckdb next=data/tennis.next.duckdb prev=data/tennis.prev.duckdb
    local base_url="${BASE_URL:-http://127.0.0.1:8010}"
    # Parquets per tour that must be fresh before a reload; a normal run writes
    # thousands, so fewer means the rankings page or the site itself failed.
    local min_fresh="${MIN_FRESH:-100}"

    local scrape=1 mode=incremental accept_shrink=0 arg
    for arg in "$@"; do
        case "$arg" in
            --events)        mode=events ;;
            --skip-scrape)   scrape=0 ;;
            --accept-shrink) accept_shrink=1 ;;
            -h|--help)       sed -n '3,17p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; return 0 ;;
            *) echo "Unknown option: $arg" >&2; return 2 ;;
        esac
    done

    mkdir -p data/logs
    exec > >(tee -a "data/logs/weekly-$(date +%Y%m%d-%H%M%S).log") 2>&1
    find data/logs -name 'weekly-*.log' -mtime +90 -delete

    export TQDM_DISABLE=1   # no progress bars in the log

    exec 9> data/weekly.lock
    flock -n 9 || fail "another refresh is still running"

    log "Checking inputs"
    [ -x "$python" ] || fail "$PWD/$python is missing"
    local tour file
    for file in atp_players_cleaned.csv wta_players_cleaned.csv; do
        [ -s "data/reference/$file" ] || fail "data/reference/$file is missing"
    done
    # The rebuild uses only these files, and a scrape refreshes only players
    # ranked today: without the history the new database would lose the rest.
    for tour in atp wta; do
        [ -n "$(find "data/parquet/$tour" -name '*.parquet' -print -quit 2>/dev/null)" ] \
            || fail "data/parquet/$tour has no player files; copy them from the previous host"
    done

    if [ "$scrape" -eq 1 ] && [ "$mode" = events ]; then
        # Fails by itself when it is blocked or can read no tournament page.
        log "Scraping new tournaments"
        "$python" run_scraper.py --mode events || fail "the scraper failed"
    elif [ "$scrape" -eq 1 ]; then
        log "Scraping ranked players"
        "$python" run_scraper.py --mode incremental || fail "the scraper failed"
        local fresh
        for tour in atp wta; do
            fresh="$(find "data/parquet/$tour" -name '*.parquet' -mtime -2 | wc -l)"
            log "$tour: $fresh player files written in the last two days"
            [ "$fresh" -ge "$min_fresh" ] || fail "only $fresh fresh $tour player files (expected $min_fresh or more)"
        done
    fi

    log "Building the new database"
    rm -f "$next" "$next.wal"
    "$python" run_pipeline.py --db "$next" || fail "the pipeline failed"

    log "Comparing it with the live database"
    "$python" - "$live" "$next" "$accept_shrink" <<'PY' || fail "the new database was not swapped in; it is at $PWD/$next"
import os, sys
import duckdb

live, new, accept_shrink = sys.argv[1], sys.argv[2], sys.argv[3] == "1"

def counts(path):
    con = duckdb.connect(path, read_only=True)
    try:
        return dict(con.execute("SELECT tour, count(*) FROM matches_main GROUP BY tour").fetchall())
    finally:
        con.close()

before, after = counts(live) if os.path.exists(live) else {}, counts(new)
ok = True
for tour, name in (("M", "ATP"), ("F", "WTA")):
    old, now = before.get(tour, 0), after.get(tour, 0)
    print(f"{name}: {old:,} -> {now:,} matches", flush=True)
    if now == 0:
        print(f"{name} has no matches.")
        ok = False
    elif now < old * 0.99 and not accept_shrink:
        print(f"{name} lost more than 1% of its matches. If that is expected "
              "(e.g. better deduplication), rerun with --skip-scrape --accept-shrink.")
        ok = False
sys.exit(not ok)
PY

    log "Swapping it in"
    if [ -e "$live" ]; then ln -f "$live" "$prev"; fi
    mv -f "$next" "$live"
    rm -f "$live.wal"   # a leftover log would belong to the replaced file

    # The API opens the file per request, so it needs no restart.
    if ! curl --fail --silent --show-error --max-time 60 --retry 3 --retry-all-errors \
            -H 'X-CourtVision-Client: dashboard' -H 'Sec-Fetch-Site: same-origin' \
            "$base_url/api/meta/stats" | grep total_matches >/dev/null; then
        if [ -e "$prev" ]; then
            mv -f "$prev" "$live"
            fail "the API does not answer with the new database; the previous one is back"
        fi
        fail "the API does not answer with the new database"
    fi
    log "Done. The previous database is $PWD/$prev"
}

log()  { printf '%s ==> %s\n' "$(date '+%F %T')" "$1"; }
fail() { log "FAILED: $1" >&2; exit 1; }

main "$@"; exit
