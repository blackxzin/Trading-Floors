"""Local-only MT5 bridge. Fake mode must be explicitly enabled; real mode reads .env only."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import argparse
from contextlib import contextmanager
import re
import sqlite3
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from urllib.parse import parse_qs, urlsplit


ROOT = Path(__file__).resolve().parent
HOST = "127.0.0.1"  # Never configurable.
PORT = 8792
MAX_BODY = 16 * 1024
ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
SYMBOL_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,32}$")


def load_dotenv(path: Path) -> None:
    """Load allowlisted bridge settings only; the MT5 password never enters Python."""
    if not path.is_file():
        raise RuntimeError("bridge .env missing")
    if os.name != "nt" and path.stat().st_mode & 0o077:
        raise RuntimeError("bridge .env permissions must be 600")
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        name, value = name.strip(), value.strip()
        if value[:1] == value[-1:] and value[:1] in ("'", '"'):
            value = value[1:-1]
        allowed = {
            "BRIDGE_TOKEN", "MT5_BRIDGE_FAKE", "MT5_LOGIN", "MT5_SERVER", "MT5_SYMBOLS",
            "MT5_FILES_DIR", "MAX_VOLUME", "MAX_OPEN_POSITIONS", "MAX_ORDERS_PER_HOUR",
            "MAX_DEVIATION", "BRIDGE_DB",
        }
        if name in allowed and name not in os.environ:
            os.environ[name] = value


@dataclass(frozen=True)
class Config:
    token: str
    fake: bool
    login: int
    server: str
    symbols: frozenset[str]
    max_volume: float
    max_positions: int
    max_orders_per_hour: int
    max_deviation: int
    db_path: Path
    files_dir: Path | None
    max_state_age_seconds: float = 3.0

    @staticmethod
    def from_env() -> "Config":
        token = os.environ.get("BRIDGE_TOKEN", "")
        fake = os.environ.get("MT5_BRIDGE_FAKE", "false").lower() == "true"
        if len(token) < 32 or "\r" in token or "\n" in token:
            raise RuntimeError("BRIDGE_TOKEN must contain at least 32 characters")
        login = 0
        server = ""
        files_dir = None
        if not fake:
            try:
                login = int(os.environ["MT5_LOGIN"])
                server = os.environ["MT5_SERVER"]
            except (KeyError, ValueError):
                raise RuntimeError("expected demo identity must be present in bridge .env") from None
            if login <= 0 or not server or "real" in server.casefold():
                raise RuntimeError("configured MT5 account is not an allowed demo server")
            raw_dir = os.environ.get("MT5_FILES_DIR", "")
            if not raw_dir:
                raise RuntimeError("MT5_FILES_DIR is required for the EA file bridge")
            raw_path = Path(raw_dir).expanduser()
            if raw_path.is_symlink():
                raise RuntimeError("MT5_FILES_DIR must not be a symlink")
            files_dir = raw_path.resolve()
            if not files_dir.is_dir():
                raise RuntimeError("MT5_FILES_DIR must be an existing directory")
        symbols = frozenset(filter(None, (s.strip() for s in os.environ.get("MT5_SYMBOLS", "BTCUSDm,XAUUSDm,EURUSDm,US500m").split(","))))
        if not symbols or any(not SYMBOL_PATTERN.fullmatch(s) for s in symbols):
            raise RuntimeError("invalid MT5_SYMBOLS allowlist")
        return Config(token, fake, login, server, symbols,
                      _positive_float("MAX_VOLUME", 0.14), _positive_int("MAX_OPEN_POSITIONS", 4),
                      _positive_int("MAX_ORDERS_PER_HOUR", 12), _positive_int("MAX_DEVIATION", 20),
                      Path(os.environ.get("BRIDGE_DB", str(ROOT / "bridge.sqlite3"))).resolve(), files_dir)


def _positive_int(name: str, default: int) -> int:
    try:
        value = int(os.environ.get(name, str(default)))
    except ValueError:
        raise RuntimeError(f"invalid {name}") from None
    if value < 1:
        raise RuntimeError(f"invalid {name}")
    return value


def _positive_float(name: str, default: float) -> float:
    try:
        value = float(os.environ.get(name, str(default)))
    except ValueError:
        raise RuntimeError(f"invalid {name}") from None
    if value <= 0 or value == float("inf") or value != value:
        raise RuntimeError(f"invalid {name}")
    return value


def _field(obj: Any, name: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _number(value: Any) -> float:
    try:
        result = float(value)
    except (TypeError, ValueError):
        raise ValueError("invalid numeric field") from None
    if result <= 0 or result == float("inf") or result != result:
        raise ValueError("invalid numeric field")
    return result


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _safe_result_text() -> str:
    return "Broker request could not be confirmed. Reconciliation required."


class MQL5FileTransport:
    """Native-Linux adapter for the EA's atomic state/cmd/ack files."""

    ACCOUNT_TRADE_MODE_DEMO = 0
    ACCOUNT_TRADE_MODE_CONTEST = 1
    ACCOUNT_TRADE_MODE_REAL = 2
    POSITION_TYPE_BUY = 0
    ORDER_TYPE_BUY = 0
    TRADE_ACTION_DEAL = 1
    ORDER_TYPE_SELL = 1
    ORDER_TIME_GTC = 0
    TRADE_RETCODE_DONE = 10009
    TRADE_RETCODE_PLACED = 10008
    TRADE_RETCODE_DONE_PARTIAL = 10010
    TRADE_RETCODE_TIMEOUT = 10012
    TRADE_RETCODE_CONNECTION = 10031

    def __init__(self, config: Config, *, clock=_utc_now, ack_timeout: float = 8.0):
        if config.files_dir is None:
            raise RuntimeError("MT5_FILES_DIR is required")
        self.config = config
        self.files_dir = config.files_dir
        self.clock = clock
        self.ack_timeout = ack_timeout
        self.initialized = False

    def initialize(self, **_kwargs) -> bool:
        try:
            state = self._state()
            self.initialized = bool(state.get("connected"))
            return self.initialized
        except Exception:
            self.initialized = False
            return False

    def shutdown(self):
        self.initialized = False

    def _safe_path(self, name: str) -> Path:
        if not re.fullmatch(r"(?:state|cmd|ack|ledger)-?[A-Za-z0-9_-]{0,64}(?:\.json|\.tmp)?|state\.json", name):
            raise ValueError("invalid file protocol name")
        path = self.files_dir / name
        if path.is_symlink():
            raise RuntimeError("symlink refused in MT5 file protocol")
        return path

    def _read_json(self, name: str, *, max_bytes: int = 1024 * 1024) -> dict[str, Any]:
        path = self._safe_path(name)
        if not path.is_file() or path.stat().st_size > max_bytes:
            raise RuntimeError("MT5 file unavailable")
        raw = path.read_bytes()
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise RuntimeError("MT5 file schema invalid")
        return data

    def _state(self) -> dict[str, Any]:
        state = self._read_json("state.json")
        generated = datetime.fromisoformat(str(state.get("generated_at_utc", "")).replace("Z", "+00:00"))
        if generated.tzinfo is None:
            raise RuntimeError("MT5 state timestamp has no timezone")
        age = (self.clock() - generated.astimezone(timezone.utc)).total_seconds()
        if age < -5 or age > self.config.max_state_age_seconds:
            raise RuntimeError("MT5 state stale")
        if state.get("status") != "READY" or state.get("connected") is not True:
            raise RuntimeError("MT5 state not ready")
        account = state.get("account")
        if not isinstance(account, dict) or account.get("trade_mode") != "DEMO":
            raise PermissionError("verified demo state required")
        required_account = ("login", "server", "balance", "equity", "currency", "leverage", "trading_enabled", "trade_allowed")
        if any(account.get(key) is None for key in required_account):
            raise RuntimeError("MT5 account snapshot fields missing")
        try:
            login = int(account["login"])
        except (TypeError, ValueError):
            raise PermissionError("verified demo identity required") from None
        server = account.get("server")
        if login != self.config.login or server != self.config.server or "real" in str(server).casefold():
            raise PermissionError("verified demo identity required")
        for key in ("symbols", "positions", "deals", "orders"):
            if not isinstance(state.get(key), list):
                raise RuntimeError("MT5 state arrays missing")
        if not isinstance(state.get("symbols"), list) or not isinstance(state.get("positions"), list):
            raise RuntimeError("MT5 state arrays missing")
        return state

    def _symbol_row(self, symbol: str, state: dict[str, Any] | None = None) -> dict[str, Any]:
        if symbol not in self.config.symbols:
            return None
        state = state or self._state()
        for row in state["symbols"]:
            if row.get("available") is True and row.get("name") == symbol:
                return row
        return None

    def account_info(self):
        state = self._state()
        account = state["account"]
        mode = {"DEMO": self.ACCOUNT_TRADE_MODE_DEMO, "CONTEST": self.ACCOUNT_TRADE_MODE_CONTEST,
                "REAL": self.ACCOUNT_TRADE_MODE_REAL}.get(account.get("trade_mode"), -1)
        return SimpleNamespace(trade_mode=mode, login=int(account["login"]), server=account["server"],
                               balance=account.get("balance"), equity=account.get("equity"),
                               currency=account.get("currency"), leverage=account.get("leverage"),
                               accepting_orders=bool(account.get("trading_enabled") and account.get("trade_allowed")))

    @property
    def accepting_orders(self) -> bool:
        try:
            return bool(self.account_info().accepting_orders)
        except Exception:
            return False

    def symbol_info(self, symbol: str):
        state = self._state()
        row = self._symbol_row(symbol, state)
        if row is None:
            return None
        required = ("volume_min", "volume_step", "volume_max", "contract_size", "margin_initial", "digits",
                    "stops_level", "point", "tick_size")
        if any(row.get(key) is None for key in required):
            raise RuntimeError("MT5 symbol snapshot fields missing")
        return SimpleNamespace(symbol=symbol, volume_min=row.get("volume_min"), volume_step=row.get("volume_step"),
                               volume_max=row.get("volume_max"), trade_contract_size=row.get("contract_size"),
                               margin_initial=row.get("margin_initial"), digits=row.get("digits"),
                               trade_stops_level=row.get("stops_level"), point=row.get("point"),
                               filling_mode=0, leverage=state["account"].get("leverage", 0))

    def symbol_info_tick(self, symbol: str):
        row = self._symbol_row(symbol)
        if row is None or row.get("bid") is None or row.get("ask") is None:
            return None
        stamp = row.get("tick_time_msc")
        if stamp is None:
            return None
        return SimpleNamespace(bid=row["bid"], ask=row["ask"], time_msc=stamp)

    def positions_get(self, ticket=None):
        state = self._state()
        rows = []
        for p in state["positions"]:
            required = ("ticket", "symbol", "type", "volume", "price", "magic", "comment")
            if any(p.get(key) is None for key in required) or int(p["type"]) not in (0, 1):
                raise RuntimeError("MT5 position snapshot fields missing")
            symbol = p.get("symbol")
            if symbol not in self.config.symbols:
                raise RuntimeError("unknown open symbol; manual reconciliation required")
            if ticket is not None and int(p["ticket"]) != int(ticket):
                continue
            rows.append(SimpleNamespace(ticket=int(p["ticket"]), symbol=symbol, type=int(p["type"]),
                                        volume=p["volume"], price_open=p["price"],
                                        magic=int(p["magic"]), comment=str(p["comment"])))
        return tuple(rows)

    def history_deals_get(self, _start, _end):
        state = self._state()
        required = ("ticket", "order", "position_id", "symbol", "type", "entry", "volume", "price",
                    "profit", "commission", "fee", "magic", "comment")
        if any(any(d.get(key) is None for key in required) for d in state["deals"]):
            raise RuntimeError("MT5 deal snapshot fields missing")
        return tuple(SimpleNamespace(ticket=int(d["ticket"]), order=int(d.get("order", 0)),
                                     position_id=int(d["position_id"]), symbol=d["symbol"],
                                     type=int(d["type"]), entry=int(d["entry"]), volume=d["volume"], price=d["price"],
                                     profit=d["profit"], commission=d["commission"], fee=d["fee"],
                                     magic=int(d["magic"]), comment=str(d["comment"]))
                     for d in state["deals"])

    def history_orders_get(self, _start, _end):
        state = self._state()
        required = ("ticket", "symbol", "type", "state", "volume_initial", "volume_current", "price", "magic", "comment")
        if any(any(o.get(key) is None for key in required) for o in state["orders"]):
            raise RuntimeError("MT5 order history fields missing")
        return tuple(SimpleNamespace(ticket=int(o["ticket"]), magic=int(o["magic"]),
                                     symbol=o["symbol"], comment=str(o["comment"]))
                     for o in state["orders"])

    def _ack(self, client_id: str) -> dict[str, Any] | None:
        path = self._safe_path(f"ack-{client_id}.json")
        if not path.exists():
            return None
        ack = self._read_json(path.name, max_bytes=16 * 1024)
        if ack.get("clientOrderId") != client_id or ack.get("status") not in {"SENT", "REJECTED", "UNKNOWN"}:
            raise RuntimeError("MT5 acknowledgement invalid")
        return ack

    def order_ack(self, client_id: str):
        ack = self._ack(client_id)
        if not ack or ack["status"] == "UNKNOWN":
            return None
        if ack["status"] == "REJECTED":
            return SimpleNamespace(retcode=10013, comment="rejected", deal=0, order=0, position=0)
        required = ("deal", "order", "position_id", "price", "volume", "fee", "magic", "time")
        if any(ack.get(key) is None for key in required):
            raise RuntimeError("MT5 fill acknowledgement incomplete")
        when = datetime.fromisoformat(str(ack["time"]).replace("Z", "+00:00"))
        return SimpleNamespace(retcode=self.TRADE_RETCODE_DONE, deal=int(ack["deal"]), order=int(ack["order"]),
                               position_id=int(ack["position_id"]), price=ack["price"], volume=ack["volume"],
                               commission=ack["fee"], magic=int(ack["magic"]), time=int(when.timestamp()))

    def order_send(self, request):
        client_id = str(request.get("clientOrderId", ""))
        if not ID_PATTERN.fullmatch(client_id):
            raise ValueError("invalid client order id")
        ack = self.order_ack(client_id)
        if ack is not None:
            return ack
        cmd_path = self._safe_path(f"cmd-{client_id}.json")
        ledger_path = self._safe_path(f"ledger-{client_id}.json")
        if ledger_path.exists():
            return None  # EA may have forwarded; absence of ack is UNKNOWN, never resend.
        if not cmd_path.exists():
            side = "BUY" if request["type"] == self.ORDER_TYPE_BUY else "SELL"
            payload = {
                "clientOrderId": client_id, "symbol": request["symbol"], "side": side,
                "volume": request["volume"], "stopLoss": request.get("sl"), "takeProfit": request.get("tp"),
                "reduceOnly": "position" in request,
                "positionId": str(request["position"]) if "position" in request else None,
                "magic": request["magic"], "expiresAt": int(self.clock().timestamp()) + 15,
            }
            temp_path = self._safe_path(f"cmd-{client_id}.tmp")
            if temp_path.exists() or cmd_path.exists():
                return None
            raw = json.dumps(payload, separators=(",", ":"), allow_nan=False).encode("utf-8")
            fd = os.open(temp_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            try:
                with os.fdopen(fd, "wb") as stream:
                    stream.write(raw)
                    stream.flush()
                    os.fsync(stream.fileno())
                os.replace(temp_path, cmd_path)
            except Exception:
                temp_path.unlink(missing_ok=True)
                raise
        deadline = time.monotonic() + self.ack_timeout
        while time.monotonic() < deadline:
            ack = self.order_ack(client_id)
            if ack is not None:
                return ack
            time.sleep(0.1)
        return None


class BridgeService:
    def __init__(self, config: Config, mt5: Any, *, clock=_utc_now):
        self.config = config
        self.mt5 = mt5
        self.clock = clock
        self.lock = threading.RLock()
        self.connected = False
        self.db_path = config.db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._db_init()
        if config.fake:
            self.connected = bool(mt5.initialize())
        else:
            self.connected = bool(mt5.initialize())
        if self.connected:
            self._demo_guard()

    @contextmanager
    def _db(self):
        db = sqlite3.connect(self.db_path, timeout=5, isolation_level="IMMEDIATE")
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA synchronous=FULL")
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    def _db_init(self):
        with self._db() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("CREATE TABLE IF NOT EXISTS client_orders (client_id TEXT PRIMARY KEY, magic INTEGER NOT NULL UNIQUE, "
                       "request_hash TEXT NOT NULL, request_json TEXT NOT NULL, state TEXT NOT NULL, response_json TEXT, "
                       "created_at TEXT NOT NULL)")

    def shutdown(self):
        try:
            self.mt5.shutdown()
        finally:
            self.connected = False

    def _demo_guard(self) -> tuple[bool, str]:
        if not self.connected:
            # File transport can recover after a stale snapshot; account identity is rechecked below.
            try:
                self.connected = bool(self.mt5.initialize())
            except Exception:
                self.connected = False
            if not self.connected:
                return False, "UNKNOWN"
        try:
            info = self.mt5.account_info()
            if info is None:
                self.shutdown()
                return False, "UNKNOWN"
            mode = _field(info, "trade_mode")
            login = int(_field(info, "login", 0))
            server = str(_field(info, "server", ""))
            demo_mode = getattr(self.mt5, "ACCOUNT_TRADE_MODE_DEMO", 0)
            if (mode != demo_mode or login != self.config.login or server != self.config.server
                    or "real" in server.casefold()):
                self.shutdown()
                return False, "REAL" if mode == getattr(self.mt5, "ACCOUNT_TRADE_MODE_REAL", 2) or "real" in server.casefold() else "UNKNOWN"
            return True, "DEMO"
        except Exception:
            self.shutdown()
            return False, "UNKNOWN"

    def health(self) -> dict[str, Any]:
        with self.lock:
            ok, mode = self._demo_guard()
            accepting = bool(ok and (self.config.fake or getattr(self.mt5, "accepting_orders", False)))
            return {"broker": "EXNESS_DEMO", "connected": ok, "accountMode": "FAKE" if self.config.fake and ok else mode,
                    "stateCertain": ok, "acceptingOrders": accepting, "fake": self.config.fake}

    def account(self) -> dict[str, Any]:
        with self.lock:
            ok, mode = self._demo_guard()
            if not ok:
                return {"connected": False, "accountMode": mode, "stateCertain": False}
            info = self.mt5.account_info()
            login = str(_field(info, "login", ""))
            return {"connected": True, "accountMode": "FAKE" if self.config.fake else "DEMO",
                    "stateCertain": True, "loginMasked": ("*" * max(0, len(login) - 4) + login[-4:]),
                    "server": str(_field(info, "server", "")), "currency": str(_field(info, "currency", "USD")),
                    "balance": _field(info, "balance"), "equity": _field(info, "equity"),
                    "leverage": _field(info, "leverage", 0)}

    def symbol(self, symbol: str) -> dict[str, Any]:
        symbol = self._symbol_name(symbol)
        with self.lock:
            self._require_demo()
            info = self.mt5.symbol_info(symbol)
            if info is None:
                raise KeyError("symbol unavailable")
            return {"symbol": symbol, "volumeMin": _field(info, "volume_min"),
                    "volumeStep": _field(info, "volume_step"), "volumeMax": _field(info, "volume_max"),
                    "contractSize": _field(info, "trade_contract_size"),
                    "marginInitial": _field(info, "margin_initial", 0),
                    "leverage": _field(info, "leverage", _field(self.mt5.account_info(), "leverage", 0)),
                    "digits": _field(info, "digits", 5),
                    "tradeStopsLevel": _field(info, "trade_stops_level", 0),
                    "point": _field(info, "point", 0.00001)}

    def quote(self, symbol: str) -> dict[str, Any]:
        symbol = self._symbol_name(symbol)
        with self.lock:
            self._require_demo()
            tick = self.mt5.symbol_info_tick(symbol)
            if tick is None:
                raise KeyError("quote unavailable")
            stamp = _field(tick, "time_msc")
            when = datetime.fromtimestamp(stamp / 1000, timezone.utc) if stamp else _utc_now()
            return {"symbol": symbol, "bid": _field(tick, "bid"), "ask": _field(tick, "ask"), "time": when.isoformat()}

    def positions(self) -> list[dict[str, Any]]:
        with self.lock:
            self._require_demo()
            rows = self.mt5.positions_get()
            if rows is None:
                raise RuntimeError("positions unavailable")
            result = []
            for p in rows:
                symbol = str(_field(p, "symbol", ""))
                if symbol not in self.config.symbols:
                    raise RuntimeError("unknown open symbol; manual reconciliation required")
                result.append({"positionId": str(_field(p, "ticket")), "symbol": symbol,
                               "side": "BUY" if _field(p, "type") == getattr(self.mt5, "POSITION_TYPE_BUY", 0) else "SELL",
                               "volume": _field(p, "volume"), "openPrice": _field(p, "price_open", _field(p, "price")),
                               "clientOrderId": self._client_for_magic(_field(p, "magic"))})
            return result

    def history(self, start: datetime | None = None, end: datetime | None = None) -> dict[str, Any]:
        with self.lock:
            self._require_demo()
            end = end or self.clock()
            start = start or end - timedelta(days=7)
            orders = self.mt5.history_orders_get(start, end)
            deals = self.mt5.history_deals_get(start, end)
            if orders is None or deals is None:
                raise RuntimeError("history unavailable")
            return {"orders": [self._plain_history(o) for o in orders],
                    "deals": [self._plain_history(d) for d in deals]}

    def closing_status(self, position_id: str) -> dict[str, Any]:
        if not position_id.isdigit():
            raise ValueError("invalid position ticket")
        with self.lock:
            with self._db() as db:
                rows = db.execute("SELECT client_id,request_json,state FROM client_orders ORDER BY created_at DESC").fetchall()
            for row in rows:
                request = json.loads(row["request_json"])
                if request.get("reduceOnly") and str(request.get("positionTicket")) == position_id:
                    close = self.order(row["client_id"])
                    if close.get("status") == "SENT":
                        return close
            positions = self.mt5.positions_get(ticket=int(position_id))
            if positions is None:
                raise RuntimeError("position state unavailable")
            if len(positions) == 1:
                return {"status": "OPEN", "positionId": position_id}
            now = self.clock()
            deals = self.mt5.history_deals_get(now - timedelta(days=7), now + timedelta(days=1))
            if deals is None:
                raise RuntimeError("close history unavailable")
            exits = [d for d in deals if str(_field(d, "position_id", "")) == position_id
                     and int(_field(d, "entry", -1)) in (1, 2, 3)]
            if exits:
                deal = max(exits, key=lambda d: int(_field(d, "ticket", 0)))
                return {"status": "SENT", "clientOrderId": str(_field(deal, "comment", "broker-exit")),
                        "fillId": str(_field(deal, "ticket")), "orderId": str(_field(deal, "order", "")),
                        "positionId": position_id, "price": _field(deal, "price"),
                        "volume": _field(deal, "volume"), "fee": abs(float(_field(deal, "commission", 0))),
                        "time": now.isoformat()}
            return {"status": "UNKNOWN", "positionId": position_id}

    def _plain_history(self, row):
        return {"ticket": _field(row, "ticket"), "order": _field(row, "order"), "positionId": _field(row, "position_id"),
                "symbol": _field(row, "symbol"), "type": _field(row, "type"), "entry": _field(row, "entry"), "volume": _field(row, "volume"),
                "price": _field(row, "price"), "profit": _field(row, "profit"), "commission": _field(row, "commission"),
                "magic": _field(row, "magic"), "comment": _field(row, "comment")}

    def order(self, client_id: str) -> dict[str, Any]:
        if not ID_PATTERN.fullmatch(client_id):
            raise ValueError("invalid client order id")
        with self.lock:
            row = self._row(client_id)
            if row is None:
                return {"clientOrderId": client_id, "status": "NOT_FOUND"}
            if row["state"] in ("INTENT", "UNKNOWN"):
                self._require_demo()
                ack_reader = getattr(self.mt5, "order_ack", None)
                ack = ack_reader(client_id) if ack_reader is not None else None
                if ack is not None:
                    if _field(ack, "retcode") == getattr(self.mt5, "TRADE_RETCODE_DONE", 10009):
                        response = self._fill_response(client_id, ack)
                        self._update_order(client_id, "SENT", response)
                        return response
                    response = {"clientOrderId": client_id, "status": "REJECTED", "code": "EA_REJECTED"}
                    self._update_order(client_id, "REJECTED", response)
                    return response
                found = self._find_by_magic(row["magic"])
                if found:
                    response = self._fill_response(client_id, found)
                    self._update_order(client_id, "SENT", response)
                    return response
                return {"clientOrderId": client_id, "status": "UNKNOWN"}
            return json.loads(row["response_json"] or "{}")

    def open_order(self, payload: dict[str, Any]) -> dict[str, Any]:
        required = {"clientOrderId", "symbol", "side", "volume", "stopLoss"}
        allowed = required | {"takeProfit"}
        if set(payload) - allowed or not required.issubset(payload):
            raise ValueError("invalid order fields")
        client_id = self._client_id(payload["clientOrderId"])
        symbol = self._symbol_name(payload["symbol"])
        side = payload["side"]
        if side not in ("BUY", "SELL"):
            raise ValueError("invalid side")
        volume = _number(payload["volume"])
        stop_loss = _number(payload["stopLoss"])
        take_profit = _number(payload["takeProfit"]) if payload.get("takeProfit") is not None else None
        request = {"clientOrderId": client_id, "symbol": symbol, "side": side, "volume": volume,
                   "stopLoss": stop_loss, "takeProfit": take_profit, "reduceOnly": False}
        return self._execute(request)

    def close_position(self, ticket: str, payload: dict[str, Any]) -> dict[str, Any]:
        if set(payload) != {"clientOrderId"}:
            raise ValueError("close accepts only clientOrderId")
        if not ticket.isdigit():
            raise ValueError("invalid position ticket")
        client_id = self._client_id(payload["clientOrderId"])
        with self.lock:
            existing = self._row(client_id)
            if existing:
                saved = json.loads(existing["request_json"])
                if not saved.get("reduceOnly") or str(saved.get("positionTicket")) != ticket:
                    raise ValueError("idempotency key reused with different close")
                return self.order(client_id)
            self._require_demo()
            rows = self.mt5.positions_get(ticket=int(ticket))
            if rows is None or len(rows) != 1:
                raise KeyError("position unavailable")
            p = rows[0]
            symbol = self._symbol_name(str(_field(p, "symbol", "")))
            position_type = _field(p, "type")
            side = "SELL" if position_type == getattr(self.mt5, "POSITION_TYPE_BUY", 0) else "BUY"
            request = {"clientOrderId": client_id, "symbol": symbol, "side": side,
                       "volume": _number(_field(p, "volume")), "positionTicket": int(ticket),
                       "stopLoss": None, "takeProfit": None, "reduceOnly": True}
            return self._execute(request)

    def _execute(self, request: dict[str, Any]) -> dict[str, Any]:
        with self.lock:
            client_id = request["clientOrderId"]
            raw = json.dumps(request, sort_keys=True, separators=(",", ":"))
            request_hash = hashlib.sha256(raw.encode()).hexdigest()
            existing = self._row(client_id)
            if existing:
                if existing["request_hash"] != request_hash:
                    raise ValueError("idempotency key reused with different order")
                return self.order(client_id)
            self._validate_order(request)
            magic = int.from_bytes(hashlib.sha256(client_id.encode()).digest()[:4], "big") & 0x7fffffff
            if magic == 0:
                magic = 1
            created = self.clock().isoformat()
            with self._db() as db:
                collision = db.execute("SELECT client_id FROM client_orders WHERE magic=?", (magic,)).fetchone()
                if collision:
                    raise ValueError("order id collision")
                db.execute("INSERT INTO client_orders(client_id,magic,request_hash,request_json,state,created_at) "
                           "VALUES(?,?,?,?,?,?)", (client_id, magic, request_hash, raw, "INTENT", created))
                db.commit()  # Durable intent before any broker call.
            send_started = False
            try:
                self._require_demo()  # Re-check account identity immediately before order_send.
                self._validate_order(request, count_rate=False)
                send = self._mt5_request(request, magic)
                send_started = True
                result = self.mt5.order_send(send)
                if result is None:
                    self._update_order(client_id, "UNKNOWN", None)
                    return {"clientOrderId": client_id, "status": "UNKNOWN"}
                retcode = _field(result, "retcode")
                accepted = {getattr(self.mt5, "TRADE_RETCODE_DONE", 10009),
                            getattr(self.mt5, "TRADE_RETCODE_PLACED", 10008),
                            getattr(self.mt5, "TRADE_RETCODE_DONE_PARTIAL", 10010)}
                if retcode in accepted:
                    response = self._fill_response(client_id, result)
                    self._update_order(client_id, "SENT", response)
                    return response
                if retcode in {getattr(self.mt5, "TRADE_RETCODE_TIMEOUT", 10012),
                               getattr(self.mt5, "TRADE_RETCODE_CONNECTION", 10031)}:
                    self._update_order(client_id, "UNKNOWN", None)
                    self.shutdown()
                    return {"clientOrderId": client_id, "status": "UNKNOWN"}
                response = {"clientOrderId": client_id, "status": "REJECTED", "code": "BROKER_REJECTED"}
                self._update_order(client_id, "REJECTED", response)
                return response
            except Exception:
                if not send_started:
                    # No order_send call occurred, so the request definitely did not reach MT5.
                    response = {"clientOrderId": client_id, "status": "REJECTED", "code": "PRE_SEND_CHECK_FAILED"}
                    self._update_order(client_id, "REJECTED", response)
                    return response
                self._update_order(client_id, "UNKNOWN", None)
                self.shutdown()
                return {"clientOrderId": client_id, "status": "UNKNOWN"}

    def _validate_order(self, request: dict[str, Any], *, count_rate: bool = True):
        symbol = self._symbol_name(request["symbol"])
        if request["reduceOnly"]:
            return
        if not self.config.fake and not bool(getattr(self.mt5, "accepting_orders", False)):
            raise ValueError("EA order gate is disabled")
        if request["volume"] > self.config.max_volume:
            raise ValueError("volume exceeds bridge limit")
        with self._db() as db:
            since = (self.clock() - timedelta(hours=1)).isoformat()
            recent = db.execute("SELECT COUNT(*) FROM client_orders WHERE created_at>=?", (since,)).fetchone()[0]
            if count_rate and recent >= self.config.max_orders_per_hour:
                raise ValueError("hourly order limit reached")
        self._require_demo()
        info = self.mt5.symbol_info(symbol)
        tick = self.mt5.symbol_info_tick(symbol)
        positions = self.mt5.positions_get()
        if info is None or tick is None or positions is None:
            raise RuntimeError("market/account state unavailable")
        minimum = _number(_field(info, "volume_min"))
        step = _number(_field(info, "volume_step"))
        maximum = _number(_field(info, "volume_max"))
        volume = request["volume"]
        # Night profile permits exactly each symbol's minimum lot, never more.
        if abs(volume - minimum) > 1e-9 or volume > min(maximum, self.config.max_volume):
            raise ValueError("volume outside allowed range")
        quotient = (volume - minimum) / step
        if abs(quotient - round(quotient)) > 1e-8:
            raise ValueError("volume outside allowed step")
        if len(positions) >= self.config.max_positions:
            raise ValueError("open position limit reached")
        bid, ask = _number(_field(tick, "bid")), _number(_field(tick, "ask"))
        min_distance = max(0, int(_field(info, "trade_stops_level", 0))) * _number(_field(info, "point", 0.00001))
        stop = request["stopLoss"]
        if stop is None or (request["side"] == "BUY" and stop > bid - min_distance) \
                or (request["side"] == "SELL" and stop < ask + min_distance):
            raise ValueError("broker-side stop loss required on protective side")
        take = request.get("takeProfit")
        if take is not None and ((request["side"] == "BUY" and take < ask + min_distance)
                                 or (request["side"] == "SELL" and take > bid - min_distance)):
            raise ValueError("take profit on wrong side")

    def _mt5_request(self, order: dict[str, Any], magic: int) -> dict[str, Any]:
        info = self.mt5.symbol_info(order["symbol"])
        tick = self.mt5.symbol_info_tick(order["symbol"])
        if info is None or tick is None:
            raise RuntimeError("market state unavailable")
        buy = order["side"] == "BUY"
        request = {"action": getattr(self.mt5, "TRADE_ACTION_DEAL", 1), "symbol": order["symbol"],
                   "volume": order["volume"], "type": getattr(self.mt5, "ORDER_TYPE_BUY", 0) if buy
                   else getattr(self.mt5, "ORDER_TYPE_SELL", 1),
                   "price": _field(tick, "ask") if buy else _field(tick, "bid"),
                   "deviation": self.config.max_deviation, "magic": magic,
                   "clientOrderId": order["clientOrderId"],
                   "comment": "tf-" + format(magic, "08x"), "type_time": getattr(self.mt5, "ORDER_TIME_GTC", 0),
                   "type_filling": 0}
        if order["reduceOnly"]:
            request["position"] = order["positionTicket"]
        else:
            request["sl"] = order["stopLoss"]
            if order["takeProfit"] is not None:
                request["tp"] = order["takeProfit"]
        return request

    def _find_by_magic(self, magic: int):
        now = self.clock()
        deals = self.mt5.history_deals_get(now - timedelta(days=7), now)
        if deals is None:
            raise RuntimeError("deals unavailable")
        for row in deals:
            if _field(row, "magic") == magic:
                return row
        positions = self.mt5.positions_get()
        if positions is None:
            raise RuntimeError("positions unavailable")
        for row in positions:
            if _field(row, "magic") == magic:
                return row
        return None

    def _fill_response(self, client_id: str, result: Any) -> dict[str, Any]:
        deal = _field(result, "deal", _field(result, "ticket"))
        order = _field(result, "order")
        price = _field(result, "price", 0)
        volume = _field(result, "volume", 0)
        position = _field(result, "position_id", _field(result, "position", ""))
        if not deal or not position or not price or not volume:
            raise RuntimeError("fill details unavailable; reconciliation required")
        return {"clientOrderId": client_id, "status": "SENT", "fillId": str(deal or order or _field(result, "ticket", "unknown")),
                "orderId": str(order or ""), "positionId": str(position or ""),
                "price": price, "volume": volume, "fee": abs(float(_field(result, "commission", 0))),
                "time": self.clock().isoformat()}

    def _update_order(self, client_id: str, state: str, response: dict[str, Any] | None):
        with self._db() as db:
            db.execute("UPDATE client_orders SET state=?, response_json=? WHERE client_id=?",
                       (state, json.dumps(response, separators=(",", ":")) if response else None, client_id))

    def _row(self, client_id: str):
        with self._db() as db:
            return db.execute("SELECT * FROM client_orders WHERE client_id=?", (client_id,)).fetchone()

    def _client_for_magic(self, magic: int):
        with self._db() as db:
            row = db.execute("SELECT client_id FROM client_orders WHERE magic=?", (magic,)).fetchone()
        return row[0] if row else None

    def _require_demo(self):
        ok, mode = self._demo_guard()
        if not ok:
            raise PermissionError("verified demo account required")
        return mode

    def _client_id(self, value: Any) -> str:
        if not isinstance(value, str) or not ID_PATTERN.fullmatch(value):
            raise ValueError("invalid client order id")
        return value

    def _symbol_name(self, value: Any) -> str:
        if not isinstance(value, str) or not SYMBOL_PATTERN.fullmatch(value):
            raise ValueError("invalid symbol")
        # Only exact configured canonical symbols allowed. Bridge never accepts arbitrary suffix mapping.
        if value not in self.config.symbols:
            raise ValueError("symbol not allowed")
        return value


class Handler(BaseHTTPRequestHandler):
    server_version = "LocalBridge"
    sys_version = ""

    def log_message(self, _format, *args):
        return  # No path, body, token, account or broker data in access logs.

    @property
    def service(self) -> BridgeService:
        return self.server.bridge_service  # type: ignore[attr-defined]

    def _authorized(self) -> bool:
        host = self.headers.get("Host", "").split(":", 1)[0].strip().lower()
        if host != "127.0.0.1" or self.headers.get("Origin") is not None:
            self._send(403, {"error": "forbidden"})
            return False
        supplied = self.headers.get("X-Bridge-Token", "")
        if not hmac.compare_digest(supplied.encode("utf-8"), self.service.config.token.encode("utf-8")):
            self._send(401, {"error": "unauthorized"})
            return False
        return True

    def _body(self) -> dict[str, Any] | None:
        if self.headers.get_content_type() != "application/json":
            self._send(415, {"error": "json_required"})
            return None
        try:
            length = int(self.headers.get("Content-Length", "-1"))
        except ValueError:
            length = -1
        if length < 0 or length > MAX_BODY:
            self._send(413, {"error": "body_too_large"})
            return None
        try:
            data = json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self._send(400, {"error": "invalid_json"})
            return None
        if not isinstance(data, dict):
            self._send(400, {"error": "json_object_required"})
            return None
        return data

    def _send(self, status: int, data: Any):
        body = json.dumps(data, separators=(",", ":"), default=str).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self._authorized():
            return
        path = urlsplit(self.path)
        parts = path.path.strip("/").split("/")
        try:
            if parts == ["health"]:
                result = self.service.health()
            elif parts == ["account"]:
                result = self.service.account()
            elif parts == ["positions"]:
                result = self.service.positions()
            elif parts == ["symbols", "info"] and "symbol" in parse_qs(path.query):
                result = self.service.symbol(parse_qs(path.query)["symbol"][0])
            elif parts == ["quotes"] and "symbol" in parse_qs(path.query):
                result = self.service.quote(parse_qs(path.query)["symbol"][0])
            elif parts == ["orders"] and "start" in parse_qs(path.query):
                q = parse_qs(path.query)
                result = self.service.history(datetime.fromisoformat(q["start"][0]),
                                              datetime.fromisoformat(q["end"][0]) if "end" in q else None)
            elif len(parts) == 2 and parts[0] == "orders":
                result = self.service.order(parts[1])
            elif len(parts) == 3 and parts[0] == "positions" and parts[2] == "close":
                result = self.service.closing_status(parts[1])
            else:
                self._send(404, {"error": "not_found"})
                return
            self._send(200, result)
        except KeyError:
            self._send(404, {"error": "not_found"})
        except PermissionError:
            self._send(423, {"error": "demo_account_required"})
        except Exception:
            self._send(503, {"error": "bridge_state_unknown"})

    def do_POST(self):
        if not self._authorized():
            return
        payload = self._body()
        if payload is None:
            return
        path = urlsplit(self.path).path.strip("/").split("/")
        try:
            if path == ["orders"]:
                result = self.service.open_order(payload)
            elif len(path) == 3 and path[0] == "positions" and path[2] == "close":
                result = self.service.close_position(path[1], payload)
            else:
                self._send(404, {"error": "not_found"})
                return
            status = 409 if result.get("status") == "REJECTED" else (202 if result.get("status") == "UNKNOWN" else 200)
            self._send(status, result)
        except ValueError:
            self._send(409, {"status": "REJECTED", "code": "ORDER_INVALID"})
        except KeyError:
            self._send(409, {"status": "REJECTED", "code": "POSITION_UNAVAILABLE"})
        except PermissionError:
            self._send(423, {"error": "demo_account_required"})
        except Exception:
            self._send(503, {"error": "bridge_state_unknown"})


class LocalServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, service: BridgeService, port: int = PORT):
        super().__init__((HOST, port), Handler)
        self.bridge_service = service


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--fake", action="store_true", help="explicit local fake bridge mode")
    args = parser.parse_args()
    if args.fake:
        os.environ["MT5_BRIDGE_FAKE"] = "true"
    else:
        os.environ["MT5_BRIDGE_FAKE"] = "false"  # Environment cannot silently select fake mode.
    if os.environ["MT5_BRIDGE_FAKE"] == "false":
        load_dotenv(ROOT / ".env")
    config = Config.from_env()
    if config.fake:
        from fake_mt5 import FakeMT5
        terminal = FakeMT5(config.login, config.server)
    else:
        terminal = MQL5FileTransport(config)
    service = BridgeService(config, terminal)
    server = LocalServer(service)
    try:
        print(f"MT5 bridge listening on {HOST}:{PORT}; mode={'FAKE' if config.fake else 'DEMO'}")
        server.serve_forever()
    finally:
        server.server_close()
        service.shutdown()


if __name__ == "__main__":
    main()
