#!/usr/bin/env bash
# Starts postgres, MT5 bridge, backend and front end; restarts what crashes or stops answering. Ctrl+C stops all.
#
#   scripts/run-overnight.sh                 live mode against the FAKE bridge (default)
#   TF_MODE=replay scripts/run-overnight.sh  replay with the internal simulator, no bridge
#   TF_GO=yes scripts/run-overnight.sh       bridge under Wine against the MT5 demo account: only after the Boss says GO
#
# The default bridge runs on native Linux Python, which has no MetaTrader5 package, so it cannot reach a broker.
# This script never reads integrations/mt5-bridge/.env; the bridge loads it by itself.
set -uo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
mode="${TF_MODE:-live}"
[[ "$mode" == live || "$mode" == replay ]] || { echo "TF_MODE must be live or replay" >&2; exit 2; }
backend_port="${SERVER_PORT:-8791}"
front_port="${FRONT_PORT:-5173}"
bridge_port=8792
logs="$root/logs"
mkdir -p "$logs"

[[ -f .env ]] || { echo "missing .env (copy .env.example)" >&2; exit 1; }
go="${TF_GO:-}" # taken from the command line only: .env can never switch the real bridge on
# Value of one .env key (an already exported variable wins). Nothing else from .env reaches any process.
envval() { [[ -n "${!1:-}" ]] && { printf %s "${!1}"; return; }; (set +u; . "$root/.env" >/dev/null; printf %s "${!1}"); }

say() { echo "$(date -Is) $*" | tee -a "$logs/supervisor.log"; }
busy() { ss -ltn | grep -q "127.0.0.1\(\]\)\?:$1 "; }

for port in "$backend_port" "$front_port" $([[ $mode == live ]] && echo $bridge_port); do
  busy "$port" && { echo "port $port already in use: stop that process first" >&2; exit 1; }
done

docker compose up -d --wait postgres >>"$logs/postgres.log" 2>&1 || { say "postgres did not start"; exit 1; }
(cd backend && ./gradlew bootJar -q) >>"$logs/build.log" 2>&1 || { say "backend build failed, see logs/build.log"; exit 1; }
mkdir -p backend/run && cp backend/build/libs/*[!n].jar backend/run/app.jar

start_bridge() {
  cd "$root/integrations/mt5-bridge" || exit 1
  if [[ "$go" == yes ]]; then
    MT5_BRIDGE_FAKE=false WINEPREFIX="${WINEPREFIX:-$HOME/.wine-tf}" WINEDEBUG=-all exec wine 'C:\Python311\python.exe' server.py
  fi
  BRIDGE_TOKEN="$(envval BRIDGE_TOKEN)" MT5_BRIDGE_FAKE=true exec python3 -u server.py
}
start_backend() {
  local key value
  for key in POSTGRES_PASSWORD POSTGRES_PORT DB_URL DB_USER DB_PASSWORD BRIDGE_TOKEN TRADING_LIVE_FLOORS \
      ALLOWED_ORIGINS FIXTURES_DIR VAULT_DIR; do
    value="$(envval "$key")"
    [[ -n "$value" ]] && export "$key=$value"
  done
  export TRADING_MODE="$mode" SERVER_PORT="$backend_port"
  cd "$root/backend" && exec java -jar run/app.jar
}
start_front() { cd "$root/frontend" && exec npm run dev -- --host 127.0.0.1 --port "$front_port" --strictPort --bypass-lock; }

# any HTTP answer proves the bridge is up (without its token it answers 401)
ok_bridge() { curl -s -o /dev/null --max-time 5 "http://127.0.0.1:$bridge_port/health"; }
ok_backend() { curl -sf -o /dev/null --max-time 10 "http://127.0.0.1:$backend_port/api/v1/health"; }
ok_front() { curl -sf -o /dev/null --max-time 10 "http://127.0.0.1:$front_port/"; }

# supervise NAME: restart on exit, or after 3 failed healthchecks in a row (after a 90 s start-up window)
supervise() {
  local name="$1" child="" failures=0 started=0
  trap '[[ -n "$child" ]] && kill -- "-$child" 2>/dev/null; exit 0' TERM INT
  while true; do
    if [[ -z "$child" ]] || ! kill -0 "$child" 2>/dev/null; then
      [[ -n "$child" ]] && { say "$name exited, restarting in 5 s"; sleep 5; }
      set -m; "start_$name" >>"$logs/$name.log" 2>&1 & child=$!; set +m
      started=$SECONDS; failures=0
      say "$name started (pid $child)"
    fi
    sleep 10 & wait $!
    if (( SECONDS - started > 90 )); then
      if "ok_$name"; then failures=0; else failures=$((failures + 1)); fi
      if (( failures >= 3 )); then
        say "$name unhealthy, killing"
        kill -- "-$child" 2>/dev/null; sleep 5; kill -9 -- "-$child" 2>/dev/null
        failures=0
      fi
    fi
  done
}

echo $$ >"$logs/supervisor.pid"
pids=()
[[ $mode == live ]] && { supervise bridge & pids+=($!); }
supervise backend & pids+=($!)
supervise front & pids+=($!)
trap 'say "stopping"; kill "${pids[@]}" 2>/dev/null; wait; exit 0' TERM INT
say "mode=$mode bridge=$([[ $mode != live ]] && echo none || { [[ "$go" == yes ]] && echo DEMO || echo FAKE; }); logs in $logs"
wait
