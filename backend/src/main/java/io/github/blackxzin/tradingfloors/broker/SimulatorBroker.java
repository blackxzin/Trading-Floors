package io.github.blackxzin.tradingfloors.broker;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Deterministic internal simulator: immediate full fill at market price moved against the trader by half the
 * spread plus slippage; fee on notional. Costs are configurable in basis points.
 */
public class SimulatorBroker implements BrokerAdapter {

    private static final BigDecimal BPS = new BigDecimal("10000");

    private final BigDecimal spreadBps;
    private final BigDecimal slippageBps;
    private final BigDecimal feeBps;
    private final Map<String, Fill> fills = new ConcurrentHashMap<>();

    public SimulatorBroker(BigDecimal spreadBps, BigDecimal slippageBps, BigDecimal feeBps) {
        this.spreadBps = spreadBps;
        this.slippageBps = slippageBps;
        this.feeBps = feeBps;
    }

    @Override
    public Status status() {
        return new Status("SIMULATOR", true, AccountMode.DEMO, true, "Simulador interno (sem dinheiro real).");
    }

    @Override
    public Fill submit(Request r, SymbolSpec spec) {
        return fills.computeIfAbsent(r.clientOrderId(), id -> {
            BigDecimal adverse = spreadBps.divide(new BigDecimal("2"), MathContext.DECIMAL64).add(slippageBps)
                    .divide(BPS, MathContext.DECIMAL64);
            BigDecimal factor = "BUY".equals(r.side()) ? BigDecimal.ONE.add(adverse) : BigDecimal.ONE.subtract(adverse);
            BigDecimal price = r.marketPrice().multiply(factor).setScale(5, RoundingMode.HALF_UP);
            BigDecimal fee = price.multiply(r.volume()).multiply(spec.contractSize()).multiply(feeBps)
                    .divide(BPS, 2, RoundingMode.HALF_UP);
            return new Fill("fill_" + id, price, r.volume(), fee, r.time(),
                    r.positionId() == null ? id : r.positionId());
        });
    }

    @Override
    public Optional<Fill> find(String clientOrderId) {
        return Optional.ofNullable(fills.get(clientOrderId));
    }
}
