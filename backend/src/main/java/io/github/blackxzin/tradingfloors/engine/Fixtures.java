package io.github.blackxzin.tradingfloors.engine;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.blackxzin.tradingfloors.broker.BrokerAdapter.SymbolSpec;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Versioned replay data. Every read takes the simulated time: there is deliberately no accessor that returns
 * future prices, headlines or updates.
 */
public final class Fixtures {

    public record Bar(String symbol, String market, Instant time, BigDecimal open, BigDecimal high, BigDecimal low,
                      BigDecimal close, BigDecimal volume, String feed) {
    }

    public record News(String newsId, String headline, String summary, String source, String url,
                       Instant publishedAt, Instant updatedAt, Instant fetchedAt, String feed, List<String> markets) {
    }

    private record Update(Instant updatedAt, String headline, String summary) {
    }

    private record RawNews(String newsId, Instant publishedAt, String headline, String summary, String source,
                           String url, List<String> markets, Update update) {
    }

    private record Spec(String market, BigDecimal contractSize, BigDecimal volumeMin, BigDecimal volumeStep,
                        int leverage) {
    }

    private record Session(int version, Instant startTime, Instant endTime, int stepMinutes, Map<String, Spec> symbols) {
    }

    private record RawBar(String symbol, Instant time, BigDecimal open, BigDecimal high, BigDecimal low,
                          BigDecimal close, BigDecimal volume) {
    }

    public record AgentSeed(String agentId, String name, String personality, String specialty, String symbol) {
    }

    public record Action(int step, String type, String agentId, String activity, String to, String text,
                         List<Model.Ref> refs, String key, String title, String idea, String why, String news,
                         String side, BigDecimal volume, String reason, List<String> toAgents, Model.Ref topic,
                         String phone, String summary, List<Model.CallLine> lines) {
    }

    private record Script(List<AgentSeed> agents, List<Action> actions) {
    }

    private final Session session;
    private final List<RawBar> bars;
    private final List<RawNews> news;
    private final Script script;

    private Fixtures(Session session, List<RawBar> bars, List<RawNews> news, Script script) {
        this.session = session;
        this.bars = bars;
        this.news = news;
        this.script = script;
    }

    public static Fixtures load(Path dir, ObjectMapper mapper) {
        try {
            Session session = mapper.readValue(dir.resolve("session.json").toFile(), Session.class);
            if (session.version() != 1) {
                throw new IllegalStateException("Unsupported fixture version " + session.version());
            }
            return new Fixtures(session,
                    mapper.readValue(dir.resolve("prices.json").toFile(), new TypeReference<List<RawBar>>() { }),
                    mapper.readValue(dir.resolve("news.json").toFile(), new TypeReference<List<RawNews>>() { }),
                    mapper.readValue(dir.resolve("script.json").toFile(), Script.class));
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot load fixtures from " + dir, e);
        }
    }

    public Instant startTime() {
        return session.startTime();
    }

    public Instant endTime() {
        return session.endTime();
    }

    public Instant timeOfStep(int step) {
        return session.startTime().plusSeconds(60L * session.stepMinutes() * step);
    }

    public int totalSteps() {
        return (int) ((session.endTime().getEpochSecond() - session.startTime().getEpochSecond())
                / (60L * session.stepMinutes()));
    }

    public List<AgentSeed> agents() {
        return script.agents();
    }

    public List<Action> actionsAt(int step) {
        return script.actions().stream().filter(a -> a.step() == step).toList();
    }

    public Map<String, SymbolSpec> symbols() {
        Map<String, SymbolSpec> out = new LinkedHashMap<>();
        session.symbols().forEach((s, v) -> out.put(s, new SymbolSpec(s, v.market(), v.contractSize(), v.volumeMin(),
                v.volumeStep(), v.leverage())));
        return out;
    }

    private Bar toBar(RawBar b) {
        return new Bar(b.symbol(), session.symbols().get(b.symbol()).market(), b.time(), b.open(), b.high(), b.low(),
                b.close(), b.volume(), "REPLAY");
    }

    /** Bars of a symbol known at {@code now}, oldest first. */
    public List<Bar> barsUntil(String symbol, Instant now) {
        return bars.stream().filter(b -> b.symbol().equals(symbol) && !b.time().isAfter(now)).map(this::toBar).toList();
    }

    public List<Bar> barsAt(Instant now) {
        return bars.stream().filter(b -> b.time().equals(now)).map(this::toBar).toList();
    }

    public BigDecimal price(String symbol, Instant now) {
        List<Bar> known = barsUntil(symbol, now);
        return known.isEmpty() ? null : known.get(known.size() - 1).close();
    }

    private static News view(RawNews n, Instant now) {
        boolean updated = n.update() != null && !n.update().updatedAt().isAfter(now);
        return new News(n.newsId(), updated ? n.update().headline() : n.headline(),
                updated ? n.update().summary() : n.summary(), n.source(), n.url(), n.publishedAt(),
                updated ? n.update().updatedAt() : null, null, "REPLAY", n.markets());
    }

    /** Headlines published up to {@code now}, newest first, each as it read at that time. */
    public List<News> newsUntil(Instant now) {
        List<News> out = new ArrayList<>(news.stream().filter(n -> !n.publishedAt().isAfter(now))
                .map(n -> view(n, now)).toList());
        out.sort(Comparator.comparing(News::publishedAt).reversed());
        return out;
    }

    /** Headlines published or updated exactly at {@code now}. */
    public List<News> newsAt(Instant now) {
        return news.stream().filter(n -> n.publishedAt().equals(now)
                || (n.update() != null && n.update().updatedAt().equals(now))).map(n -> view(n, now)).toList();
    }
}
