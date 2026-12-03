import http.client
import json
import tempfile
import threading
import unittest
from datetime import datetime, timezone
from pathlib import Path

from fake_mt5 import FakeMT5
from server import BridgeService, Config, LocalServer, MQL5FileTransport


TOKEN = "test-token-" + "x" * 32


def config(db, *, fake=True, max_orders=12):
    return Config(TOKEN, fake, 12345678, "Exness-MT5Trial9", frozenset({"EURUSD", "XAUUSD", "BTCUSDm", "US500m"}),
                  0.14, 4, max_orders, 20, Path(db), None)


def order(client_id="order-1"):
    return {"clientOrderId": client_id, "symbol": "EURUSD", "side": "BUY", "volume": "0.01", "stopLoss": "1.099"}


class BridgeSecurityTests(unittest.TestCase):
    def make_service(self, root, mt5=None, *, fake=True):
        terminal = mt5 or FakeMT5()
        service = BridgeService(config(Path(root) / "bridge.sqlite3", fake=fake), terminal)
        return service, terminal

    def test_real_contest_wrong_login_and_wrong_server_fail_closed(self):
        cases = [
            (FakeMT5(), FakeMT5.ACCOUNT_TRADE_MODE_REAL, 12345678, "Exness-MT5Trial9"),
            (FakeMT5(), FakeMT5.ACCOUNT_TRADE_MODE_CONTEST, 12345678, "Exness-MT5Trial9"),
            (FakeMT5(), FakeMT5.ACCOUNT_TRADE_MODE_DEMO, 99999999, "Exness-MT5Trial9"),
            (FakeMT5(), FakeMT5.ACCOUNT_TRADE_MODE_DEMO, 12345678, "Exness-Real3"),
        ]
        for i, (terminal, mode, login, server) in enumerate(cases):
            with self.subTest(i=i), tempfile.TemporaryDirectory() as tmp:
                terminal.trade_mode, terminal.login, terminal.server = mode, login, server
                service, _ = self.make_service(tmp, terminal)
                self.assertFalse(service.connected)
                self.assertGreaterEqual(terminal.shutdown_count, 1)
                health = service.health()
                self.assertFalse(health["connected"])
                self.assertFalse(health["stateCertain"])
                if mode == FakeMT5.ACCOUNT_TRADE_MODE_REAL or "Real" in server:
                    self.assertEqual("REAL", health["accountMode"])

    def test_only_loopback_host_no_origin_and_token_required(self):
        with tempfile.TemporaryDirectory() as tmp:
            service, _ = self.make_service(tmp)
            self.assertTrue(service.health()["acceptingOrders"])
            server = LocalServer(service, port=0)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                port = server.server_address[1]
                for headers, expected in [
                    ({"Host": "attacker.test", "X-Bridge-Token": TOKEN}, 403),
                    ({"Host": f"127.0.0.1:{port}", "Origin": "http://localhost:5173", "X-Bridge-Token": TOKEN}, 403),
                    ({"Host": f"127.0.0.1:{port}", "X-Bridge-Token": "bad"}, 401),
                ]:
                    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
                    conn.request("GET", "/health", headers=headers)
                    self.assertEqual(expected, conn.getresponse().status)
                    conn.close()
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=2)
            restarted = LocalServer(service, port=port)
            restarted.server_close()

    def test_body_cap_rejects_before_json_parse(self):
        with tempfile.TemporaryDirectory() as tmp:
            service, _ = self.make_service(tmp)
            server = LocalServer(service, port=0)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                port = server.server_address[1]
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
                body = b" " * (16 * 1024 + 1)
                conn.request("POST", "/orders", body=body, headers={"Host": f"127.0.0.1:{port}",
                              "Content-Type": "application/json", "X-Bridge-Token": TOKEN})
                self.assertEqual(413, conn.getresponse().status)
                conn.close()
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=2)

    def test_account_switch_after_initial_check_is_blocked_before_send(self):
        with tempfile.TemporaryDirectory() as tmp:
            terminal = FakeMT5()
            service, _ = self.make_service(tmp, terminal)
            terminal.switch_on_account_check = 3
            terminal.switch_to = (terminal.ACCOUNT_TRADE_MODE_REAL, terminal.login, terminal.server)
            result = service.open_order(order())
            self.assertEqual("REJECTED", result["status"])
            self.assertEqual(0, terminal.order_send_count)
            self.assertFalse(service.connected)

    def test_timeout_after_send_restart_and_retry_sends_only_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            terminal = FakeMT5()
            first, _ = self.make_service(tmp, terminal)
            terminal.timeout_after_send = True
            result = first.open_order(order())
            self.assertEqual("UNKNOWN", result["status"])
            self.assertEqual(1, terminal.order_send_count)

            restarted, _ = self.make_service(tmp, terminal)
            result = restarted.open_order(order())
            self.assertEqual("SENT", result["status"])
            self.assertEqual(1, terminal.order_send_count)

    def test_open_requires_stop_loss_and_close_is_ticket_bound(self):
        with tempfile.TemporaryDirectory() as tmp:
            service, terminal = self.make_service(tmp)
            invalid = order()
            invalid.pop("stopLoss")
            with self.assertRaises(ValueError):
                service.open_order(invalid)
            opening = service.open_order(order())
            self.assertEqual("SENT", opening["status"])
            position = terminal.positions[0]
            closed = service.close_position(str(position.ticket), {"clientOrderId": "close-1"})
            self.assertEqual("SENT", closed["status"])
            self.assertEqual("SENT", service.closing_status(str(position.ticket))["status"])
            self.assertEqual([], terminal.positions)
            close_request = terminal.orders[-1]
            self.assertEqual(str(position.ticket), closed["positionId"])

    def test_rejected_close_does_not_mask_still_open_position(self):
        with tempfile.TemporaryDirectory() as tmp:
            service, terminal = self.make_service(tmp)
            opened = service.open_order(order())
            position_id = opened["positionId"]
            with service._db() as db:
                db.execute("INSERT INTO client_orders(client_id,magic,request_hash,request_json,state,response_json,created_at) "
                           "VALUES(?,?,?,?,?,?,?)", ("rejected-close", 999, "hash", json.dumps({
                               "reduceOnly": True, "positionTicket": position_id}), "REJECTED",
                               json.dumps({"clientOrderId": "rejected-close", "status": "REJECTED"}), "2026-01-01T00:00:00Z"))
            self.assertEqual({"status": "OPEN", "positionId": position_id}, service.closing_status(position_id))

    def test_per_symbol_minimum_and_close_bypass_open_order_rate_limit(self):
        with tempfile.TemporaryDirectory() as tmp:
            terminal = FakeMT5()
            service = BridgeService(config(Path(tmp) / "bridge.sqlite3", max_orders=1), terminal)
            idx = {"clientOrderId": "idx-1", "symbol": "US500m", "side": "BUY", "volume": "0.14", "stopLoss": "1.099"}
            opened = service.open_order(idx)
            self.assertEqual("SENT", opened["status"])
            with self.assertRaises(ValueError):
                service.open_order({**order("idx-2"), "symbol": "EURUSD", "stopLoss": "1.099"})
            close = service.close_position(opened["positionId"], {"clientOrderId": "idx-close"})
            self.assertEqual("SENT", close["status"])

    def test_file_transport_checks_fresh_demo_identity_and_requires_ack_after_command(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            cfg = config(root / "db.sqlite3", fake=False)
            cfg = Config(cfg.token, False, cfg.login, cfg.server, cfg.symbols, cfg.max_volume,
                         cfg.max_positions, cfg.max_orders_per_hour, cfg.max_deviation, cfg.db_path,
                         root, 3.0)
            state = {"schema_version": 1, "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "status": "READY", "connected": True,
                "account": {"trade_mode": "DEMO", "login": cfg.login, "server": cfg.server,
                            "balance": 1500, "equity": 1500, "currency": "USD", "leverage": 2000,
                            "trading_enabled": False, "trade_allowed": False},
                "symbols": [{"available": True, "name": "EURUSD", "volume_min": 0.01, "volume_step": 0.01,
                             "volume_max": 10, "contract_size": 100000, "margin_initial": 100,
                             "digits": 5, "stops_level": 0, "point": 0.00001, "tick_size": 0.00001,
                             "bid": 1.1, "ask": 1.1002, "tick_time_msc": int(datetime.now(timezone.utc).timestamp()*1000)}],
                "positions": [{"ticket": 22, "symbol": "EURUSD", "type": 1, "volume": 0.01,
                               "price": 1.1, "magic": 12, "comment": "ea-shape"}],
                "deals": [], "orders": []}
            (root / "state.json").write_text(json.dumps(state))
            bridge = MQL5FileTransport(cfg, ack_timeout=0.02)
            self.assertTrue(bridge.initialize())
            self.assertEqual(1, bridge.positions_get()[0].type)  # EA POSITION_TYPE_SELL shape.
            self.assertEqual(0.01, bridge.symbol_info("EURUSD").volume_min)
            req = {"clientOrderId": "id-1", "symbol": "EURUSD", "type": 0, "volume": 0.01,
                   "sl": 1.0, "magic": 12}
            self.assertIsNone(bridge.order_send(req))
            command = json.loads((root / "cmd-id-1.json").read_text())
            self.assertEqual("id-1", command["clientOrderId"])
            self.assertEqual("BUY", command["side"])
            self.assertTrue((root / "cmd-id-1.json").exists())
            ack = {"clientOrderId": "id-1", "status": "SENT", "deal": 111, "order": 222,
                   "position_id": 333, "price": 1.1, "volume": 0.01, "fee": 0.02,
                   "magic": 12, "time": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
            (root / "ack-id-1.json").write_text(json.dumps(ack))
            fill = bridge.order_ack("id-1")
            self.assertEqual(333, fill.position_id)
            self.assertEqual(0.02, fill.commission)

            bad_position_state = dict(state, positions=[{"ticket": 22, "symbol": "EURUSD", "volume": 0.01,
                                                         "price": 1.1, "magic": 12, "comment": "ea-shape"}])
            (root / "state.json").write_text(json.dumps(bad_position_state))
            with self.assertRaises(RuntimeError):
                bridge.positions_get()

            stale = dict(state, generated_at_utc="2000-01-01T00:00:00+00:00")
            (root / "state.json").write_text(json.dumps(stale))
            with self.assertRaises(RuntimeError):
                bridge.account_info()

    def test_file_transport_never_resends_command_after_ea_ledger_exists(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            cfg = config(root / "db.sqlite3", fake=False)
            cfg = Config(cfg.token, False, cfg.login, cfg.server, cfg.symbols, cfg.max_volume,
                         cfg.max_positions, cfg.max_orders_per_hour, cfg.max_deviation, cfg.db_path,
                         root, 3.0)
            state = {"generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "status": "READY", "connected": True,
                "account": {"trade_mode": "DEMO", "login": cfg.login, "server": cfg.server,
                            "balance": 1500, "equity": 1500, "currency": "USD", "leverage": 2000,
                            "trading_enabled": False, "trade_allowed": False},
                "symbols": [], "positions": [], "deals": [], "orders": []}
            (root / "state.json").write_text(json.dumps(state))
            (root / "ledger-order-2.json").write_text('{"status":"SENDING"}')
            bridge = MQL5FileTransport(cfg, ack_timeout=0.01)
            request = {"clientOrderId": "order-2", "symbol": "EURUSD", "type": 0, "volume": 0.01,
                       "sl": 1.0, "magic": 13}
            self.assertIsNone(bridge.order_send(request))
            self.assertFalse((root / "cmd-order-2.json").exists())


if __name__ == "__main__":
    unittest.main()
