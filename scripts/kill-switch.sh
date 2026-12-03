#!/usr/bin/env bash
# Global pause of new orders: kill-switch.sh [pause|resume] [reason]
set -euo pipefail
action="${1:-pause}"
[[ "$action" == pause || "$action" == resume ]] || { echo "usage: $0 [pause|resume] [reason]" >&2; exit 2; }
reason="$(printf '%s' "${2:-kill switch (CLI)}" | tr -cd '[:alnum:] .,:()_-' | cut -c1-200)"
port="${SERVER_PORT:-8791}"
if ! curl --silent --show-error --fail --max-time 10 -o /dev/null -X POST \
    -H 'Content-Type: application/json' -H "Idempotency-Key: cli-$action-$(date +%s%N)-$$" \
    -d "{\"reason\":\"$reason\"}" "http://127.0.0.1:$port/api/v1/trading/$action"; then
  echo "FAILED: backend on port $port did not confirm '$action'. Stop everything with: pkill -f run-overnight.sh" >&2
  exit 1
fi
echo "OK: trading $action confirmed."
