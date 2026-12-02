package io.github.blackxzin.tradingfloors.broker;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;

/**
 * Broker boundary. Implementations must fail closed: only a verified DEMO account with a known state may
 * accept orders, and {@link #submit} must be idempotent by {@code clientOrderId} (never blind retry:
 * reconcile with {@link #find} first).
 *
 * <p>Caller's sequence for any external broker: (1) persist {@code clientOrderId} and commit; (2) check
 * {@link #status} accepts orders; (3) {@code submit} outside any transaction or engine lock; (4) with no
 * answer, mark UNKNOWN, block new orders and reconcile with {@code find}. The phase 1 engine only does this
 * for the in-memory simulator inside one transaction (see ADR 002).
 */
public interface BrokerAdapter {

    /** Only DEMO may trade. Adapters map MT5 CONTEST, a null or unrecognised mode and any error to UNKNOWN. */
    enum AccountMode { DEMO, REAL, UNKNOWN }

    /** The only brokers allowed to receive orders. */
    java.util.Set<String> ALLOWED_BROKERS = java.util.Set.of("SIMULATOR", "EXNESS_DEMO", "BINANCE_TESTNET");

    record Status(String broker, boolean connected, AccountMode accountMode, boolean stateCertain, String message) {
        public boolean acceptingOrders() {
            return broker != null && ALLOWED_BROKERS.contains(broker) && connected
                    && accountMode == AccountMode.DEMO && stateCertain;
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
