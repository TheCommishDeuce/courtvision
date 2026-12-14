#!/usr/bin/env bash
#
# Ship the committed HEAD of main to the CourtVision host.
#
#   deploy/deploy.sh              build, verify, scp the release to the host, run it
#   deploy/deploy.sh --bundle     build, verify, write the release script to copy
#                                 and run on the host yourself:
#                                   scp courtvision-release-<sha>.sh root@192.168.1.121:/tmp/
#                                   ssh root@192.168.1.121 'bash /tmp/courtvision-release-<sha>.sh'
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
trap 'rm -rf "$STAGE" "$STAGE.tar.gz" "$STAGE.out"' EXIT
git archive HEAD | tar -x -C "$STAGE"
mkdir -p "$STAGE/frontend"
cp -R "$ROOT/frontend/dist" "$STAGE/frontend/dist"
echo "Staged $(find "$STAGE" -type f | wc -l | tr -d ' ') files."

if [ "$DRY_RUN" -eq 1 ]; then
    step "Dry run complete — nothing was sent to ${REMOTE_HOST}"
    echo "Release verified and staged at $STAGE (removed on exit)."
    exit 0
fi

# ── Release script: the release plus the steps that install it ─────────────
#
# One file carries the staged release as a checksummed payload. It is copied
# to the host with scp and run there as root, by this script or by the
# operator (--bundle). Everything runs inside main(), which bash parses whole
# before running, so it also works piped into `ssh HOST 'bash -s'`.

step "Writing the release script"
SHA="$(git rev-parse --short HEAD)"
if [ "$BUNDLE" -eq 1 ]; then
    OUT_DIR="$BUNDLE_DIR"
else
    OUT_DIR="$STAGE.out"
    mkdir -p "$OUT_DIR"
fi
BUNDLE_NAME="courtvision-release-$SHA.sh"
BUNDLE_FILE="$OUT_DIR/$BUNDLE_NAME"
tar -czf "$STAGE.tar.gz" -C "$STAGE" .
{
    printf '#!/usr/bin/env bash\n'
    printf '# CourtVision release %s — %s\n' "$SHA" "$(git log -1 --pretty=%s)"
    printf '# Run on the host as root:\n'
    printf '#   scp %s root@HOST:/tmp/\n' "$BUNDLE_NAME"
    printf "#   ssh root@HOST 'bash /tmp/%s'\n" "$BUNDLE_NAME"
    printf 'set -euo pipefail\n'
    printf 'main() {\n'
    printf 'RELEASE=%q\n' "$SHA"
    printf 'REMOTE_DIR=%q; SERVICE_NAME=%q; PYTHON_BIN=%q; HEALTH_URL=%q; BASE_URL=%q\n' \
        "$REMOTE_DIR" "$SERVICE_NAME" "$PYTHON_BIN" "$HEALTH_URL" "$BASE_URL"
    printf 'PAYLOAD_SHA256=%q\n' "$(sha256sum "$STAGE.tar.gz" | cut -d' ' -f1)"
    cat <<'HEADER'
fail() { echo "courtvision deploy: $1" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || fail "run as root (it restarts $SERVICE_NAME and owns $REMOTE_DIR)"
for tool in tar base64 sha256sum find sort comm cp curl systemctl; do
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

echo "==> Copying release $RELEASE into $REMOTE_DIR on $(hostname)"
# Production secrets and data are server-owned: .env, data/ and venv/ are
# never copied over and never deleted.
rm -rf "$WORK/release/.env" "$WORK/release/data" "$WORK/release/venv"
list() { (cd "$1" && find . -mindepth 1 \( -path ./.env -o -path ./data -o -path ./venv \) -prune -o -print | LC_ALL=C sort); }
list "$WORK/release" > "$WORK/release.list"
cp -a "$WORK/release/." "$REMOTE_DIR/"
# Then remove what an earlier release left behind that this one does not ship.
list "$REMOTE_DIR" > "$WORK/installed.list"
LC_ALL=C comm -13 "$WORK/release.list" "$WORK/installed.list" | while IFS= read -r stale; do
    rm -rf -- "${REMOTE_DIR:?}/$stale"
done

echo "==> Installing dependencies and restarting $SERVICE_NAME"
bash "$REMOTE_DIR/deploy/install.sh" "$REMOTE_DIR" "$SERVICE_NAME" "$PYTHON_BIN" "$HEALTH_URL" "$BASE_URL"
echo "==> Release $RELEASE is live"
}
main "$@" < /dev/null
FOOTER
} > "$BUNDLE_FILE"
rm -f "$STAGE.tar.gz"
chmod +x "$BUNDLE_FILE"

REMOTE_FILE="/tmp/$BUNDLE_NAME"
if [ "$BUNDLE" -eq 1 ]; then
    step "Release script ready"
    echo "$BUNDLE_FILE ($(du -h "$BUNDLE_FILE" | cut -f1))"
    echo
    echo "Deploy it with:"
    printf "    scp %q %s:/tmp/ && ssh %s 'bash %s && rm %s'\n" \
        "$BUNDLE_FILE" "$REMOTE_HOST" "$REMOTE_HOST" "$REMOTE_FILE" "$REMOTE_FILE"
    exit 0
fi

# ── Copy and run ────────────────────────────────────────────────────────────

step "Copying the release to ${REMOTE_HOST}:${REMOTE_FILE}"
scp -q "$BUNDLE_FILE" "${REMOTE_HOST}:${REMOTE_FILE}"

step "Installing on ${REMOTE_HOST} and restarting ${SERVICE_NAME}"
# On failure the script stays in /tmp on the host, to rerun or inspect.
ssh "$REMOTE_HOST" "bash $REMOTE_FILE && rm $REMOTE_FILE"

step "Deployment complete"
