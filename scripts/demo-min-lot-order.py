#!/usr/bin/env python3
"""Boss-only one-minimum-lot open/close check; never retries UNKNOWN orders."""
import argparse
import json
import os
import stat
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from decimal import Decimal, ROUND_FLOOR
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
BRIDGE = "http://127.0.0.1:8792"


def token_value() -> str:
    if os.environ.get("BRIDGE_TOKEN"):
        return os.environ["BRIDGE_TOKEN"]
    path = ROOT / "integrations/mt5-bridge/.env"
    if path.is_symlink() or not path.is_file() or stat.S_IMODE(path.stat().st_mode) & 0o077:
        raise RuntimeError("bridge .env must exist with mode 600")
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip().startswith("BRIDGE_TOKEN="):
            value = line.split("=", 1)[1].strip().strip("'\"")
            if len(value) >= 32:
                return value
    raise RuntimeError("bridge token missing")


def request(path: str, token: str, body=None):
    data = None if body is None else json.dumps(body).encode()
    headers = {"X-Bridge-Token": token, "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(BRIDGE + path, data=data, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=12) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as exc:
        result = json.loads(exc.read() or b"{}")
        if exc.code == 409 and result.get("status") == "REJECTED":
            return result
        raise RuntimeError(f"bridge HTTP {exc.code}: {result.get('error', 'failed')}") from None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--symbol", required=True, choices=("BTCUSDm", "XAUUSDm", "EURUSDm", "US500m"))
    parser.add_argument("--confirm-demo-order", action="store_true")
    args = parser.parse_args()
    if os.environ.get("TF_GO") != "yes" or not args.confirm_demo_order:
        raise RuntimeError("requires TF_GO=yes and --confirm-demo-order after Boss GO")
    token = token_value()
    health = request("/health", token)
    account = request("/account", token)
    if (health.get("fake") is not False or health.get("accountMode") != "DEMO"
            or not health.get("connected") or not health.get("stateCertain")
            or not health.get("acceptingOrders") or account.get("accountMode") != "DEMO"
            or not account.get("connected") or not account.get("stateCertain")):
        raise RuntimeError("bridge is not verified DEMO and accepting orders")
    query = urllib.parse.urlencode({"symbol": args.symbol})
    spec = request("/symbols/info?" + query, token)
    quote = request("/quotes?" + query, token)
    bid, ask = Decimal(str(quote["bid"])), Decimal(str(quote["ask"]))
    point = Decimal(str(spec.get("point", "0")))
    if point <= 0:
        raise RuntimeError("symbol point unavailable")
    digits = int(spec.get("digits", 5))
    tick_distance = max(point * max(10, int(spec.get("tradeStopsLevel", 0)) + 2), bid * Decimal("0.001"))
    unit = Decimal(1).scaleb(-digits)
    stop = ((bid - tick_distance) / unit).to_integral_value(rounding=ROUND_FLOOR) * unit
    client_id = "boss-open-" + uuid.uuid4().hex[:20]
    opened = request("/orders", token, {"clientOrderId": client_id, "symbol": args.symbol, "side": "BUY",
                                         "volume": str(spec["volumeMin"]), "stopLoss": str(stop)})
    if opened.get("status") != "SENT":
        print("OPEN", opened.get("status"), opened.get("code", ""))
        raise RuntimeError("open not confirmed; do not retry; reconcile order id " + client_id)
    position = opened.get("positionId")
    if not position or not str(position).isdigit():
        raise RuntimeError("open fill missing position ticket; reconcile before proceeding")
    seen = False
    for _ in range(20):
        rows = request("/positions", token)
        if any(str(row.get("positionId")) == str(position) for row in rows):
            seen = True
            break
        time.sleep(0.25)
    if not seen:
        raise RuntimeError("open fill confirmed but position snapshot not updated; reconcile before closing")
    closed = request(f"/positions/{position}/close", token,
                     {"clientOrderId": "boss-close-" + uuid.uuid4().hex[:20]})
    if closed.get("status") != "SENT":
        print("OPEN SENT; CLOSE", closed.get("status", "UNKNOWN"))
        raise RuntimeError("close not confirmed; do not retry; reconcile position " + str(position))
    print("DEMO smoke complete; min volume; open and ticket-bound close confirmed")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(1)
