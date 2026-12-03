package io.github.blackxzin.tradingfloors.engine;

import io.github.blackxzin.tradingfloors.broker.BrokerAdapter;
import io.github.blackxzin.tradingfloors.broker.BrokerAdapter.Quote;
import io.github.blackxzin.tradingfloors.broker.BrokerAdapter.SymbolSpec;

import java.math.BigDecimal;
import java.math.MathContext;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Live quotes and the bars sampled from them. {@link #refresh} calls the broker and must run outside the engine
 * lock; the maps are concurrent. Bars are kept in memory: after a restart the signal waits for new ones.
 */
final class LiveMarket {

    private static final int KEPT_BARS = 500;

    record MarketPrice(String symbol, String market, BigDecimal bid, BigDecimal ask, BigDecimal price,
                       BigDecimal change, String displaySymbol, Instant time, String source, String feed,
                       String freshness, Long ageSeconds) { }

    private final LiveSettings settings;
    private final Map<String, Quote> quotes = new ConcurrentHashMap<>();
    private final Map<String, SymbolSpec> specs = new ConcurrentHashMap<>();
    private final Map<String, BigDecimal> changes = new ConcurrentHashMap<>();
    private final Map<String, List<Fixtures.Bar>> bars = new ConcurrentHashMap<>();
    private final Map<String, Fixtures.Bar> forming = new ConcurrentHashMap<>();

    LiveMarket(LiveSettings settings) {
        this.settings = settings;
    }

    /** A symbol that fails keeps its last quote, which goes stale by itself. */
    void refresh(BrokerAdapter broker) {
        for (String symbol : settings.symbols()) {
            try {
                broker.symbol(symbol).ifPresent(s -> specs.put(symbol, s));
                broker.quote(symbol).ifPresent(q -> {
                    Quote previous = quotes.put(symbol, q);
                    if (previous != null && previous.time() != null && q.time() != null
                            && q.time().isAfter(previous.time()) && previous.bid() != null && previous.ask() != null
                            && q.bid() != null && q.ask() != null) {
                        BigDecimal oldMid = previous.bid().add(previous.ask()).divide(BigDecimal.valueOf(2), MathContext.DECIMAL64);
                        BigDecimal newMid = q.bid().add(q.ask()).divide(BigDecimal.valueOf(2), MathContext.DECIMAL64);
                        changes.put(symbol, newMid.subtract(oldMid));
                    }
                });
            } catch (RuntimeException e) {
                // Preserve last value for display as stale; fresh() still blocks its use for trading.
            }
        }
    }

    List<MarketPrice> prices(Instant now, String source, boolean verified) {
        List<MarketPrice> out = new ArrayList<>();
        for (String symbol : settings.symbols()) {
            Quote q = quotes.get(symbol);
            SymbolSpec spec = specs.get(symbol);
            if (q == null || q.time() == null) {
                out.add(new MarketPrice(symbol, spec == null ? null : spec.market(), null, null, null,
                        null, settings.displaySymbols().getOrDefault(symbol, symbol), null, source,
                        "DELAYED", "UNAVAILABLE", null));
                continue;
            }
            long age = Duration.between(q.time(), now).getSeconds();
            boolean quoteFresh = age >= 0 && age <= settings.maxQuoteAge().toSeconds()
                    && q.bid() != null && q.ask() != null && q.bid().signum() > 0
                    && q.ask().compareTo(q.bid()) >= 0;
            String freshness = !quoteFresh ? "STALE" : verified ? "FRESH" : "UNVERIFIED";
            String feed = quoteFresh && verified ? "LIVE" : "DELAYED";
            BigDecimal mid = q.bid() != null && q.ask() != null && q.ask().compareTo(q.bid()) >= 0
                    ? q.bid().add(q.ask()).divide(BigDecimal.valueOf(2), MathContext.DECIMAL64) : null;
            out.add(new MarketPrice(symbol, spec == null ? null : spec.market(), q.bid(), q.ask(), mid,
                    changes.get(symbol), settings.displaySymbols().getOrDefault(symbol, symbol), q.time(),
                    source, feed, freshness, age));
        }
        return List.copyOf(out);
    }

    SymbolSpec spec(String symbol) {
        return symbol == null ? null : specs.get(symbol);
    }

    private Quote fresh(String symbol, Instant now) {
        Quote q = symbol == null ? null : quotes.get(symbol);
        if (q == null || q.bid() == null || q.ask() == null || q.time() == null || q.bid().signum() <= 0
                || q.ask().compareTo(q.bid()) < 0
                || q.time().isAfter(now)
                || Duration.between(q.time(), now).compareTo(settings.maxQuoteAge()) > 0) {
            return null;
        }
        return q;
    }

    /** The side of the book an order would fill at; mid price when {@code side} is null. Null without a quote. */
    BigDecimal price(String symbol, String side, Instant now) {
        Quote q = fresh(symbol, now);
        if (q == null) {
            return null;
        }
        if (side == null) {
            return q.bid().add(q.ask()).divide(BigDecimal.valueOf(2), MathContext.DECIMAL64);
        }
        return "BUY".equals(side) ? q.ask() : q.bid();
    }

    boolean tradable(String symbol, Instant now) {
        Quote q = fresh(symbol, now);
        if (q == null || !settings.symbols().contains(symbol) || spec(symbol) == null) {
            return false;
        }
        BigDecimal spreadBps = q.ask().subtract(q.bid()).multiply(BigDecimal.valueOf(10_000))
                .divide(price(symbol, null, now), MathContext.DECIMAL64);
        return spreadBps.compareTo(settings.maxSpreadBps()) <= 0;
    }

    /** Adds the current mid prices to the forming bars. @return the bars that this call closed */
    List<Fixtures.Bar> sample(Instant now) {
        List<Fixtures.Bar> closed = new ArrayList<>();
        long length = settings.barLength().toMillis();
        Instant start = Instant.ofEpochMilli(now.toEpochMilli() / length * length);
        for (String symbol : settings.symbols()) {
            BigDecimal mid = price(symbol, null, now);
            Fixtures.Bar bar = forming.get(symbol);
            if (bar != null && bar.time().isBefore(start)) {
                List<Fixtures.Bar> list = new ArrayList<>(bars.getOrDefault(symbol, List.of()));
                list.add(bar);
                if (list.size() > KEPT_BARS) {
                    list.remove(0);
                }
                bars.put(symbol, List.copyOf(list));
                closed.add(bar);
                forming.remove(symbol);
                bar = null;
            }
            SymbolSpec spec = spec(symbol);
            if (mid == null || spec == null) {
                continue;
            }
            forming.put(symbol, bar == null
                    ? new Fixtures.Bar(symbol, spec.market(), start, mid, mid, mid, mid, BigDecimal.ZERO, "LIVE")
                    : new Fixtures.Bar(symbol, bar.market(), bar.time(), bar.open(), bar.high().max(mid),
                            bar.low().min(mid), mid, BigDecimal.ZERO, "LIVE"));
        }
        return closed;
    }

    List<Fixtures.Bar> bars(String symbol) {
        return symbol == null ? List.of() : bars.getOrDefault(symbol, List.of());
    }
}
