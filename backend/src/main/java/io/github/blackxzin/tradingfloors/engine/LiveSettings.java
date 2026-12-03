package io.github.blackxzin.tradingfloors.engine;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;
import java.util.Map;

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
 * @param agentBudget fixed virtual allocation per live agent
 * @param maxAgentLoss hard loss cap per agent round
 */
public record LiveSettings(List<String> floors, List<String> symbols, BigDecimal maxSpreadBps, BigDecimal maxDailyLoss, Duration barLength,
        Duration unknownGrace, Duration maxQuoteAge, Map<String, String> displaySymbols,
        BigDecimal agentBudget, BigDecimal maxAgentLoss) {

    public LiveSettings(List<String> floors, List<String> symbols, BigDecimal maxSpreadBps,
            BigDecimal maxDailyLoss, Duration barLength, Duration unknownGrace, Duration maxQuoteAge) {
        this(floors, symbols, maxSpreadBps, maxDailyLoss, barLength, unknownGrace, maxQuoteAge, Map.of(), null, null);
    }

    public LiveSettings(List<String> floors, List<String> symbols, BigDecimal maxSpreadBps,
            BigDecimal maxDailyLoss, Duration barLength, Duration unknownGrace, Duration maxQuoteAge,
            Map<String, String> displaySymbols) {
        this(floors, symbols, maxSpreadBps, maxDailyLoss, barLength, unknownGrace, maxQuoteAge,
                displaySymbols, null, null);
    }

    public LiveSettings {
        if (floors == null || !Engine.FLOORS.containsAll(floors) || symbols == null || symbols.isEmpty() || maxSpreadBps.signum() <= 0 || maxDailyLoss.signum() <= 0
                || barLength.toMillis() <= 0 || unknownGrace.isNegative() || maxQuoteAge.toMillis() <= 0
                || (agentBudget == null) != (maxAgentLoss == null)
                || (agentBudget != null && (agentBudget.signum() <= 0 || maxAgentLoss.signum() <= 0
                || maxAgentLoss.compareTo(agentBudget) > 0))) {
            throw new IllegalStateException("Invalid live settings");
        }
        floors = List.copyOf(floors);
        symbols = List.copyOf(symbols);
        displaySymbols = displaySymbols == null ? Map.of() : Map.copyOf(displaySymbols);
    }
}
