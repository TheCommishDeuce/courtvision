#!/usr/bin/env bash
#
# Server side of a CourtVision deploy: install dependencies, restart the
# service, and smoke-test it. Runs on the host, from a release already synced
# into REMOTE_DIR. deploy.sh calls it over SSH, or a release bundle
# (deploy.sh --bundle) calls it after unpacking.
#
#   install.sh REMOTE_DIR SERVICE_NAME PYTHON_BIN HEALTH_URL BASE_URL
set -euo pipefail
REMOTE_DIR="$1"; SERVICE_NAME="$2"; PYTHON_BIN="$3"; HEALTH_URL="$4"; BASE_URL="$5"

cd "$REMOTE_DIR"
if [ ! -x venv/bin/python ]; then
    "$PYTHON_BIN" -m venv venv
fi
# --- Dependencies -----------------------------------------------------------
# A venv made by uv has no pip: install with uv when it is there, otherwise
# bootstrap pip into the venv.
# Non-interactive SSH sessions often lack ~/.local/bin on PATH, so look there too.
UV_PATHS="${UV_PATHS-/root/.local/bin/uv /root/.cargo/bin/uv /usr/local/bin/uv}"
find_uv() {
    command -v uv && return
    for candidate in $UV_PATHS; do
        [ -x "$candidate" ] && { echo "$candidate"; return; }
    done
    return 1
}
if venv/bin/python -m pip --version >/dev/null 2>&1; then
    venv/bin/python -m pip install --upgrade pip
    venv/bin/python -m pip install -r requirements.txt
elif UV="$(find_uv)"; then
    echo "venv has no pip; installing with $UV"
    "$UV" pip install --python venv/bin/python -r requirements.txt
elif venv/bin/python -m ensurepip --upgrade; then
    venv/bin/python -m pip install --upgrade pip
    venv/bin/python -m pip install -r requirements.txt
else
    echo "venv/bin/python has no pip, uv was not found, and ensurepip failed." >&2
    echo "Install uv, or recreate the venv: rm -rf $REMOTE_DIR/venv (the next deploy rebuilds it)." >&2
    exit 1
fi
# --- end dependencies ---

systemctl restart "$SERVICE_NAME"

# --- Liveness -------------------------------------------------------------
ready=0
for _ in $(seq 1 30); do
    if curl --fail --silent "$HEALTH_URL" >/dev/null; then ready=1; break; fi
    sleep 1
done
if [ "$ready" -ne 1 ]; then
    echo 'Service did not become ready within 30 seconds.' >&2
    systemctl --no-pager --full status "$SERVICE_NAME" >&2 || true
    journalctl -u "$SERVICE_NAME" -n 100 --no-pager >&2 || true
    exit 1
fi

# --- Smoke tests ----------------------------------------------------------
# The dashboard API is gated: it needs the client header plus a browser-ish
# source, which is what these two headers stand in for.
GATE=(-H 'X-CourtVision-Client: dashboard' -H 'Sec-Fetch-Site: same-origin')
fail() { echo "SMOKE FAIL: $1" >&2; journalctl -u "$SERVICE_NAME" -n 60 --no-pager >&2 || true; exit 1; }

# 1. The SPA is actually being served (i.e. frontend/dist landed).
curl --fail --silent "$BASE_URL/" | grep -q '<div id="root">' \
    || fail 'the SPA index was not served — check frontend/dist synced'

# 2. A core data endpoint answers.
curl --fail --silent "${GATE[@]}" "$BASE_URL/api/meta/stats" | grep -q 'total_matches' \
    || fail '/api/meta/stats did not return data'

# 3. The ad-hoc SQL endpoint is live...
curl --fail --silent "${GATE[@]}" "$BASE_URL/api/query/schema" | grep -q 'matches_main' \
    || fail '/api/query/schema did not list the exposed relations'

# 4. ...runs a SELECT...
curl --fail --silent "${GATE[@]}" -H 'Content-Type: application/json' \
    -d '{"sql":"SELECT 1 AS ok","limit":1}' "$BASE_URL/api/query" | grep -q '"ok"' \
    || fail '/api/query could not run a trivial SELECT'

# 5. ...and still refuses anything that is not one. A 400 here is the pass
#    condition: if this ever returns 2xx in production, stop the deploy.
code=$(curl --silent --output /dev/null --write-out '%{http_code}' "${GATE[@]}" \
    -H 'Content-Type: application/json' \
    -d '{"sql":"DROP TABLE players"}' "$BASE_URL/api/query")
[ "$code" = "400" ] || fail "/api/query accepted a non-SELECT statement (HTTP $code)"

echo 'Smoke tests passed.'
systemctl --no-pager --full status "$SERVICE_NAME"
