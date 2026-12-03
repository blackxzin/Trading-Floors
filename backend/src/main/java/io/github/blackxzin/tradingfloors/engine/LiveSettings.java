package io.github.blackxzin.tradingfloors.engine;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;

/**
 * LIVE mode limits, from {@code trading.live.*}. No route changes them.
 *
 * @param floors       only agents on these floors trade at the broker
 * @param symbols      only these may be opened
 * @param maxSpreadBps no opening order above this spread
 * @param maxDailyLoss account equity lost in one UTC day that latches the global pause and closes everything
 * @param barLength    length of one signal bar; a round is {@code rules.roundSteps} bars
 * @param unknownGrace how long an unanswered order stays UNKNOWN before "the broker has no record" is accepted
 * @param maxQuoteAge  older quotes count as no quote
 */
public record LiveSettings(List<String> floors, List<String> symbols, BigDecimal maxSpreadBps, BigDecimal maxDailyLoss, Duration barLength,
        Duration unknownGrace, Duration maxQuoteAge) {

    public LiveSettings {
        if (floors == null || !Engine.FLOORS.containsAll(floors) || symbols == null || symbols.isEmpty() || maxSpreadBps.signum() <= 0 || maxDailyLoss.signum() <= 0
                || barLength.toMillis() <= 0 || unknownGrace.isNegative() || maxQuoteAge.toMillis() <= 0) {
            throw new IllegalStateException("Invalid live settings");
        }
        floors = List.copyOf(floors);
        symbols = List.copyOf(symbols);
    }
}
