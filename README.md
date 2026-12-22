# CourtVision

CourtVision is a public tennis statistics dashboard covering ATP and WTA match
history. It scrapes per-player data from
[Tennis Abstract](https://www.tennisabstract.com), cleans and enriches the data
into DuckDB, and renders an interactive React dashboard.

> All credit for the underlying match data goes to Jeff Sackmann
> ([tennis_atp](https://github.com/JeffSackmann/tennis_atp)) and Tennis Abstract.

## Features

- Player profiles with career, serve, return, ranking, milestone, and form data
- Head-to-head records with surface, level, and year filters
- Tournament recaps and draw-strength analysis
- Leaderboards, records, match superlatives, and relational match search
- Side-by-side player comparison

## Architecture

```text
React + TypeScript SPA (Vite)
        │  dashboard-only /api/* requests
FastAPI (uvicorn)
        │  read-only
DuckDB  data/tennis.duckdb
```

FastAPI is an internal data backend for the public dashboard, not a supported
external API. Dashboard requests carry a fixed client header and browser-source
metadata as a deterrent against casual direct access. This is not authentication
and must not be treated as a security boundary.

The offline data pipeline is decoupled from the web process:

```text
run_scraper.py  ──► data/parquet/{atp,wta,events}/*.parquet
run_pipeline.py ──► data/parquet/master/matches.parquet
                └─► data/tennis.duckdb
```

## Prerequisites

- Python 3.12+
- Node.js 20+ (CI uses Node.js 24)
- A populated `data/tennis.duckdb`

## Local setup

```bash
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
cd frontend && npm ci && cd ..
```

Build or refresh local data when needed:

```bash
.venv/bin/python run_scraper.py --mode incremental
.venv/bin/python run_pipeline.py
```

`--mode incremental` fetches every ranked player, which takes hours. `--mode events`
reads the pages of newly finished tournaments instead, then a limited number of
player pages for what those lack (double faults, a few serve counts).

Start both development servers:

```bash
./start.sh
```

The Vite dashboard runs at `http://localhost:5173` and proxies `/api` to the
FastAPI process on port 8000.

## Validation

```bash
.venv/bin/python -m pytest -q
.venv/bin/pip-audit -r requirements.txt

cd frontend
npm test
npm run lint -- --max-warnings=0
npm run build
npm run audit:prod
```

GitHub Actions runs the same backend tests, frontend tests, zero-warning lint,
production build, lock-file check, and production dependency audits. Configure
GitHub branch protection so these checks are required before merging to `main`.

## Python dependency lock

Direct dependency requirements live in `requirements.in`; `requirements.txt` is
the fully pinned file used by CI and deployment. Regenerate it with:

```bash
.venv/bin/pip-compile --strip-extras --output-file=requirements.txt requirements.in
```

## Production deployment

`deploy/deploy.sh` performs a manual code deployment. It requires:

- a clean local `main` branch;
- local `HEAD` to exactly match `origin/main`;
- passing required GitHub checks before merge.

The script builds the frontend and packs the committed files plus the build
into one release script, `courtvision-release-<sha>.sh`. It copies that to the
host's `/tmp` with `scp` and runs it there over `ssh`: the release script
copies itself into `/opt/courtvision` (removing files earlier releases left
behind), installs the pinned Python dependencies, restarts the existing
systemd service, waits for `/api/health`, and smoke-tests it (`deploy/install.sh`).

Local backend checks use `PYTHON` when explicitly set, otherwise the project's
`.venv/bin/python`, falling back to `python3` only when that virtualenv is absent.
The preflight prints the interpreter path and DuckDB version. Install the pinned
`requirements.txt` into the chosen environment; an unrelated system DuckDB can
fail tests even when the project environment passes. `PYTHON_BIN` configures
remote virtualenv creation and does not select the local test interpreter.

```bash
REMOTE_HOST=root@192.168.1.121 REMOTE_DIR=/opt/courtvision ./deploy/deploy.sh
```

When this machine cannot SSH into the host, `--bundle` runs the same checks and
build, writes the release script to the repo root (gitignored), and prints the
two commands to copy and run it yourself:

```bash
./deploy/deploy.sh --bundle
scp courtvision-release-<sha>.sh root@192.168.1.121:/tmp/
ssh root@192.168.1.121 'bash /tmp/courtvision-release-<sha>.sh && rm /tmp/courtvision-release-<sha>.sh'
```

Nothing on the host needs to be installed beyond `bash`, coreutils, `tar`,
`curl` and the service's Python. The release script refuses, changing nothing,
unless it runs as root and the unit, `/opt/courtvision` and its own checksum
check out. A failed run leaves the script in `/tmp` to rerun.

Production ownership rules:

- `/opt/courtvision/.env` is server-owned and is never deployed.
- `/opt/courtvision/data/` is server-owned and is never deployed or deleted.
- Root's crontab on the host owns the schedule; the job it runs,
  `/opt/courtvision/run_weekly_tasks.sh`, ships with each release (see below).
- Application deployment does not install or update the active systemd unit.
  `deploy/courtvision.service` is a bootstrap/reference file; copy changes into
  `/etc/systemd/system/` manually when intentionally updating the unit.

### Weekly data refresh

`run_weekly_tasks.sh` scrapes the ranked players, builds the new database in a
staging file, and renames it over `data/tennis.duckdb`. The site keeps serving
the old data until then and needs no restart. The old database stays live if
the scrape brings in almost nothing, the pipeline fails, or either tour would
lose more than 1% of its matches; if the API stops answering after the swap,
the previous file is put back. Logs are in `data/logs/`.

With `--events` it reads the pages of newly finished tournaments instead of every
ranked player. Matches read that way are stored only in `data/parquet/events`, so keep that directory too.

A host needs the full history in `data/parquet/atp` and `data/parquet/wta`, not
just `tennis.duckdb`: the rebuild reads only those files. Check a new host,
without scraping, with:

```bash
/opt/courtvision/run_weekly_tasks.sh --skip-scrape
```

Cloudflare should apply a managed challenge for roughly one minute after an IP
exceeds approximately 120 requests per minute to `/api/*`, with `/api/health`
excluded. This rule is configured and verified outside this repository.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `TENNIS_DB` | `data/tennis.duckdb` | DuckDB database path |
| `TENNIS_DB_THREADS` | `1` | DuckDB threads per request connection |
| `CORS_ORIGINS` | local Vite origins | Comma-separated development origins |
| `TENNIS_API_HOST` | `0.0.0.0` | Host used by `run_api.py` |
| `TENNIS_API_PORT` | `8000` | Port used by `run_api.py` |
| `TENNIS_API_RELOAD` | disabled | Enable reload for local development |

## Repository layout

```text
api/        FastAPI application and dashboard request gate
db/         DuckDB schema and parameterized query modules
pipeline/   Data cleaning, enrichment, deduplication, and loading
scraper/    Async Tennis Abstract scraper
frontend/   React and TypeScript dashboard
tests/      Backend query, route, and pipeline safety tests
deploy/     Manual deployment script and systemd reference unit
```

## Maintenance

See the [technical-debt register](docs/tech-debt.md) for verified findings,
completed fixes, preserved workflows, and acceptance criteria for the next
cleanup batches. It distinguishes reproduced bugs from risks that still need
measurement or a product decision.

## Data and licensing

Runtime data under `data/` is not committed. No project license has been
assigned. The displayed match data is derived from Tennis Abstract and Jeff
Sackmann's datasets; preserve the attribution above when running the dashboard.
