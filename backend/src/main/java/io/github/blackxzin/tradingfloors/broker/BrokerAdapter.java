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

    /**
     * @param symbol          canonical name (BTCUSD, XAUUSD...); the adapter maps broker suffixes
     * @param stopLossPrice   broker-side stop; always set on opening orders, null on closes
     * @param takeProfitPrice optional
     * @param positionId      null opens; otherwise a reduce-only close of exactly this broker position (never opens)
     */
    record Request(String clientOrderId, String symbol, String side, BigDecimal volume, BigDecimal marketPrice,
                   Instant time, BigDecimal stopLossPrice, BigDecimal takeProfitPrice, String positionId) {
    }

    /** {@code positionId} is the broker position opened or closed by this fill. */
    record Fill(String fillId, BigDecimal price, BigDecimal volume, BigDecimal fee, Instant time, String positionId) {
    }

    record Quote(String symbol, BigDecimal bid, BigDecimal ask, Instant time) {
    }

    /** {@code clientOrderId} of the opening order, or null if the broker position cannot be attributed. */
    record BrokerPosition(String positionId, String clientOrderId, String symbol, String side, BigDecimal volume,
                          BigDecimal openPrice) {
    }

    record Account(BigDecimal balance, BigDecimal equity) {
    }

    /** The order was definitely NOT executed. Any other exception from {@link #submit} means UNKNOWN. */
    class Rejected extends RuntimeException {
        public Rejected(String message) {
            super(message);
        }
    }

    Status status();

    Fill submit(Request request, SymbolSpec spec);

    /** The opening or closing fill of this order, empty if the broker has none; throws if it cannot tell. */
    Optional<Fill> find(String clientOrderId);

    // ---- live mode only: external brokers override all of these; they throw when the answer is unknown ----

    default Optional<Quote> quote(String symbol) {
        return Optional.empty();
    }

    default Optional<SymbolSpec> symbol(String symbol) {
        return Optional.empty();
    }

    /** All open positions of the account. Never return an empty list on failure: throw. */
    default java.util.List<BrokerPosition> positions() {
        return java.util.List.of();
    }

    default Optional<Account> account() {
        return Optional.empty();
    }

    /** The deal that closed this position (stop loss, manual close...), empty while it is open. */
    default Optional<Fill> closingFill(String positionId) {
        return Optional.empty();
    }
}
