package io.github.blackxzin.tradingfloors.engine;

import io.github.blackxzin.tradingfloors.broker.BrokerAdapter;
import io.github.blackxzin.tradingfloors.broker.BrokerAdapter.SymbolSpec;
import io.github.blackxzin.tradingfloors.engine.Model.Agent;
import io.github.blackxzin.tradingfloors.engine.Model.AgentRecord;
import io.github.blackxzin.tradingfloors.engine.Model.Allocation;
import io.github.blackxzin.tradingfloors.engine.Model.Round;
import io.github.blackxzin.tradingfloors.engine.Model.Budget;
import io.github.blackxzin.tradingfloors.engine.Model.Criterion;
import io.github.blackxzin.tradingfloors.engine.Model.Desk;
import io.github.blackxzin.tradingfloors.engine.Model.Hypothesis;
import io.github.blackxzin.tradingfloors.engine.Model.Message;
import io.github.blackxzin.tradingfloors.engine.Model.Order;
import io.github.blackxzin.tradingfloors.engine.Model.Portfolio;
import io.github.blackxzin.tradingfloors.engine.Model.Position;
import io.github.blackxzin.tradingfloors.engine.Model.Ref;
import io.github.blackxzin.tradingfloors.engine.Model.TestRun;
import io.github.blackxzin.tradingfloors.engine.Model.World;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;
import java.util.function.Supplier;

/**
 * Source of truth. Every change runs in one database transaction that stores the new state and its events;
 * events are published only after commit. All access is serialised on this object.
 */
public class Engine {

    public static final List<String> FLOORS = List.of("LAB", "SIM_DESK", "EXNESS_DEMO", "SENIOR");
    public static final List<Integer> SPEEDS = List.of(1, 2, 5, 10, 60);
    static final BigDecimal INITIAL_BALANCE = new BigDecimal("1800.00");
    private static final List<String> ROOKIE_PRIORITY =
            List.of("SILVER", "STOCKS", "CRYPTO", "GOLD", "FOREX", "INDICES");
    private static final Map<String, String> MARKET_FOLDER = Map.of("CRYPTO", "cripto", "GOLD", "ouro", "SILVER",
            "prata", "FOREX", "forex", "STOCKS", "acoes", "INDICES", "indices");
    private static final List<String> ROOKIE_NAMES = List.of("Nina", "Davi", "Rosa", "Enzo", "Malu", "Ivo");

    public record Published(String sessionId, long seq, String envelope) {
    }

    private final Store store;
    private final Fixtures fixtures;
    private final VaultService vault;
    private final BrokerAdapter broker;
    private final Clock clock;
    private final Map<String, SymbolSpec> symbols;
    private final List<Consumer<List<Published>>> listeners = new CopyOnWriteArrayList<>();
    private final List<Published> outbox = new ArrayList<>();
    private final Model.Rules rules;
    private World world;
    private double accumulated;

    public Engine(Store store, Fixtures fixtures, VaultService vault, BrokerAdapter broker, Clock clock) {
        this(store, fixtures, vault, broker, clock, new Model.Rules());
    }

    public Engine(Store store, Fixtures fixtures, VaultService vault, BrokerAdapter broker, Clock clock,
            Model.Rules rules) {
        rules.validate(INITIAL_BALANCE, FLOORS.size() * 4);
        this.rules = rules;
        this.store = store;
        this.fixtures = fixtures;
        this.vault = vault;
        this.broker = broker;
        this.clock = clock;
        this.symbols = fixtures.symbols();
        world = store.latest().orElse(null);
        if (world != null && world.round != null) {
            world.rules.validate(INITIAL_BALANCE, FLOORS.size() * 4);
        }
        // a session stored by an older version has no round: start a new one
        if (world == null || world.round == null) {
            restart();
        } else if (world.status.equals("RUNNING")) {
            // a restarted server never resumes by itself
            change(() -> {
                world.status = "PAUSED";
                emit("SESSION_CHANGED", null, null, map("replay", world.getReplay()));
            });
        }
    }

    public void subscribe(Consumer<List<Published>> listener) {
        listeners.add(listener);
    }

    // ------------------------------------------------------------------ transaction

    private void change(Runnable work) {
        String previous = world == null ? null : world.sessionId;
        outbox.clear();
        try {
            store.transaction(() -> {
                work.run();
                store.save(world);
            });
        } catch (RuntimeException e) {
            outbox.clear();
            world = store.latest().orElse(null);
            throw e;
        }
        List<Published> done = List.copyOf(outbox);
        outbox.clear();
        if (previous != null && !previous.equals(world.sessionId)) {
            done = List.of(new Published(previous, -1, "{\"type\":\"RESYNC_REQUIRED\"}"));
        }
        for (Consumer<List<Published>> l : listeners) {
            l.accept(done);
        }
    }

    private String emit(String type, String agentId, String correlationId, Object data) {
        long seq = ++world.lastSeq;
        String eventId = "evt_" + world.sessionId.substring(4) + "_" + seq;
        Map<String, Object> envelope = map("seq", seq, "eventId", eventId, "type", type, "v", 1,
                "sessionId", world.sessionId, "simTime", world.simTime, "recordedAt", Instant.now(clock),
                "agentId", agentId, "correlationId", correlationId, "causationId", null, "data", data);
        String json = store.json(envelope);
        store.jdbc.update("INSERT INTO tf_event (session_id, seq, event_id, envelope) VALUES (?, ?, ?, ?)",
                world.sessionId, seq, eventId, json);
        outbox.add(new Published(world.sessionId, seq, json));
        return eventId;
    }

    // ------------------------------------------------------------------ replay commands

    public synchronized void restart() {
        change(() -> {
            World w = new World();
            w.sessionId = "ses_" + UUID.randomUUID().toString().substring(0, 8);
            w.startTime = fixtures.startTime();
            w.endTime = fixtures.endTime();
            w.simTime = w.startTime;
            w.rules = rules;
            w.round = round(w, 1);
            for (String floor : FLOORS) {
                for (int i = 0; i < 4; i++) {
                    Desk d = new Desk();
                    d.deskId = "desk_" + floor.toLowerCase() + "_" + (i + 1);
                    d.floor = floor;
                    d.index = i;
                    w.desks.add(d);
                }
            }
            world = w;
            int index = 0;
            for (Fixtures.AgentSeed seed : fixtures.agents()) {
                hire(seed.agentId(), seed.name(), seed.personality(), seed.specialty(), seed.symbol(),
                        w.desks.get(index++).deskId);
            }
            accumulated = 0;
        });
    }

    private Round round(World w, int index) {
        int from = (index - 1) * w.rules.roundSteps;
        return new Round("round_" + index, index, fixtures.timeOfStep(from),
                fixtures.timeOfStep(Math.min(from + w.rules.roundSteps, fixtures.totalSteps())), "OPEN");
    }

    private Agent hire(String id, String name, String personality, String specialty, String symbol, String deskId) {
        Agent a = new Agent();
        a.agentId = id;
        a.name = name;
        a.personality = personality;
        a.specialty = specialty;
        a.symbol = symbol;
        a.floor = "LAB";
        a.deskId = deskId;
        a.strategyId = symbol == null ? null : "str_momentum_" + specialty.toLowerCase();
        a.joinedAt = world.simTime;
        a.noteRef = "Agentes/" + world.sessionId + "/" + id + ".md";
        world.agents.add(a);
        Portfolio p = new Portfolio();
        p.agentId = id;
        p.virtualBalance = world.rules.initialLimit;
        world.portfolios.put(id, p);
        Budget b = new Budget();
        b.agentId = id;
        b.roundId = world.round.roundId();
        setLimit(b, world.rules.initialLimit);
        b.balance = b.limit;
        b.effectiveLimit = b.limit;
        world.budgets.put(id, b);
        world.records.put(id, new AgentRecord());
        effective(a);
        vault.write(a.noteRef, frontmatter("agente_" + id, "agente", id, specialty, "backend"),
                "# " + VaultService.clean(name) + "\n\n- Personalidade: " + VaultService.clean(personality)
                        + "\n- Especialidade: " + specialty + "\n");
        return a;
    }

    public synchronized void play() {
        setStatus("RUNNING");
    }

    public synchronized void pause() {
        setStatus("PAUSED");
    }

    private void setStatus(String status) {
        if (world.status.equals("FINISHED") || world.status.equals(status)) {
            return;
        }
        change(() -> {
            world.status = status;
            emit("SESSION_CHANGED", null, null, map("replay", world.getReplay()));
        });
    }

    public synchronized void speed(int speed) {
        if (!SPEEDS.contains(speed)) {
            throw new InvalidRequest("speed deve ser um de " + SPEEDS);
        }
        change(() -> {
            world.speed = speed;
            emit("SESSION_CHANGED", null, null, map("replay", world.getReplay()));
        });
    }

    public synchronized void step(int steps) {
        if (steps < 1 || steps > 1000) {
            throw new InvalidRequest("steps deve ficar entre 1 e 1000");
        }
        if (world.status.equals("FINISHED")) {
            return;
        }
        change(() -> {
            for (int i = 0; i < steps && !world.status.equals("FINISHED"); i++) {
                advance();
            }
            emit("CLOCK_TICK", null, null, map("replay", world.getReplay()));
        });
    }

    /** Called every 250 ms; {@code speed} is simulation steps per real second. */
    public synchronized void tick() {
        if (!world.status.equals("RUNNING")) {
            return;
        }
        accumulated += world.speed * 0.25;
        int n = (int) accumulated;
        if (n > 0) {
            accumulated -= n;
            step(n);
        }
    }

    private void advance() {
        world.step++;
        world.simTime = fixtures.timeOfStep(world.step);
        for (Fixtures.Bar bar : fixtures.barsAt(world.simTime)) {
            emit("PRICE_BAR", null, null, bar);
        }
        for (Fixtures.News news : fixtures.newsAt(world.simTime)) {
            emit("NEWS_RECEIVED", null, news.newsId(), map("news", news));
        }
        markToMarket();
        for (Fixtures.Action action : fixtures.actionsAt(world.step)) {
            apply(action);
        }
        if (world.step % world.rules.roundSteps == 0 || world.step >= fixtures.totalSteps()) {
            closeRound();
            if (world.step < fixtures.totalSteps()) {
                openRound();
            }
        }
        if (world.step >= fixtures.totalSteps()) {
            world.status = "FINISHED";
            emit("SESSION_CHANGED", null, null, map("replay", world.getReplay()));
        }
    }

    private void apply(Fixtures.Action x) {
        Agent a = world.agent(x.agentId());
        if (a == null) {
            return;
        }
        switch (x.type()) {
            case "activity" -> activity(a, x.activity(), null);
            case "message" -> message(a, x.to(), x.text(), x.refs() == null ? List.of() : x.refs());
            case "hypothesis" -> hypothesis(a, x);
            case "test" -> startTest(a, x.key());
            case "testEnd" -> finishTest(a, x.key());
            case "open" -> open(a, x);
            case "close" -> close(a, x.reason());
            case "call" -> startCall(a, x);
            case "callEnd" -> endCall(x);
            default -> throw new IllegalStateException("Unknown fixture action " + x.type());
        }
    }

    private void activity(Agent a, String activity, String target) {
        a.activity = activity;
        emit("AGENT_ACTIVITY_CHANGED", a.agentId, null, map("activity", activity, "targetAgentId", target));
    }

    private void message(Agent from, String to, String text, List<Ref> refs) {
        Message m = new Message(world.nextId("msg"), from.agentId, to, text, refs, world.simTime);
        world.messages.add(m);
        emit("MESSAGE_POSTED", from.agentId, m.messageId(), map("message", m));
        diary(from, "Conversa: " + text);
    }

    // ------------------------------------------------------------------ phone calls (social only: no orders)

    private Model.Call call(String callId) {
        return world.calls.stream().filter(c -> c.callId.equals(callId)).findFirst().orElse(null);
    }

    private String callId(String key) {
        return "call_" + world.sessionId.substring(4) + "_" + key;
    }

    private boolean onCall(String agentId) {
        return world.calls.stream().anyMatch(c -> c.endedAt == null
                && (c.fromAgentId.equals(agentId) || c.toAgentIds.contains(agentId)));
    }

    /** The topic as it can be referenced now, or null if it does not exist yet (no lookahead). */
    private Ref topic(Ref raw) {
        return switch (raw.kind()) {
            case "NEWS" -> fixtures.newsUntil(world.simTime).stream().anyMatch(n -> n.newsId().equals(raw.id()))
                    ? raw : null;
            case "HYPOTHESIS" -> hypothesisByKey(raw.id()) == null ? null
                    : new Ref("HYPOTHESIS", hypothesisByKey(raw.id()).hypothesisId);
            default -> null;
        };
    }

    /** Idempotent by callId: repeating the same action creates nothing. */
    void startCall(Agent from, Fixtures.Action x) {
        String id = callId(x.key());
        Ref topic = topic(x.topic());
        List<String> to = x.toAgents().stream()
                .filter(t -> world.agent(t) != null && !t.equals(from.agentId) && !onCall(t)).distinct().toList();
        if (call(id) != null || topic == null || to.isEmpty() || onCall(from.agentId)) {
            return;
        }
        store.jdbc.update("INSERT INTO tf_call (call_id, session_id) VALUES (?, ?)", id, world.sessionId);
        Model.Call c = new Model.Call();
        c.callId = id;
        c.fromAgentId = from.agentId;
        c.toAgentIds = new ArrayList<>(to);
        c.topic = topic;
        c.fromPhone = x.phone();
        c.startedAt = world.simTime;
        world.calls.add(c);
        emit("CALL_STARTED", from.agentId, id, map("callId", id, "fromAgentId", c.fromAgentId, "toAgentIds",
                c.toAgentIds, "topic", topic, "fromPhone", c.fromPhone, "at", c.startedAt));
        activity(from, "TALKING", to.get(0));
        to.forEach(t -> activity(world.agent(t), "TALKING", from.agentId));
    }

    private void endCall(Fixtures.Action x) {
        Model.Call c = call(callId(x.key()));
        if (c == null || c.endedAt != null) {
            return;
        }
        c.endedAt = world.simTime;
        c.summary = x.summary();
        c.lines = new ArrayList<>(x.lines());
        c.outcomeRefs = new ArrayList<>(List.of(c.topic));
        emit("CALL_ENDED", c.fromAgentId, c.callId, map("callId", c.callId, "summary", c.summary, "lines", c.lines,
                "outcomeRefs", c.outcomeRefs, "at", c.endedAt));
        Agent from = world.agent(c.fromAgentId);
        message(from, c.toAgentIds.get(0), "Ligação: " + c.summary, List.of(c.topic, new Ref("CALL", c.callId)));
        c.toAgentIds.forEach(t -> diary(world.agent(t), "Ligação de " + from.name + ": " + c.summary));
        activity(from, "WORKING", null);
        c.toAgentIds.forEach(t -> activity(world.agent(t), "WORKING", null));
    }

    public synchronized String callDetail(String id) {
        Model.Call c = call(id);
        return c == null ? null : store.json(c);
    }

    // ------------------------------------------------------------------ hypotheses and tests

    private Hypothesis hypothesisByKey(String key) {
        String id = world.hypothesisKeys.get(key);
        return world.hypotheses.stream().filter(h -> h.hypothesisId.equals(id)).findFirst().orElse(null);
    }

    private void hypothesis(Agent a, Fixtures.Action x) {
        Hypothesis h = new Hypothesis();
        h.hypothesisId = world.nextId("hip");
        h.authorAgentId = a.agentId;
        h.market = a.specialty;
        h.title = x.title();
        h.status = "PROPOSED";
        if (x.news() != null) {
            h.evidence.add(new Ref("NEWS", x.news()));
        }
        h.noteRef = "Pesquisas/" + world.sessionId + "/" + h.hypothesisId + ".md";
        h.updatedAt = world.simTime;
        world.hypotheses.add(h);
        world.hypothesisKeys.put(x.key(), h.hypothesisId);
        writeHypothesisNote(h, x.idea(), x.why(), "Aguardando teste.");
        vault.append("Mercados/" + MARKET_FOLDER.get(a.specialty) + "/" + world.sessionId + ".md",
                frontmatter("indice_" + a.specialty, "indice", a.agentId, a.specialty, "backend"),
                "- [ [" + h.noteRef + "] ] " + VaultService.clean(h.title));
        emit("HYPOTHESIS_CREATED", a.agentId, h.hypothesisId, map("hypothesis", h));
        diary(a, "Hipótese registrada: " + h.title);
    }

    private void writeHypothesisNote(Hypothesis h, String idea, String why, String result) {
        Map<String, Object> front = frontmatter(h.hypothesisId, "hipotese", h.authorAgentId, h.market,
                h.evidence.isEmpty() ? "observação do agente" : h.evidence.get(0).id());
        front.put("conhecido_em", h.updatedAt.toString());
        front.put("status", h.status);
        front.put("versao_estrategia", 1);
        front.put("evidencias", h.evidence.stream().map(Ref::id).toList());
        front.put("atualizado_em", world.simTime.toString());
        vault.write(h.noteRef, front, "# " + VaultService.clean(h.title) + "\n\n## Ideia\n" + VaultService.clean(idea)
                + "\n\n## Por que pode funcionar\n" + VaultService.clean(why)
                + "\n\n## Como testar\n- Dados de desenvolvimento: primeira metade das barras conhecidas.\n"
                + "- Dados de avaliação: segunda metade.\n\n## Resultado\n" + VaultService.clean(result) + "\n");
    }

    private void startTest(Agent a, String key) {
        Hypothesis h = hypothesisByKey(key);
        if (h == null) {
            return;
        }
        TestRun t = new TestRun();
        t.testId = world.nextId("tst");
        t.hypothesisId = h.hypothesisId;
        t.strategyId = a.strategyId;
        t.startedAt = world.simTime;
        t.noteRef = "Resultados/" + world.sessionId + "/" + t.testId + ".md";
        world.tests.add(t);
        h.status = "TESTING";
        h.testIds.add(t.testId);
        h.updatedAt = world.simTime;
        emit("TEST_STARTED", a.agentId, h.hypothesisId, map("testId", t.testId, "hypothesisId", h.hypothesisId,
                "strategyId", t.strategyId, "strategyVersion", t.strategyVersion));
        emit("HYPOTHESIS_UPDATED", a.agentId, h.hypothesisId, map("hypothesis", h));
    }

    private void finishTest(Agent a, String key) {
        Hypothesis h = hypothesisByKey(key);
        if (h == null || h.testIds.isEmpty()) {
            return;
        }
        String testId = h.testIds.get(h.testIds.size() - 1);
        TestRun t = world.tests.stream().filter(r -> r.testId.equals(testId)).findFirst().orElseThrow();
        // only bars known when the test started: no lookahead
        List<Fixtures.Bar> bars = fixtures.barsUntil(a.symbol, t.startedAt);
        SymbolSpec spec = symbols.get(a.symbol);
        t.development = Backtest.momentum(bars.subList(0, bars.size() / 2), spec);
        t.evaluation = Backtest.momentum(bars.subList(bars.size() / 2, bars.size()), spec);
        t.passed = t.evaluation.trades() > 0 && t.evaluation.netPnl().signum() > 0;
        t.finishedAt = world.simTime;
        world.records.get(a.agentId).roundActivity = true;
        h.status = t.passed ? "VALIDATED" : "DISCARDED";
        h.updatedAt = world.simTime;
        String result = (t.passed ? "Validada no teste" : "Descartada") + ". Desenvolvimento: P&L "
                + t.development.netPnl() + " em " + t.development.trades() + " operações. Avaliação: P&L "
                + t.evaluation.netPnl() + " em " + t.evaluation.trades() + " operações. Teste: " + t.testId + ".";
        Map<String, Object> front = frontmatter(t.testId, "backtest", a.agentId, h.market, "fixtures de replay");
        front.put("evidencias", List.of(h.hypothesisId));
        vault.write(t.noteRef, front, "# Backtest " + t.testId + "\n\n" + result + "\n");
        Fixtures.Action source = hypothesisAction(key);
        writeHypothesisNote(h, source.idea(), source.why(), result);
        emit("TEST_FINISHED", a.agentId, h.hypothesisId, map("test", t));
        emit("HYPOTHESIS_UPDATED", a.agentId, h.hypothesisId, map("hypothesis", h));
        diary(a, "Teste " + t.testId + ": " + result);
    }

    private Fixtures.Action hypothesisAction(String key) {
        for (int s = 0; s <= world.step; s++) {
            for (Fixtures.Action x : fixtures.actionsAt(s)) {
                if (x.type().equals("hypothesis") && x.key().equals(key)) {
                    return x;
                }
            }
        }
        throw new IllegalStateException("Hypothesis without source action: " + key);
    }

    // ------------------------------------------------------------------ orders, risk, P&L

    /**
     * One opening order through the normal risk and persistence path. Package-private: there is no client or LLM
     * entry point for orders; used by the replay concurrency tests.
     */
    synchronized Order placeOrder(String agentId, String side, BigDecimal volume) {
        Order[] placed = new Order[1];
        change(() -> {
            Agent a = world.agent(agentId);
            placed[0] = submit(a, a.symbol, side, volume, "ordem direta", null, false);
        });
        return placed[0];
    }

    private void open(Agent a, Fixtures.Action x) {
        Hypothesis h = x.key() == null ? null : hypothesisByKey(x.key());
        submit(a, a.symbol, x.side(), x.volume(), x.reason(), h == null ? null : h.hypothesisId, false);
    }

    private void close(Agent a, String reason) {
        List<Position> positions = world.portfolios.get(a.agentId).positions;
        if (positions.isEmpty()) {
            return;
        }
        Position p = positions.get(0);
        submit(a, p.symbol, p.side.equals("BUY") ? "SELL" : "BUY", p.volume, reason, null, true);
    }

    private Order submit(Agent a, String symbol, String side, BigDecimal volume, String reason, String hypothesisId,
            boolean closing) {
        return submit(a, symbol, side, volume, reason, hypothesisId, closing, false);
    }

    /** {@code forced}: a reduce-only close by the backend, allowed under pauses but never with an uncertain broker. */
    private Order submit(Agent a, String symbol, String side, BigDecimal volume, String reason, String hypothesisId,
            boolean closing, boolean forced) {
        BigDecimal price = fixtures.price(symbol, world.simTime);
        Order o = new Order();
        o.orderId = world.nextId("ord");
        o.clientOrderId = world.sessionId + "-" + o.orderId;
        o.agentId = a.agentId;
        o.symbol = symbol;
        o.side = side;
        o.volume = volume;
        o.requestedPrice = price;
        o.status = "PROPOSED";
        o.reason = reason;
        o.hypothesisId = hypothesisId;
        o.strategyId = a.strategyId;
        o.createdAt = world.simTime;
        o.updatedAt = world.simTime;
        world.orders.add(o);
        store.jdbc.update("INSERT INTO tf_order (client_order_id, session_id, order_id) VALUES (?, ?, ?)",
                o.clientOrderId, world.sessionId, o.orderId);
        emit("ORDER_PROPOSED", a.agentId, o.orderId, map("order", o));

        AgentRecord record = world.records.get(a.agentId);
        Model.Rejection rejection = forced ? Risk.checkForcedClose(price, broker.status())
                : Risk.check(world, a, symbols.get(symbol), volume, price, closing, broker.status());
        if (rejection != null) {
            o.status = "REJECTED";
            o.rejection = rejection;
            record.lastDecision = "Ordem rejeitada: " + rejection.message();
            String rejected = emit("ORDER_REJECTED", a.agentId, o.orderId, map("order", o));
            diary(a, record.lastDecision);
            // asking for more than approved is a violation; a second order while a position is open is not
            boolean violation = rejection.code().startsWith("VOLUME_")
                    || (rejection.code().equals("AGENT_LIMIT") && world.portfolios.get(a.agentId).positions.isEmpty());
            if (violation && !closing) {
                record.violations++;
                record.roundViolations++;
                review(a, "RULE_VIOLATION", rejection.message(), rejected);
            }
            return o;
        }
        o.status = "SENT";
        emit("ORDER_SENT", a.agentId, o.orderId, map("order", o));
        Budget budget = world.budgets.get(a.agentId);
        BigDecimal stop = closing ? null
                : Risk.stopLoss(side, price, volume, symbols.get(symbol), budget.maxLoss.subtract(budget.lossUsed));
        BrokerAdapter.Fill fill = broker.submit(new BrokerAdapter.Request(o.clientOrderId, symbol, side, volume,
                price, world.simTime, stop, null, closing ? positionId(a) : null), symbols.get(symbol));
        store.jdbc.update("INSERT INTO tf_fill (broker, fill_id) VALUES (?, ?)", o.broker, fill.fillId());
        o.status = "FILLED";
        o.avgFillPrice = fill.price();
        o.fees = fill.fee();
        record.lastDecision = (closing ? "Fechou " : "Abriu ") + symbol + ": " + reason;
        String executed = emit("ORDER_EXECUTED", a.agentId, o.orderId, map("order", o, "fill", fill));
        book(a, o, fill, closing, executed);
        diary(a, record.lastDecision + " (preço " + fill.price().toPlainString() + ", custo " + fill.fee() + ")");
        return o;
    }

    private String positionId(Agent a) {
        List<Position> positions = world.portfolios.get(a.agentId).positions;
        return positions.isEmpty() ? null : positions.get(0).positionId;
    }

    private void book(Agent a, Order o, BrokerAdapter.Fill fill, boolean closing, String causeEventId) {
        Portfolio p = world.portfolios.get(a.agentId);
        SymbolSpec spec = symbols.get(o.symbol);
        p.fees = p.fees.add(fill.fee());
        BigDecimal realized = BigDecimal.ZERO;
        if (closing) {
            Position position = p.positions.remove(0);
            realized = Risk.pnl(position.side, position.avgPrice, fill.price(), position.volume, spec);
            p.realizedPnl = p.realizedPnl.add(realized);
        } else {
            Position position = new Position();
            position.symbol = o.symbol;
            position.side = o.side;
            position.volume = fill.volume();
            position.avgPrice = fill.price();
            position.margin = Risk.margin(spec, fill.volume(), fill.price());
            position.positionId = fill.positionId();
            position.openClientOrderId = o.clientOrderId;
            p.positions.add(position);
        }
        recompute(a);
        emit("PORTFOLIO_CHANGED", a.agentId, o.orderId, map("account", account(), "portfolio", p));
        if (closing) {
            afterClose(a);
        }
        checkMaxLoss(a, causeEventId);
    }

    private void recompute(Agent a) {
        Portfolio p = world.portfolios.get(a.agentId);
        BigDecimal unrealized = new BigDecimal("0.00");
        BigDecimal margin = new BigDecimal("0.00");
        for (Position position : p.positions) {
            position.unrealizedPnl = Risk.pnl(position.side, position.avgPrice,
                    fixtures.price(position.symbol, world.simTime), position.volume, symbols.get(position.symbol));
            unrealized = unrealized.add(position.unrealizedPnl);
            margin = margin.add(position.margin);
        }
        p.unrealizedPnl = unrealized;
        p.marginUsed = margin;
        a.sessionPnl = p.realizedPnl.subtract(p.fees).add(unrealized);
        Budget b = world.budgets.get(a.agentId);
        b.balance = b.limit.add(a.sessionPnl).subtract(world.records.get(a.agentId).roundStartPnl);
        b.lossUsed = b.limit.subtract(b.balance).max(new BigDecimal("0.00"));
        b.marginUsed = margin;
        p.virtualBalance = b.balance;
        effective(a);
    }

    private static void setLimit(Budget b, BigDecimal limit) {
        b.limit = limit;
    }

    private void effective(Agent a) {
        Budget b = world.budgets.get(a.agentId);
        b.maxLoss = b.limit.multiply(world.rules.maxLossPct).setScale(2, RoundingMode.HALF_UP);
        b.effectiveLimit = switch (a.state) {
            case "PAUSED", "REVIEW" -> new BigDecimal("0.00");
            case "CAUTIOUS" -> b.limit.multiply(world.rules.cautiousFactor).setScale(2, RoundingMode.DOWN);
            default -> b.limit;
        };
    }

    private void checkMaxLoss(Agent a, String causeEventId) {
        Budget b = world.budgets.get(a.agentId);
        if (b.lossUsed.compareTo(b.maxLoss) >= 0 && !"REVIEW".equals(underlying(a))) {
            review(a, "MAX_LOSS", "Perda de " + b.lossUsed + " atingiu o máximo " + b.maxLoss + " da rodada.",
                    causeEventId);
        }
    }

    private void markToMarket() {
        for (Agent a : world.agents) {
            Portfolio p = world.portfolios.get(a.agentId);
            if (p.positions.isEmpty()) {
                continue;
            }
            BigDecimal before = p.unrealizedPnl;
            recompute(a);
            if (before.compareTo(p.unrealizedPnl) != 0) {
                String changed = emit("PORTFOLIO_CHANGED", a.agentId, null, map("account", account(), "portfolio", p));
                checkMaxLoss(a, changed);
            }
        }
    }

    private void afterClose(Agent a) {
        AgentRecord r = world.records.get(a.agentId);
        BigDecimal net = a.sessionPnl;
        r.closedTrades++;
        r.roundActivity = true;
        r.peakPnl = r.peakPnl.max(net);
        r.maxDrawdown = r.maxDrawdown.max(r.peakPnl.subtract(net));
    }

    /** True the first time this effect key is seen; the key is stored in the same transaction as the effect. */
    private boolean once(String... parts) {
        String key = world.sessionId + "|" + String.join("|", parts);
        Integer seen = store.jdbc.queryForObject("SELECT COUNT(*) FROM tf_effect WHERE effect_key = ?", Integer.class,
                key);
        if (seen != null && seen > 0) {
            return false;
        }
        store.jdbc.update("INSERT INTO tf_effect (effect_key) VALUES (?)", key);
        return true;
    }

    /** PAUSED &gt; REVIEW &gt; CAUTIOUS &gt; NORMAL &gt; CONFIDENT. */
    private String underlying(Agent a) {
        return a.state.equals("PAUSED") ? world.records.get(a.agentId).pausedState : a.state;
    }

    /** A rule transition. It never lifts a manual pause: while paused it only changes the state underneath. */
    private void rule(Agent a, String to, String code, String reason, String causeEventId) {
        if (a.state.equals("PAUSED")) {
            world.records.get(a.agentId).pausedState = to;
        } else {
            state(a, to, code, reason, causeEventId);
        }
    }

    private void state(Agent a, String to, String code, String reason, String causeEventId) {
        String from = a.state;
        if (from.equals(to) || (causeEventId != null && !once("state", a.agentId, causeEventId, to))) {
            return;
        }
        a.state = to;
        effective(a);
        world.records.get(a.agentId).stateHistory.add(map("time", world.simTime, "from", from, "to", to,
                "reasonCode", code, "reason", reason, "causeEventId", causeEventId));
        emit("AGENT_STATE_CHANGED", a.agentId, null, map("from", from, "to", to, "reasonCode", code, "reason",
                reason, "causeEventId", causeEventId));
        diary(a, "Estado " + from + " → " + to + ": " + reason);
    }

    private void review(Agent a, String code, String reason, String causeEventId) {
        AgentRecord r = world.records.get(a.agentId);
        r.reviewSinceRound = world.round.index();
        if ("REVIEW".equals(underlying(a))) {
            return;
        }
        r.reviewId = world.nextId("rev");
        String note = "Revisoes/" + world.sessionId + "/" + r.reviewId + ".md";
        Map<String, Object> front = frontmatter(r.reviewId, "revisao", a.agentId, a.specialty, "backend");
        vault.write(note, front, "# Revisão " + r.reviewId + "\n\n" + VaultService.clean(reason) + "\n");
        rule(a, "REVIEW", code, reason, causeEventId);
        emit("REVIEW_STARTED", a.agentId, r.reviewId, map("reviewId", r.reviewId, "reason", reason, "noteRef", note));
    }

    // ------------------------------------------------------------------ rounds

    private record Outcome(Agent agent, BigDecimal startBalance, BigDecimal endBalance, BigDecimal netPnl,
                           BigDecimal fees, boolean approved, boolean failedLoss, BigDecimal previousLimit,
                           BigDecimal nextLimit) {
    }

    private BigDecimal rung(BigDecimal current) {
        return world.rules.ladder.stream().filter(v -> v.compareTo(current) > 0).findFirst().orElse(current);
    }

    /** Closes positions, then caps, states, demotions and promotions. A round can only be closed once. */
    private void closeRound() {
        Round round = world.round;
        if (round.status().equals("CLOSED")) {
            return;
        }
        store.jdbc.update("INSERT INTO tf_round (session_id, round_index) VALUES (?, ?)", world.sessionId,
                round.index());
        for (Agent a : List.copyOf(world.agents)) {
            if (!world.portfolios.get(a.agentId).positions.isEmpty()) {
                Position open = world.portfolios.get(a.agentId).positions.get(0);
                submit(a, open.symbol, open.side.equals("BUY") ? "SELL" : "BUY", open.volume, "Fim da rodada", null, true,
                        true);
            }
        }
        world.round = new Round(round.roundId(), round.index(), round.startTime(), round.endTime(), "CLOSED");
        List<Outcome> outcomes = new ArrayList<>();
        for (Agent a : world.agents) {
            AgentRecord r = world.records.get(a.agentId);
            Budget b = world.budgets.get(a.agentId);
            Portfolio p = world.portfolios.get(a.agentId);
            BigDecimal net = a.sessionPnl.subtract(r.roundStartPnl);
            boolean failedLoss = net.negate().compareTo(b.limit.multiply(world.rules.lossPct)) >= 0;
            boolean approved = r.roundActivity && r.roundViolations == 0 && !failedLoss;
            BigDecimal next = r.roundViolations > 0 || failedLoss ? world.rules.ladder.get(0)
                    : approved ? rung(b.limit) : b.limit;
            outcomes.add(new Outcome(a, b.limit, b.balance, net, p.fees, approved, failedLoss, b.limit, next));
        }
        String finished = emit("ROUND_FINISHED", null, round.roundId(), map("round", world.round, "results",
                outcomes.stream().map(o -> map("agentId", o.agent().agentId, "startBalance", o.startBalance(),
                        "endBalance", o.endBalance(), "netPnl", o.netPnl(), "fees", o.fees(), "violations",
                        world.records.get(o.agent().agentId).roundViolations, "approved", o.approved(),
                        "previousLimit", o.previousLimit(), "nextLimit", o.nextLimit())).toList()));
        outcomes.forEach(o -> settle(o, finished));
        // demotions first: a vacancy opened by a promotion of this same round already goes to whoever is waiting
        for (Outcome o : outcomes) {
            Agent a = o.agent();
            AgentRecord r = world.records.get(a.agentId);
            if (!a.floor.equals("LAB") && (r.roundViolations > 0
                    || r.failedStreak >= world.rules.demotionFailedRounds || a.awaitingLabSeat)) {
                demote(a, r.roundViolations > 0 ? "Violação de risco na rodada." : "Rodadas reprovadas seguidas.",
                        finished);
            }
        }
        for (Outcome o : outcomes) {
            // only those who were in the Lab for the round: not someone who just came back down
            if (o.agent().floor.equals("LAB") && world.records.get(o.agent().agentId).demotionRound != world.round.index()) {
                evaluate(o.agent());
            }
        }
    }

    private void settle(Outcome o, String finished) {
        Agent a = o.agent();
        AgentRecord r = world.records.get(a.agentId);
        Budget b = world.budgets.get(a.agentId);
        boolean failed = r.roundViolations > 0 || o.failedLoss();
        if (failed) {
            r.failedStreak++;
            b.approvedStreak = 0;
        } else if (o.approved()) {
            r.failedStreak = 0;
            b.approvedStreak++;
        }
        if (o.nextLimit().compareTo(b.limit) != 0) {
            b.nextLimit = o.nextLimit();
        }
        // state rules: only escalate, except the listed recoveries; a manual pause is never lifted
        String current = underlying(a);
        if (current.equals("REVIEW")) {
            if (r.reviewSinceRound < world.round.index() && r.roundViolations == 0 && !a.awaitingLabSeat) {
                rule(a, "CAUTIOUS", "REVIEW_DONE", "Revisão concluída sem nova violação.", finished);
                String note = "Revisoes/" + world.sessionId + "/" + r.reviewId + ".md";
                emit("REVIEW_FINISHED", a.agentId, r.reviewId, map("reviewId", r.reviewId, "reason",
                        "Rodada em revisão sem violação.", "outcome", "CAUTIOUS", "noteRef", note));
            }
        } else if (o.failedLoss()) {
            rule(a, "CAUTIOUS", "ROUND_LOSS", "Rodada com perda de " + o.netPnl().negate() + ".", finished);
        } else if (o.approved() && current.equals("CAUTIOUS")) {
            rule(a, "NORMAL", "ROUND_APPROVED", "Rodada aprovada.", finished);
        } else if (o.approved() && current.equals("NORMAL") && b.approvedStreak >= world.rules.confidentStreak
                && o.netPnl().signum() > 0) {
            rule(a, "CONFIDENT", "STREAK", b.approvedStreak + " rodadas aprovadas seguidas.", finished);
        }
    }

    private void changeLimit(Agent a, BigDecimal limit, String code, String reason, String causeEventId) {
        Budget b = world.budgets.get(a.agentId);
        BigDecimal previous = b.limit;
        if (previous.compareTo(limit) == 0 || !once("budget", a.agentId, b.roundId, code)) {
            return;
        }
        setLimit(b, limit);
        b.balance = limit;
        b.lossUsed = new BigDecimal("0.00");
        world.portfolios.get(a.agentId).virtualBalance = limit;
        effective(a);
        world.records.get(a.agentId).budgetHistory.add(map("time", world.simTime, "roundId", b.roundId,
                "previousLimit", previous, "limit", limit, "reasonCode", code, "reason", reason,
                "causeEventId", causeEventId));
        emit("BUDGET_CHANGED", a.agentId, null, map("budget", b, "previousLimit", previous, "reasonCode", code,
                "reason", reason, "causeEventId", causeEventId));
        diary(a, "Teto " + previous + " → " + limit + ": " + reason);
    }

    /** New caps take effect when the next round opens, so the finished round still shows its closing balance. */
    private void openRound() {
        String cause = "round_" + world.round.index();
        world.round = round(world, world.round.index() + 1);
        String started = emit("ROUND_STARTED", null, world.round.roundId(), map("round", world.round));
        for (Agent a : world.agents) {
            AgentRecord r = world.records.get(a.agentId);
            Budget b = world.budgets.get(a.agentId);
            BigDecimal next = b.nextLimit;
            String code = r.roundViolations > 0 ? "RULE_VIOLATION"
                    : next != null && next.compareTo(b.limit) < 0 ? "ROUND_LOSS" : "ROUND_APPROVED";
            String reason = code.equals("RULE_VIOLATION") ? "Violação de risco na rodada anterior (" + cause + ")."
                    : code.equals("ROUND_LOSS") ? "Perda na rodada anterior (" + cause + ")."
                    : "Rodada anterior aprovada (" + cause + ").";
            r.roundViolations = 0;
            r.roundActivity = false;
            r.roundStartPnl = a.sessionPnl;
            b.roundId = world.round.roundId();
            b.nextLimit = null;
            if (next != null) {
                changeLimit(a, next, code, reason, started);
            }
            b.balance = b.limit;
            b.lossUsed = new BigDecimal("0.00");
            world.portfolios.get(a.agentId).virtualBalance = b.limit;
            effective(a);
        }
    }

    private void demote(Agent a, String reason, String causeEventId) {
        int from = FLOORS.indexOf(a.floor);
        if (from <= 0) {
            return;
        }
        Desk seat = world.desks.stream().filter(d -> d.floor.equals("LAB")
                && world.agents.stream().noneMatch(o -> o.deskId.equals(d.deskId))).findFirst().orElse(null);
        if ((seat == null && a.awaitingLabSeat) || !once("demotion", a.agentId, a.floor, world.round.roundId())) {
            return;
        }
        String demotionId = world.nextId("dem");
        String fromFloor = a.floor;
        review(a, world.records.get(a.agentId).roundViolations > 0 ? "RULE_VIOLATION" : "ROUND_LOSS", reason,
                causeEventId);
        AgentRecord record = world.records.get(a.agentId);
        record.demotionId = demotionId;
        record.demotionRound = world.round.index();
        if (seat == null) {
            a.awaitingLabSeat = true;
            record.waitingSince = ++world.counter;
        } else {
            a.awaitingLabSeat = false;
            activity(a, "IN_ELEVATOR", null);
            a.floor = "LAB";
            a.deskId = seat.deskId;
        }
        world.budgets.get(a.agentId).nextLimit = null;
        changeLimit(a, world.rules.ladder.get(0), "DEMOTION", "Rebaixamento: teto no degrau mínimo.", causeEventId);
        emit("AGENT_DEMOTED", a.agentId, demotionId, map("demotionId", demotionId, "fromFloor", fromFloor, "toFloor",
                a.floor, "toDeskId", seat == null ? null : seat.deskId, "reason", reason));
        if (seat != null) {
            activity(a, "WORKING", null);
        }
        diary(a, seat == null ? "Rebaixamento: aguardando mesa no Laboratório, em revisão." : "Rebaixado ao Laboratório.");
    }

    // ------------------------------------------------------------------ promotion

    private List<Criterion> criteria(Agent a) {
        AgentRecord r = world.records.get(a.agentId);
        Portfolio p = world.portfolios.get(a.agentId);
        BigDecimal net = p.realizedPnl.subtract(p.fees);
        Model.Rules limits = world.rules;
        int streak = world.budgets.get(a.agentId).approvedStreak;
        long passed = world.tests.stream().filter(t -> Boolean.TRUE.equals(t.passed)
                && t.strategyId.equals(a.strategyId)).count();
        return List.of(
                new Criterion("MIN_TRADES", "Operações encerradas", String.valueOf(limits.minTrades),
                        String.valueOf(r.closedTrades), r.closedTrades >= limits.minTrades),
                new Criterion("NET_PNL", "Resultado líquido positivo", "> 0.00", net.toPlainString(), net.signum() > 0),
                new Criterion("MAX_DRAWDOWN", "Drawdown máximo", "<= " + limits.maxDrawdown,
                        r.maxDrawdown.toPlainString(), r.maxDrawdown.compareTo(limits.maxDrawdown) <= 0),
                new Criterion("CONSISTENCY", "Rodadas aprovadas seguidas", String.valueOf(limits.consistency),
                        String.valueOf(streak), streak >= limits.consistency),
                new Criterion("OUT_OF_SAMPLE", "Teste fora da amostra aprovado", "1", String.valueOf(passed), passed > 0),
                new Criterion("RULES", "Violações de risco", "0", String.valueOf(r.violations), r.violations == 0));
    }

    private void evaluate(Agent a) {
        List<Criterion> criteria = criteria(a);
        world.records.get(a.agentId).criteria = new ArrayList<>(criteria);
        boolean eligible = criteria.stream().allMatch(Criterion::met);
        String evaluationId = world.sessionId + ":" + a.agentId + ":" + a.floor + ":" + world.round.roundId();
        emit("PROMOTION_EVALUATED", a.agentId, evaluationId, map("evaluationId", evaluationId, "targetFloor",
                "SIM_DESK", "eligible", eligible, "criteria", criteria));
        if (eligible && !a.state.equals("REVIEW") && !a.state.equals("PAUSED")) {
            applyPromotion(a, evaluationId);
        }
    }

    /**
     * Idempotent entry point: repeating the same evaluation, before or after a restart, creates nothing.
     * Eligibility is rechecked here.
     *
     * @return true if this call promoted the agent
     */
    public synchronized boolean promote(String agentId, String evaluationId) {
        boolean[] done = {false};
        change(() -> {
            Agent a = world.agent(agentId);
            if (a != null && a.floor.equals("LAB") && !a.state.equals("REVIEW") && !a.state.equals("PAUSED")
                    && criteria(a).stream().allMatch(Criterion::met)) {
                done[0] = applyPromotion(a, evaluationId);
            }
        });
        return done[0];
    }

    private boolean applyPromotion(Agent a, String evaluationId) {
        Integer seen = store.jdbc.queryForObject("SELECT COUNT(*) FROM tf_promotion WHERE session_id = ? AND "
                        + "agent_id = ? AND from_floor = ? AND evaluation_id = ?", Integer.class,
                world.sessionId, a.agentId, a.floor, evaluationId);
        Desk target = world.desks.stream().filter(d -> d.floor.equals("SIM_DESK")
                && world.agents.stream().noneMatch(o -> o.deskId.equals(d.deskId))).findFirst().orElse(null);
        if ((seen != null && seen > 0) || target == null) {
            return false;
        }
        String promotionId = world.nextId("pro");
        store.jdbc.update("INSERT INTO tf_promotion (promotion_id, session_id, agent_id, from_floor, evaluation_id) "
                + "VALUES (?, ?, ?, ?, ?)", promotionId, world.sessionId, a.agentId, a.floor, evaluationId);
        String fromFloor = a.floor;
        String fromDesk = a.deskId;
        activity(a, "IN_ELEVATOR", null);
        a.floor = target.floor;
        a.deskId = target.deskId;
        emit("AGENT_PROMOTED", a.agentId, promotionId, map("promotionId", promotionId, "fromFloor", fromFloor,
                "toFloor", a.floor, "fromDeskId", fromDesk, "toDeskId", a.deskId));
        activity(a, "WORKING", null);
        diary(a, "Promovido para a Mesa simulada (" + promotionId + ").");

        fillLabSeat(a, fromDesk, promotionId);
        return true;
    }

    /**
     * The vacancy opened by a promotion goes to the demoted agent waiting longest; a rookie is hired only when
     * nobody is waiting. Runs in the promotion's transaction.
     */
    private void fillLabSeat(Agent promoted, String desk, String promotionId) {
        Agent waiting = world.agents.stream().filter(o -> o.awaitingLabSeat && o != promoted)
                .min(Comparator.comparingInt(o -> world.records.get(o.agentId).waitingSince)).orElse(null);
        if (waiting == null) {
            hireRookie(promoted, desk, promotionId);
            return;
        }
        AgentRecord r = world.records.get(waiting.agentId);
        String fromFloor = waiting.floor;
        activity(waiting, "IN_ELEVATOR", null);
        waiting.floor = "LAB";
        waiting.deskId = desk;
        waiting.awaitingLabSeat = false;
        r.waitingSince = 0;
        r.reviewSinceRound = world.round.index();
        emit("AGENT_DEMOTED", waiting.agentId, r.demotionId, map("demotionId", r.demotionId, "fromFloor", fromFloor,
                "toFloor", "LAB", "toDeskId", desk, "reason", "Vaga aberta no Laboratório: prioridade de quem esperava.",
                "promotionId", promotionId));
        activity(waiting, "WORKING", null);
        diary(waiting, "Ocupou a vaga aberta no Laboratório (" + promotionId + ").");
    }

    private void hireRookie(Agent a, String fromDesk, String promotionId) {
        String specialty = ROOKIE_PRIORITY.stream().min((x, y) -> Long.compare(coverage(x), coverage(y))).orElseThrow();
        int number = (int) world.agents.stream().filter(o -> o.agentId.startsWith("agt_rookie")).count();
        String rookieId = "agt_rookie_" + (number + 1);
        store.jdbc.update("INSERT INTO tf_rookie (promotion_id, session_id, agent_id) VALUES (?, ?, ?)",
                promotionId, world.sessionId, rookieId);
        Agent rookie = hire(rookieId, ROOKIE_NAMES.get(number % ROOKIE_NAMES.size()), "novato atento", specialty,
                null, fromDesk);
        emit("ROOKIE_JOINED", rookie.agentId, promotionId, map("agent", rookie, "promotionId", promotionId));
        message(rookie, a.agentId, "Cheguei! Vou ler o histórico de " + MARKET_FOLDER.get(specialty)
                + " no vault antes do primeiro teste.", List.of());
    }

    private long coverage(String market) {
        return world.agents.stream().filter(a -> a.specialty.equals(market)).count();
    }

    // ------------------------------------------------------------------ pauses

    public synchronized boolean pauseAgent(String agentId, String reason) {
        Agent a = world.agent(agentId);
        if (a == null) {
            return false;
        }
        if (!a.state.equals("PAUSED")) {
            change(() -> {
                world.records.get(agentId).pausedState = a(agentId).state;
                state(a(agentId), "PAUSED", "MANUAL_PAUSE", reasonOr(reason, "Pausa manual."), null);
            });
        }
        return true;
    }

    /** Only undoes a manual pause, restoring the previous state; never clears REVIEW or account blocks. */
    public synchronized boolean resumeAgent(String agentId, String reason) {
        Agent a = world.agent(agentId);
        if (a == null) {
            return false;
        }
        if (a.state.equals("PAUSED")) {
            change(() -> state(a(agentId), world.records.get(agentId).pausedState, "MANUAL_RESUME",
                    reasonOr(reason, "Retomada manual."), null));
        }
        return true;
    }

    private Agent a(String id) {
        return world.agent(id);
    }

    private static String reasonOr(String reason, String fallback) {
        return reason == null || reason.isBlank() ? fallback : VaultService.clean(reason);
    }

    public synchronized void globalPause(boolean paused, String reason) {
        if (world.globalPause == paused) {
            return;
        }
        change(() -> {
            world.globalPause = paused;
            emit("GLOBAL_PAUSE_CHANGED", null, null, map("paused", paused, "reason",
                    reasonOr(reason, paused ? "Pausa global." : "Pausa global encerrada.")));
        });
    }

    // ------------------------------------------------------------------ vault helpers

    private Map<String, Object> frontmatter(String id, String type, String author, String market, String source) {
        Map<String, Object> front = new LinkedHashMap<>();
        front.put("id", id);
        front.put("tipo", type);
        front.put("autor", author);
        front.put("data", world.simTime.atZone(ZoneOffset.UTC).toLocalDate().toString());
        front.put("conhecido_em", world.simTime.toString());
        front.put("mercado", market);
        front.put("fonte", source);
        front.put("versao_estrategia", 1);
        front.put("evidencias", List.of());
        front.put("sessao", world.sessionId);
        return front;
    }

    private void diary(Agent a, String line) {
        String date = world.simTime.atZone(ZoneOffset.UTC).toLocalDate().toString();
        vault.append("Agentes/" + world.sessionId + "/" + a.agentId + "/Diario/" + date + ".md",
                frontmatter("diario_" + a.agentId, "diario", a.agentId, a.specialty, "backend"),
                "- " + world.simTime + " " + VaultService.clean(line).replace('\n', ' '));
    }

    // ------------------------------------------------------------------ reads

    private Map<String, Object> account() {
        BigDecimal balance = INITIAL_BALANCE;
        BigDecimal unrealized = new BigDecimal("0.00");
        BigDecimal margin = new BigDecimal("0.00");
        BigDecimal exposure = new BigDecimal("0.00");
        for (Portfolio p : world.portfolios.values()) {
            balance = balance.add(p.realizedPnl).subtract(p.fees);
            unrealized = unrealized.add(p.unrealizedPnl);
            margin = margin.add(p.marginUsed);
            for (Position position : p.positions) {
                exposure = exposure.add(position.margin
                        .multiply(BigDecimal.valueOf(symbols.get(position.symbol).leverage())))
                        .setScale(2, RoundingMode.HALF_UP);
            }
        }
        BigDecimal allocated = world.budgets.values().stream().map(b -> b.limit).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal equity = balance.add(unrealized);
        List<Allocation> allocations = world.budgets.values().stream().map(b -> new Allocation(b.agentId, b.limit,
                b.marginUsed, world.portfolios.get(b.agentId).positions.stream()
                        .map(x -> x.margin.multiply(BigDecimal.valueOf(symbols.get(x.symbol).leverage())))
                        .reduce(new BigDecimal("0.00"), BigDecimal::add))).toList();
        return map("currency", "USD", "initialBalance", INITIAL_BALANCE, "balance", balance, "equity", equity,
                "marginUsed", margin, "freeMargin", equity.subtract(margin), "aggregateExposure", exposure,
                "globalLimit", world.rules.globalLimit, "allocatedLimits", allocated, "allocations", allocations);
    }

    private <T> T read(Supplier<T> supplier) {
        return supplier.get();
    }

    private static <T> List<T> last(List<T> list, int n) {
        return List.copyOf(list.subList(Math.max(0, list.size() - n), list.size()));
    }

    /** Reads are serialised to JSON while holding the lock, so a response is a consistent picture. */
    public synchronized String snapshot() {
        BrokerAdapter.Status s = broker.status();
        return read(() -> store.json(map("sessionId", world.sessionId, "lastSeq", world.lastSeq,
                "replay", world.getReplay(), "globalPause", world.globalPause, "account", account(),
                "round", world.round, "rules", rulesView(),
                "brokers", List.of(map("broker", s.broker(), "connected", s.connected(), "accountMode",
                        s.accountMode(), "stateCertain", s.stateCertain(), "acceptingOrders", s.acceptingOrders(),
                        "message", s.message())),
                "desks", world.desks, "agents", world.agents, "portfolios", world.portfolios.values(),
                "budgets", world.budgets.values(), "hypotheses", world.hypotheses,
                "news", fixtures.newsUntil(world.simTime).stream().limit(50).toList(),
                "messages", last(world.messages, 50), "calls", last(world.calls, 50))));
    }

    private Map<String, Object> rulesView() {
        Model.Rules x = world.rules;
        return map("globalLimit", x.globalLimit, "ladder", x.ladder, "maxLossPct", x.maxLossPct, "cautiousFactor",
                x.cautiousFactor, "promotion", List.of(
                        map("code", "MIN_TRADES", "required", String.valueOf(x.minTrades)),
                        map("code", "NET_PNL", "required", "> 0.00"),
                        map("code", "MAX_DRAWDOWN", "required", "<= " + x.maxDrawdown),
                        map("code", "CONSISTENCY", "required", String.valueOf(x.consistency)),
                        map("code", "OUT_OF_SAMPLE", "required", "1"),
                        map("code", "RULES", "required", "0")));
    }

    public synchronized String agentDetail(String id) {
        Agent a = world.agent(id);
        if (a == null) {
            return null;
        }
        AgentRecord r = world.records.get(id);
        return store.json(map("agent", a, "portfolio", world.portfolios.get(id), "budget", world.budgets.get(id),
                "budgetHistory", r.budgetHistory, "stateHistory", r.stateHistory,
                "criteria", a.floor.equals("LAB") ? criteria(a) : r.criteria,
                "orders", world.orders.stream().filter(o -> o.agentId.equals(id)).toList(),
                "lastDecision", r.lastDecision,
                "tests", world.tests.stream().filter(t -> world.hypotheses.stream()
                        .anyMatch(h -> h.hypothesisId.equals(t.hypothesisId) && h.authorAgentId.equals(id))).toList()));
    }

    public synchronized String chart(String id, String symbol) {
        Agent a = world.agent(id);
        if (a == null) {
            return null;
        }
        String s = symbol == null ? a.symbol : symbol;
        List<Fixtures.Bar> bars = s == null ? List.of() : fixtures.barsUntil(s, world.simTime);
        // one entry per execution, same fillId as in ORDER_EXECUTED (phase 1: one full fill per order)
        List<Map<String, Object>> fills = world.orders.stream().filter(o -> o.agentId.equals(id)
                        && o.status.equals("FILLED") && Objects.equals(o.symbol, s))
                .map(o -> map("fillId", "fill_" + o.clientOrderId, "orderId", o.orderId, "side", o.side,
                        "price", o.avgFillPrice, "volume", o.volume, "fee", o.fees, "time", o.updatedAt))
                .toList();
        return store.json(map("bars", bars, "fills", fills));
    }

    public synchronized String news(Instant before, int limit) {
        List<Fixtures.News> all = fixtures.newsUntil(world.simTime).stream()
                .filter(n -> before == null || n.publishedAt().isBefore(before)).toList();
        List<Fixtures.News> page = all.stream().limit(limit).toList();
        return store.json(map("items", page, "nextBefore",
                all.size() > page.size() ? page.get(page.size() - 1).publishedAt() : null));
    }

    public synchronized String hypotheses(String market) {
        return store.json(map("items", world.hypotheses.stream()
                .filter(h -> market == null || h.market.equals(market)).toList()));
    }

    public synchronized String test(String id) {
        return world.tests.stream().filter(t -> t.testId.equals(id)).findFirst().map(store::json).orElse(null);
    }

    public synchronized String order(String id) {
        return world.orders.stream().filter(o -> o.orderId.equals(id)).findFirst().map(store::json).orElse(null);
    }

    public synchronized String replay() {
        return store.json(map("replay", world.getReplay(), "lastSeq", world.lastSeq, "globalPause", world.globalPause));
    }

    public synchronized String sessionId() {
        return world.sessionId;
    }

    public synchronized long lastSeq() {
        return world.lastSeq;
    }

    public synchronized VaultService.Note note(String ref) {
        return vault.read(ref, world.simTime, world.sessionId).orElse(null);
    }

    static Map<String, Object> map(Object... pairs) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            m.put((String) pairs[i], pairs[i + 1]);
        }
        return m;
    }
}
