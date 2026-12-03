#!/usr/bin/env bash
# Checks which bridge the backend may accept in each path of run-overnight.sh. Starts nothing.
set -uo pipefail
cd "$(dirname "$0")/.."
run=scripts/run-overnight.sh
failed=0
expect() { # NAME EXPECTED-OUTPUT ENV...
  local name="$1" want="$2" got
  shift 2
  got="$(env -u TF_GO -u TF_MODE -u TRADING_BRIDGE_ALLOW_FAKE BRIDGE_TOKEN=test-token-0123456789012345678901234567 "$@" "$run" --check 2>/dev/null)"
  [[ "$got" == "$want" ]] && echo "ok   $name" || { echo "FAIL $name: got '$got', want '$want'"; failed=1; }
}
expect "fake run accepts the fake bridge" "mode=live allow_fake=true"
expect "TF_GO refuses the fake bridge" "mode=live allow_fake=false" TF_GO=yes
expect "TF_GO beats an inherited allow-fake" "mode=live allow_fake=false" TF_GO=yes TRADING_BRIDGE_ALLOW_FAKE=true
expect "any other TF_GO value starts nothing" "" TF_GO=no
exit $failed
