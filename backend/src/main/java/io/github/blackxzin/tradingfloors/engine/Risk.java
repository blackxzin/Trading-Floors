package io.github.blackxzin.tradingfloors.engine;

import io.github.blackxzin.tradingfloors.broker.BrokerAdapter;
import io.github.blackxzin.tradingfloors.broker.BrokerAdapter.SymbolSpec;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Deterministic risk rules. Only the backend decides; nothing here takes input from a client or an LLM. */
public final class Risk {

    private Risk() {
    }

    public static BigDecimal margin(SymbolSpec spec, BigDecimal volume, BigDecimal price) {
        return volume.multiply(spec.contractSize()).multiply(price)
                .divide(BigDecimal.valueOf(spec.leverage()), 2, RoundingMode.UP);
    }

    public static BigDecimal pnl(String side, BigDecimal entry, BigDecimal exit, BigDecimal volume, SymbolSpec spec) {
        BigDecimal diff = "BUY".equals(side) ? exit.subtract(entry) : entry.subtract(exit);
        return diff.multiply(volume).multiply(spec.contractSize()).setScale(2, RoundingMode.HALF_UP);
    }

    /**
     * Broker-side stop of an opening order: the price at which this position alone would lose what is left of the
     * round's maximum loss. Rounded towards the entry (tighter). Null when nothing is left to lose.
     */
    public static BigDecimal stopLoss(String side, BigDecimal price, BigDecimal volume, SymbolSpec spec,
            BigDecimal lossLeft) {
        if (price == null || lossLeft == null || lossLeft.signum() <= 0) {
            return null;
        }
        BigDecimal distance = lossLeft.divide(volume.multiply(spec.contractSize()), 5, RoundingMode.DOWN);
        BigDecimal stop = "BUY".equals(side) ? price.subtract(distance) : price.add(distance);
        return distance.signum() > 0 && stop.signum() > 0 ? stop : null;
    }

    private static Model.Rejection no(String code, String message) {
        return new Model.Rejection(code, message);
    }

    /** Reduce-only close decided by the backend: only an uncertain or real account or a missing quote stops it. */
    static Model.Rejection checkForcedClose(BigDecimal price, BrokerAdapter.Status broker) {
        if (broker.accountMode() == BrokerAdapter.AccountMode.REAL) {
            return no("REAL_ACCOUNT", "Conta real detectada: ordens recusadas.");
        }
        if (!broker.acceptingOrders() || price == null || price.signum() <= 0) {
            return no("ACCOUNT_STATE_UNCERTAIN", "Estado da conta incerto: ordens suspensas.");
        }
        return null;
    }

    /** @return {@code null} when the order may be sent */
    public static Model.Rejection check(Model.World world, Model.Agent agent, SymbolSpec spec, BigDecimal volume,
            BigDecimal price, boolean closing, BrokerAdapter.Status broker) {
        if (broker.accountMode() == BrokerAdapter.AccountMode.REAL) {
            return no("REAL_ACCOUNT", "Conta real detectada: ordens recusadas.");
        }
        if (!broker.acceptingOrders()) {
            return no("ACCOUNT_STATE_UNCERTAIN", "Estado da conta incerto: ordens suspensas.");
        }
        if (world.globalPause) {
            return no("GLOBAL_PAUSE", "Pausa global de novas ordens.");
        }
        Model.Budget budget = world.budgets.get(agent.agentId);
        if (!closing && budget.maxLoss != null && budget.lossUsed.compareTo(budget.maxLoss) >= 0) {
            return no("MAX_LOSS", "Perda máxima da rodada (" + budget.maxLoss + ") atingida.");
        }
        if (agent.state.equals("PAUSED")) {
            return no("AGENT_PAUSED", "Agente em pausa.");
        }
        if (!closing && agent.state.equals("REVIEW")) {
            return no("AGENT_IN_REVIEW", "Agente em revisão não envia ordens.");
        }
        if (spec == null || spec.volumeStep() == null || spec.volumeStep().signum() <= 0 || price == null
                || price.signum() <= 0) {
            return no("ACCOUNT_STATE_UNCERTAIN", "Sem cotação para o símbolo.");
        }
        if (volume == null || volume.compareTo(spec.volumeMin()) < 0) {
            return no("VOLUME_MIN", "Volume abaixo do mínimo " + spec.volumeMin() + ".");
        }
        if (volume.remainder(spec.volumeStep()).signum() != 0) {
            return no("VOLUME_STEP", "Volume fora do passo " + spec.volumeStep() + ".");
        }
        if (closing) {
            return null;
        }
        if (!world.portfolios.get(agent.agentId).positions.isEmpty()) {
            return no("AGENT_LIMIT", "Já existe uma posição aberta para o agente.");
        }
        BigDecimal needed = margin(spec, volume, price);
        BigDecimal limit = budget.limit;
        if (agent.state.equals("CAUTIOUS")) {
            limit = limit.multiply(world.rules.cautiousFactor).setScale(2, RoundingMode.DOWN);
        }
        if (needed.compareTo(limit) > 0) {
            return no("AGENT_LIMIT", "Margem " + needed + " acima do limite do agente " + limit + ".");
        }
        BigDecimal used = world.portfolios.values().stream().map(p -> p.marginUsed)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (used.add(needed).compareTo(world.rules.globalLimit) > 0) {
            return no("GLOBAL_LIMIT", "Margem agregada passaria do limite global " + world.rules.globalLimit + ".");
        }
        // LIVE: what the broker says the account is worth; replay: the simulated account
        BigDecimal equity = "LIVE".equals(world.mode)
                ? world.brokerEquity == null ? BigDecimal.ZERO : world.brokerEquity
                : world.portfolios.values().stream().map(p -> p.realizedPnl.subtract(p.fees).add(p.unrealizedPnl))
                        .reduce(Engine.SIMULATED_BALANCE, BigDecimal::add);
        if (used.add(needed).compareTo(equity) > 0) {
            return no("MARGIN", "Margem livre da conta insuficiente.");
        }
        return null;
    }
}
