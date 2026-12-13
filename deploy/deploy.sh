#!/usr/bin/env bash
#
# Ship the committed HEAD of main to the CourtVision host.
#
#   deploy/deploy.sh              build, verify, deploy over SSH, smoke-test
#   deploy/deploy.sh --bundle     build, verify, write one self-contained release
#                                 script to run on the host yourself:
#                                   ssh root@192.168.1.121 'bash -s' < courtvision-release-<sha>.sh
#   deploy/deploy.sh --dry-run    everything local, stop before touching remote
#   deploy/deploy.sh --skip-checks  skip the local preflight (CI already ran it)
#
# Only committed, pushed code is deployed: the working tree is never the source.
# Server-owned state (.env, data/, venv/) survives every deploy.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REMOTE_HOST="${REMOTE_HOST:-root@192.168.1.121}"
REMOTE_DIR="${REMOTE_DIR:-/opt/courtvision}"
SERVICE_NAME="${SERVICE_NAME:-courtvision}"
PYTHON_BIN="${PYTHON_BIN:-python3.12}"
BASE_URL="${BASE_URL:-http://127.0.0.1:8010}"
HEALTH_URL="${HEALTH_URL:-$BASE_URL/api/health}"

BUNDLE_DIR="${BUNDLE_DIR:-$ROOT}"

DRY_RUN=0
SKIP_CHECKS=0
BUNDLE=0
for arg in "$@"; do
    case "$arg" in
        --dry-run)     DRY_RUN=1 ;;
        --skip-checks) SKIP_CHECKS=1 ;;
        --bundle)      BUNDLE=1 ;;
        -h|--help)     sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) echo "Unknown option: $arg" >&2; exit 2 ;;
    esac
done

step() { printf '\n\033[1m==> %s\033[0m\n' "$1"; }

# ── Release must be committed, pushed, and on main ──────────────────────────

step "Checking the release is committed and pushed"
cd "$ROOT"
if [ "$(git branch --show-current)" != "main" ]; then
    echo "Deployment requires the main branch." >&2
    exit 1
fi
if [ -n "$(git status --porcelain)" ]; then
    echo "Deployment requires a clean working tree. Commit or stash first." >&2
    git status --short >&2
    exit 1
fi

git fetch --quiet origin main
if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
    echo "Local main must exactly match origin/main. Push (or pull) first." >&2
    exit 1
fi
echo "Deploying $(git rev-parse --short HEAD) — $(git log -1 --pretty=%s)"

# ── Preflight: the same gates CI runs, before we build anything ─────────────

if [ "$SKIP_CHECKS" -eq 1 ]; then
    step "Skipping preflight checks (--skip-checks)"
else
    step "Running backend tests"
    # Prefer the project dependencies, not an unrelated system Python install.
    # PYTHON overrides local checks; PYTHON_BIN above is only for the remote venv.
    LOCAL_PYTHON="${PYTHON:-$ROOT/.venv/bin/python}"
    if [ -z "${PYTHON:-}" ] && [ ! -x "$LOCAL_PYTHON" ]; then
        LOCAL_PYTHON=python3
    fi
    "$LOCAL_PYTHON" -c 'import sys, duckdb; print(f"Python: {sys.executable}"); print(f"DuckDB: {duckdb.__version__}")'
    "$LOCAL_PYTHON" -m pytest -q

    step "Typechecking, linting and testing the frontend"
    (
        cd "$ROOT/frontend"
        npm ci --ignore-scripts --no-audit --no-fund
        npx tsc -b
        npm run lint -- --max-warnings=0
        npm test
    )
fi

# ── Build ───────────────────────────────────────────────────────────────────

step "Building the frontend"
(
    cd "$ROOT/frontend"
    [ "$SKIP_CHECKS" -eq 1 ] && npm ci --ignore-scripts --no-audit --no-fund
    npm run build
)

# The API serves frontend/dist when it exists; shipping an empty one would
# silently produce a blank site.
if [ ! -s "$ROOT/frontend/dist/index.html" ]; then
    echo "frontend/dist/index.html is missing or empty — the build did not produce a site." >&2
    exit 1
fi
if [ -z "$(ls -A "$ROOT/frontend/dist/assets" 2>/dev/null)" ]; then
    echo "frontend/dist/assets is empty — the build did not emit any bundles." >&2
    exit 1
fi

# ── Stage: committed tree + the build output, nothing else ─────────────────

step "Staging the release"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE" "$STAGE.tar.gz"' EXIT
git archive HEAD | tar -x -C "$STAGE"
mkdir -p "$STAGE/frontend"
cp -R "$ROOT/frontend/dist" "$STAGE/frontend/dist"
echo "Staged $(find "$STAGE" -type f | wc -l | tr -d ' ') files."

if [ "$DRY_RUN" -eq 1 ]; then
    step "Dry run complete — nothing was sent to ${REMOTE_HOST}"
    echo "Release verified and staged at $STAGE (removed on exit)."
    exit 0
fi

# ── Bundle: one script that unpacks and installs the release on the host ───
#
# For a host this machine cannot SSH into: the operator pipes the script into
# `bash -s` over their own SSH session. Everything runs inside main(), which
# bash parses whole before running, so nothing it starts can read the rest of
# the script from stdin.

if [ "$BUNDLE" -eq 1 ]; then
    step "Writing the release bundle"
    SHA="$(git rev-parse --short HEAD)"
    BUNDLE_FILE="$BUNDLE_DIR/courtvision-release-$SHA.sh"
    tar -czf "$STAGE.tar.gz" -C "$STAGE" .
    {
        printf '#!/usr/bin/env bash\n'
        printf '# CourtVision release %s — %s\n' "$SHA" "$(git log -1 --pretty=%s)"
        printf "# Run on the host as root:  ssh root@HOST 'bash -s' < %s\n" "$(basename "$BUNDLE_FILE")"
        printf 'set -euo pipefail\n'
        printf 'main() {\n'
        printf 'RELEASE=%q\n' "$SHA"
        printf 'REMOTE_DIR=%q; SERVICE_NAME=%q; PYTHON_BIN=%q; HEALTH_URL=%q; BASE_URL=%q\n' \
            "$REMOTE_DIR" "$SERVICE_NAME" "$PYTHON_BIN" "$HEALTH_URL" "$BASE_URL"
        printf 'PAYLOAD_SHA256=%q\n' "$(sha256sum "$STAGE.tar.gz" | cut -d' ' -f1)"
        cat <<'HEADER'
fail() { echo "courtvision deploy: $1" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || fail "run as root (it restarts $SERVICE_NAME and owns $REMOTE_DIR)"
for tool in rsync tar base64 sha256sum curl systemctl; do
    command -v "$tool" >/dev/null || fail "$tool is not installed"
done
[ -d "$REMOTE_DIR" ] || fail "$REMOTE_DIR does not exist on $(hostname)"
systemctl cat "$SERVICE_NAME" >/dev/null 2>&1 || fail "no systemd unit named $SERVICE_NAME on $(hostname)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
base64 -d > "$WORK/release.tar.gz" <<'COURTVISION_PAYLOAD'
HEADER
        base64 -w 76 "$STAGE.tar.gz"
        cat <<'FOOTER'
COURTVISION_PAYLOAD
echo "$PAYLOAD_SHA256  $WORK/release.tar.gz" | sha256sum --check --quiet \
    || fail "payload is corrupt (checksum mismatch)"
mkdir "$WORK/release"
tar -xzf "$WORK/release.tar.gz" -C "$WORK/release"

echo "==> Syncing release $RELEASE into $REMOTE_DIR on $(hostname)"
# Production secrets and data are server-owned and must survive every deploy.
rsync -a --delete \
    --exclude ".env" \
    --exclude "data/" \
    --exclude "venv/" \
    "$WORK/release/" "$REMOTE_DIR/"

echo "==> Installing dependencies and restarting $SERVICE_NAME"
bash "$REMOTE_DIR/deploy/install.sh" "$REMOTE_DIR" "$SERVICE_NAME" "$PYTHON_BIN" "$HEALTH_URL" "$BASE_URL"
echo "==> Release $RELEASE is live"
}
main "$@" < /dev/null
FOOTER
    } > "$BUNDLE_FILE"
    rm -f "$STAGE.tar.gz"
    chmod +x "$BUNDLE_FILE"

    step "Release bundle ready"
    echo "$BUNDLE_FILE ($(du -h "$BUNDLE_FILE" | cut -f1))"
    echo
    echo "Deploy it with:"
    printf "    ssh %s 'bash -s' < %q\n" "$REMOTE_HOST" "$BUNDLE_FILE"
    exit 0
fi

# ── Sync ────────────────────────────────────────────────────────────────────

step "Syncing to ${REMOTE_HOST}:${REMOTE_DIR}"
# Production secrets and data are server-owned and must survive every deploy.
rsync -az --delete \
    --exclude ".env" \
    --exclude "data/" \
    --exclude "venv/" \
    "$STAGE/" "${REMOTE_HOST}:${REMOTE_DIR}/"

# ── Install, restart, verify (deploy/install.sh, from the release) ─────────

step "Installing dependencies and restarting ${SERVICE_NAME}"
ssh "$REMOTE_HOST" bash -s -- \
    "$REMOTE_DIR" "$SERVICE_NAME" "$PYTHON_BIN" "$HEALTH_URL" "$BASE_URL" < "$STAGE/deploy/install.sh"

step "Deployment complete"
