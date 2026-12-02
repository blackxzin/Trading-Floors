package io.github.blackxzin.tradingfloors.engine;

import io.github.blackxzin.tradingfloors.broker.BrokerAdapter.SymbolSpec;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

/** Deterministic momentum rule: long for one bar when the close is above the close three bars earlier. */
final class Backtest {

    private Backtest() {
    }

    static Model.Metrics momentum(List<Fixtures.Bar> bars, SymbolSpec spec) {
        BigDecimal net = new BigDecimal("0.00");
        BigDecimal peak = net;
        BigDecimal drawdown = net;
        int trades = 0;
        int wins = 0;
        for (int i = 3; i + 1 < bars.size(); i++) {
            if (bars.get(i).close().compareTo(bars.get(i - 3).close()) <= 0) {
                continue;
            }
            BigDecimal pnl = Risk.pnl("BUY", bars.get(i).close(), bars.get(i + 1).close(), spec.volumeMin(), spec);
            trades++;
            wins += pnl.signum() > 0 ? 1 : 0;
            net = net.add(pnl);
            peak = peak.max(net);
            drawdown = drawdown.max(peak.subtract(net));
        }
        BigDecimal winRate = trades == 0 ? new BigDecimal("0.00")
                : BigDecimal.valueOf(wins).divide(BigDecimal.valueOf(trades), 2, RoundingMode.HALF_UP);
        return new Model.Metrics(trades, net, drawdown, winRate);
    }
}
