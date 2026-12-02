package io.github.blackxzin.tradingfloors.broker;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;

/**
 * Broker boundary. Implementations must fail closed: only a verified DEMO account with a known state may
 * accept orders, and {@link #submit} must be idempotent by {@code clientOrderId} (never blind retry:
 * reconcile with {@link #find} first).
 */
public interface BrokerAdapter {

    enum AccountMode { DEMO, REAL, UNKNOWN }

    record Status(String broker, boolean connected, AccountMode accountMode, boolean stateCertain, String message) {
        public boolean acceptingOrders() {
            return connected && accountMode == AccountMode.DEMO && stateCertain;
        }
    }

    record SymbolSpec(String symbol, String market, BigDecimal contractSize, BigDecimal volumeMin,
                      BigDecimal volumeStep, int leverage) {
    }

    record Request(String clientOrderId, String symbol, String side, BigDecimal volume, BigDecimal marketPrice,
                   Instant time) {
    }

    record Fill(String fillId, BigDecimal price, BigDecimal volume, BigDecimal fee, Instant time) {
    }

    Status status();

    Fill submit(Request request, SymbolSpec spec);

    Optional<Fill> find(String clientOrderId);
}
