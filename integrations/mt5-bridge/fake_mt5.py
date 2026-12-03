"""Small MT5-compatible fake for local contract tests only."""
from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace


class FakeMT5:
    ACCOUNT_TRADE_MODE_DEMO = 0
    ACCOUNT_TRADE_MODE_CONTEST = 1
    ACCOUNT_TRADE_MODE_REAL = 2
    POSITION_TYPE_BUY = 0
    POSITION_TYPE_SELL = 1
    ORDER_TYPE_BUY = 0
    ORDER_TYPE_SELL = 1
    TRADE_ACTION_DEAL = 1
    ORDER_TIME_GTC = 0
    ORDER_FILLING_FOK = 0
    ORDER_FILLING_IOC = 1
    TRADE_RETCODE_DONE = 10009
    TRADE_RETCODE_PLACED = 10008
    TRADE_RETCODE_DONE_PARTIAL = 10010
    TRADE_RETCODE_TIMEOUT = 10012
    TRADE_RETCODE_CONNECTION = 10031

    def __init__(self, login=12345678, server="Exness-MT5Trial9"):
        self.login = login
        self.server = server
        self.trade_mode = self.ACCOUNT_TRADE_MODE_DEMO
        self.initialized = False
        self.shutdown_count = 0
        self.account_checks = 0
        self.switch_on_account_check = None
        self.switch_to = None
        self.timeout_after_send = False
        self.order_send_count = 0
        self.positions = []
        self.deals = []
        self.orders = []
        self._ticket = 100
        self.leverage = 2000

    def initialize(self, **_kwargs):
        self.initialized = True
        return True

    def shutdown(self):
        self.shutdown_count += 1
        self.initialized = False

    def account_info(self):
        self.account_checks += 1
        if self.switch_on_account_check == self.account_checks:
            self.trade_mode, self.login, self.server = self.switch_to
        if not self.initialized:
            return None
        return SimpleNamespace(trade_mode=self.trade_mode, login=self.login, server=self.server,
                               balance=1_500.0, equity=1_500.0, currency="USD", leverage=self.leverage)

    def symbol_info(self, symbol):
        if not self.initialized or symbol not in ("EURUSD", "XAUUSD", "EURUSDm", "XAUUSDm", "BTCUSDm", "US500m"):
            return None
        minimum = 0.14 if symbol == "US500m" else 0.01
        return SimpleNamespace(symbol=symbol, volume_min=minimum, volume_step=0.01, volume_max=10.0,
                               trade_contract_size=100_000.0, margin_initial=100.0, digits=5,
                               trade_stops_level=0, point=0.00001, filling_mode=0, leverage=self.leverage)

    def symbol_info_tick(self, symbol):
        if not self.initialized or self.symbol_info(symbol) is None:
            return None
        now = int(datetime.now(timezone.utc).timestamp() * 1000)
        return SimpleNamespace(bid=1.10000, ask=1.10020, time_msc=now)

    def positions_get(self, ticket=None):
        if not self.initialized:
            return None
        rows = [p for p in self.positions if ticket is None or p.ticket == ticket]
        return tuple(rows)

    def history_orders_get(self, _start, _end):
        return tuple(self.orders) if self.initialized else None

    def history_deals_get(self, _start, _end):
        return tuple(self.deals) if self.initialized else None

    def order_send(self, request):
        self.order_send_count += 1
        now = int(datetime.now(timezone.utc).timestamp())
        self._ticket += 1
        order_id = self._ticket
        deal_id = self._ticket + 100_000
        if "position" in request:
            position = next((p for p in self.positions if p.ticket == request["position"]), None)
            if position is None:
                return SimpleNamespace(retcode=10013, comment="invalid position")
            self.positions.remove(position)
            result = SimpleNamespace(retcode=self.TRADE_RETCODE_DONE, deal=deal_id, order=order_id,
                                     position=position.ticket, price=request["price"], volume=request["volume"],
                                     commission=-0.01, magic=request["magic"], time=now)
        else:
            position = SimpleNamespace(ticket=order_id, symbol=request["symbol"],
                                       type=request["type"], volume=request["volume"],
                                       price_open=request["price"], magic=request["magic"],
                                       comment=request["comment"])
            self.positions.append(position)
            result = SimpleNamespace(retcode=self.TRADE_RETCODE_DONE, deal=deal_id, order=order_id,
                                     position=position.ticket, price=request["price"], volume=request["volume"],
                                     commission=-0.01, magic=request["magic"], time=now)
        self.orders.append(SimpleNamespace(ticket=order_id, magic=request["magic"], symbol=request["symbol"]))
        self.deals.append(SimpleNamespace(ticket=deal_id, order=order_id, position_id=result.position,
                                          symbol=request["symbol"], type=request["type"], volume=request["volume"],
                                          entry=1 if "position" in request else 0,
                                          price=request["price"], profit=0.0, commission=-0.01, magic=request["magic"],
                                          comment=request.get("comment", "")))
        if self.timeout_after_send:
            self.timeout_after_send = False
            raise TimeoutError("simulated timeout after accepted send")
        return result
