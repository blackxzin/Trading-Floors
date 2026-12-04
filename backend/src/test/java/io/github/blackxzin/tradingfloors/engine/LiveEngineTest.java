package io.github.blackxzin.tradingfloors.engine;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.blackxzin.tradingfloors.broker.BrokerAdapter;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

/** LIVE mode against an in-memory fake broker. Database, vault and mapper setup come from {@link EngineTest}. */
class LiveEngineTest extends EngineTestSupport {

    static final class MutableClock extends Clock {
        Instant now = Instant.parse("2026-03-02T10:00:00Z");

        @Override
        public Instant instant() {
            return now;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }
    }

    static final class FakeBroker implements BrokerAdapter {
        final MutableClock clock;
        AccountMode mode = AccountMode.DEMO;
        boolean down;
        boolean inFlight;
        BigDecimal mid = new BigDecimal("90000");
        BigDecimal spread = new BigDecimal("2");
        BigDecimal equity = new BigDecimal("1000");
        /** "ok", "timeout-executed", "timeout-lost" or "reject". */
        String behaviour = "ok";
        final List<Request> sent = new ArrayList<>();
        final Map<String, Fill> journal = new LinkedHashMap<>();
        final Map<String, BrokerPosition> open = new LinkedHashMap<>();
        final Map<String, Fill> closedDeals = new LinkedHashMap<>();

        FakeBroker(MutableClock clock) {
            this.clock = clock;
        }

        private void up() {
            if (down) {
                throw new IllegalStateException("bridge down");
            }
        }

        @Override
        public Status status() {
            up();
            return new Status("EXNESS_DEMO", true, mode, true, "fake");
        }

        @Override
        public Fill submit(Request r, SymbolSpec spec) {
            up();
            sent.add(r);
            if (behaviour.equals("reject")) {
                throw new Rejected("market closed");
            }
            if (behaviour.equals("timeout-lost")) {
                throw new IllegalStateException("timeout");
            }
            String position = r.positionId() == null ? "pos-" + sent.size() : r.positionId();
            Fill fill = new Fill("deal-" + sent.size(), mid, r.volume(), BigDecimal.ZERO, clock.now, position);
            journal.put(r.clientOrderId(), fill);
            if (r.positionId() == null) {
                open.put(position, new BrokerPosition(position, r.clientOrderId(), r.symbol(), r.side(), r.volume(),
                        mid));
            } else {
                open.remove(position);
                closedDeals.put(position, fill);
            }
            if (behaviour.equals("timeout-executed")) {
                throw new IllegalStateException("timeout");
            }
            return fill;
        }

        @Override
        public Optional<Fill> find(String clientOrderId) {
            up();
            if (inFlight) {
                throw new IllegalStateException("ledger says sending");
            }
            return Optional.ofNullable(journal.get(clientOrderId));
        }

        @Override
        public Optional<Quote> quote(String symbol) {
            up();
            BigDecimal half = spread.divide(BigDecimal.valueOf(2));
            return Optional.of(new Quote(symbol, mid.subtract(half), mid.add(half), clock.now));
        }

        @Override
        public Optional<SymbolSpec> symbol(String symbol) {
            up();
            return Optional.of(new SymbolSpec(symbol, "CRYPTO", BigDecimal.ONE, new BigDecimal("0.01"),
                    new BigDecimal("0.01"), 200));
        }

        @Override
        public List<BrokerPosition> positions() {
            up();
            return List.copyOf(open.values());
        }

        @Override
        public Optional<Account> account() {
            up();
            return Optional.of(new Account(equity, equity));
        }

        @Override
        public Optional<Fill> closingFill(String positionId) {
            up();
            return Optional.ofNullable(closedDeals.get(positionId));
        }
    }

    final MutableClock clock = new MutableClock();
    final FakeBroker broker = new FakeBroker(clock);

    List<String> floors = List.of("LAB");

    Engine live() {
        return new Engine(store(), Fixtures.load(FIXTURES, mapper), new VaultService(vaultDir), broker, clock,
                new Model.Rules(), new LiveSettings(floors, List.of("BTCUSD"), new BigDecimal("5"), new BigDecimal("60"),
                Duration.ofMinutes(1), Duration.ofMinutes(3), Duration.ofMinutes(2), Map.of("BTCUSD", "BTCUSDm")));
    }

    void cycle(Engine e, String priceStep) {
        broker.mid = broker.mid.add(new BigDecimal(priceStep));
        clock.now = clock.now.plus(Duration.ofMinutes(1));
        e.liveCycle();
    }

    /** Rising bars until the momentum rule sends its first order. */
    void rise(Engine e) {
        for (int i = 0; i < 10 && broker.sent.isEmpty(); i++) {
            cycle(e, "10");
        }
    }

    List<String> statuses(Engine e) {
        List<String> out = new ArrayList<>();
        json(e.snapshot());
        for (JsonNode event : events(e)) {
            if (event.get("type").asText().startsWith("ORDER_")) {
                out.add(event.get("type").asText() + ":" + event.at("/data/order/status").asText());
            }
        }
        return out;
    }

    int held(Engine e) {
        int n = 0;
        for (JsonNode p : json(e.snapshot()).get("portfolios")) {
            n += p.get("positions").size();
        }
        return n;
    }

    @Test
    void liveDemoUsesTwoHundredPerAgentAndNinetyMaxLossWithExistingDailyBrake() {
        broker.equity = new BigDecimal("5000.00");
        LiveSettings limits = new LiveSettings(Engine.FLOORS,
                List.of("BTCUSD", "XAUUSD", "EURUSD", "US500"), new BigDecimal("5"), new BigDecimal("60"),
                Duration.ofMinutes(5), Duration.ofMinutes(1), Duration.ofMinutes(2),
                Map.of("BTCUSD", "BTCUSDm", "XAUUSD", "XAUUSDm", "EURUSD", "EURUSDm", "US500", "US500m"),
                new BigDecimal("200.00"), new BigDecimal("90.00"));
        Engine e = new Engine(store(), Fixtures.load(FIXTURES, mapper), new VaultService(vaultDir), broker, clock,
                new Model.Rules(), limits);

        e.liveCycle();
        JsonNode snapshot = json(e.snapshot());
        assertEquals(12, snapshot.get("agents").size());
        for (String floor : Engine.FLOORS) {
            long desksOnFloor = java.util.stream.StreamSupport.stream(snapshot.get("desks").spliterator(), false)
                    .filter(d -> floor.equals(d.get("floor").asText())).count();
            assertEquals(4, desksOnFloor, floor + " LIVE desks remain at four per floor");
        }
        for (JsonNode budget : snapshot.get("budgets")) {
            assertEquals("200.00", budget.get("limit").asText());
            assertEquals("90.00", budget.get("maxLoss").asText());
        }
        assertEquals("5000.00", snapshot.at("/account/equity").asText(),
                "LIVE equity comes from the broker; the $1,800 replay account stays separate");
        assertEquals("300.00", snapshot.at("/rules/globalLimit").asText());
        assertEquals(0, new BigDecimal("60.00").compareTo(limits.maxDailyLoss()));
        assertEquals(0, broker.sent.size());
    }

    @Test
    void liveRiskUpgradeKeepsCurrentSessionAndOpenPosition() {
        Store sharedStore = store();
        LiveSettings oldSettings = new LiveSettings(floors, List.of("BTCUSD"), new BigDecimal("5"),
                new BigDecimal("60"), Duration.ofMinutes(1), Duration.ofMinutes(3), Duration.ofMinutes(2),
                Map.of("BTCUSD", "BTCUSDm"));
        Engine before = new Engine(sharedStore, Fixtures.load(FIXTURES, mapper), new VaultService(vaultDir),
                broker, clock, new Model.Rules(), oldSettings);
        rise(before);
        assertEquals(1, held(before));
        String sessionId = before.sessionId();

        broker.equity = new BigDecimal("5000.00");
        LiveSettings newSettings = new LiveSettings(Engine.FLOORS,
                List.of("BTCUSD", "XAUUSD", "EURUSD", "US500"), new BigDecimal("5"), new BigDecimal("60"),
                Duration.ofMinutes(5), Duration.ofMinutes(1), Duration.ofMinutes(2),
                Map.of("BTCUSD", "BTCUSDm", "XAUUSD", "XAUUSDm", "EURUSD", "EURUSDm", "US500", "US500m"),
                new BigDecimal("200.00"), new BigDecimal("90.00"));
        Engine after = new Engine(sharedStore, Fixtures.load(FIXTURES, mapper), new VaultService(vaultDir),
                broker, clock, new Model.Rules(), newSettings);

        JsonNode snapshot = json(after.snapshot());
        assertEquals(sessionId, after.sessionId());
        assertEquals(1, held(after));
        assertEquals(12, snapshot.get("agents").size());
        assertTrue(snapshot.get("budgets").toString().contains("200.00"));
        assertTrue(snapshot.get("budgets").toString().contains("90.00"));
    }

    @Test
    void opensMinimumVolumeWithBrokerStopAndClosesTheSameTicket() {
        Engine e = live();
        assertFalse(json(e.snapshot()).at("/brokers/0/acceptingOrders").asBoolean(), "blocked before reconcile");
        assertTrue(broker.sent.isEmpty());
        rise(e);
        BrokerAdapter.Request open = broker.sent.get(0);
        assertEquals(0, open.volume().compareTo(new BigDecimal("0.01")));
        assertNull(open.positionId());
        assertTrue(open.stopLossPrice().compareTo(open.marketPrice()) < 0);
        assertEquals(1, held(e));
        assertEquals("LIVE", json(e.snapshot()).get("mode").asText());

        cycle(e, "10");
        assertEquals("pos-1", broker.sent.get(1).positionId(), "close names the broker ticket");
        assertEquals(0, held(e));
        assertThrows(InvalidRequest.class, () -> e.step(1));
        assertThrows(InvalidRequest.class, e::restart);
    }

    @Test
    void liveSnapshotAndChartExposeVerifiedQuoteWithoutCreatingOrders() {
        Engine e = live();
        JsonNode seededAgents = json(e.snapshot()).get("agents");
        assertEquals("DISABLED_LIVE", json(e.snapshot()).at("/tournament/status").asText());
        assertEquals(0, json(e.snapshot()).at("/tournament/participantCount").asInt());
        assertEquals(12, seededAgents.size());
        for (String symbol : List.of("BTCUSD", "XAUUSD", "EURUSD", "US500")) {
            assertEquals(3, java.util.stream.StreamSupport.stream(seededAgents.spliterator(), false)
                    .filter(agent -> symbol.equals(agent.get("symbol").asText())).count());
        }
        cycle(e, "0");
        cycle(e, "10");
        JsonNode snapshot = json(e.snapshot());
        JsonNode quote = snapshot.at("/marketPrices/0");
        assertEquals("BTCUSDm", quote.get("displaySymbol").asText());
        assertEquals("90010", quote.get("price").asText());
        assertEquals("10", quote.get("change").asText());
        assertEquals("LIVE", quote.get("feed").asText());
        assertEquals("FRESH", quote.get("freshness").asText());
        assertEquals("EXNESS_DEMO", quote.get("source").asText());
        assertTrue(broker.sent.isEmpty(), "quote event must not submit an order");
        JsonNode chart = json(e.chart("agt_crypto", "BTCUSDm"));
        assertEquals("BTCUSDm", chart.at("/marketPrice/displaySymbol").asText());
    }

    @Test
    void officeActivitiesAreDeterministicAndDoNotOpenOrders() {
        Engine e = live();
        clock.now = clock.now.plus(Duration.ofMinutes(8));
        e.liveCycle();
        assertTrue(json(e.snapshot()).toString().contains("TALKING"));
        assertTrue(json(e.snapshot()).toString().contains("WATCHING_TV"));
        assertTrue(events(e, "MESSAGE_POSTED").stream()
                .anyMatch(event -> event.toString().contains("Conferindo a mesa")));
        clock.now = clock.now.plus(Duration.ofMinutes(1));
        e.liveCycle();
        assertTrue(json(e.snapshot()).toString().contains("RESTING"));
        clock.now = clock.now.plus(Duration.ofMinutes(3));
        e.liveCycle();
        assertTrue(json(e.snapshot()).toString().contains("WORKING"));
        assertTrue(broker.sent.isEmpty(), "activity transitions cannot authorize trades");
    }

    @Test
    void realNewsRelayIsDeduplicatedAndOnlyRunsWhileSomeoneWatchesTv() {
        Engine e = live();
        cycle(e, "0");
        assertTrue(json(e.snapshot()).get("agents").toString().contains("WORKING"));
        Instant published = clock.now.minusSeconds(30);
        Fixtures.News headline = new Fixtures.News("news_live_1", "Bitcoin headline", null, "CoinDesk",
                "https://www.coindesk.com/example", published, null, clock.now, "DELAYED", List.of("CRYPTO"));
        e.acceptLiveNews(List.of(headline));
        assertTrue(events(e, "CALL_STARTED").isEmpty(), "no watcher means no call");

        clock.now = clock.now.plus(Duration.ofMinutes(11));
        e.liveCycle();
        assertTrue(json(e.snapshot()).get("agents").toString().contains("WATCHING_TV"));
        Fixtures.News next = new Fixtures.News("news_live_2", "Exchange headline", null, "CoinDesk",
                "https://www.coindesk.com/example-2", clock.now.minusSeconds(10), null, clock.now, "DELAYED",
                List.of("CRYPTO"));
        e.acceptLiveNews(List.of(next));
        assertEquals(1, events(e, "CALL_STARTED").size());
        JsonNode call = events(e, "CALL_STARTED").get(0);
        assertEquals("LOUNGE", call.at("/data/fromPhone").asText());
        assertEquals("NEWS", call.at("/data/topic/kind").asText());
        int recipientCount = call.at("/data/toAgentIds").size();
        assertEquals(recipientCount, events(e, "MESSAGE_POSTED").size());
        long seq = e.lastSeq();
        e.acceptLiveNews(List.of(next));
        assertEquals(seq, e.lastSeq(), "same news id never relays twice");
        assertTrue(broker.sent.isEmpty(), "news relay must not submit an order");
    }

    @Test
    void agentHypothesisCreatesSafeNoteAndRejectsUnknownEvidence() {
        Engine e = live();
        e.createHypothesis("agt_crypto", "<script>alert(1)</script>", "idea", "why", List.of());
        JsonNode hypothesis = json(e.hypotheses("CRYPTO")).at("/items/0");
        assertTrue(hypothesis.get("title").asText().contains("‹script›"));
        assertFalse(events(e, "NOTE_CREATED").isEmpty());
        assertFalse(events(e, "HYPOTHESIS_CREATED").isEmpty());
        assertTrue(e.note(hypothesis.get("noteRef").asText()).markdown().contains("‹script›"));
        e.createAgentNote("agt_crypto", "TV research", "![[private]] <img>", List.of());
        JsonNode noteEvent = events(e, "NOTE_CREATED").getLast();
        assertTrue(noteEvent.at("/data/noteRef").asText().startsWith("Agentes/agt_crypto/Notas/"));
        assertTrue(e.note(noteEvent.at("/data/noteRef").asText()).markdown().contains("! [ [private]] ‹img›"));
        assertThrows(InvalidRequest.class, () -> e.createHypothesis("agt_crypto", "title", "idea", "why",
                List.of(new Model.Ref("NEWS", "future-news"))));
    }

    @Test
    void timeoutThenRestartNeverSendsTwice() {
        Engine e = live();
        broker.behaviour = "timeout-executed";
        rise(e);
        assertEquals(1, broker.sent.size());
        assertTrue(statuses(e).contains("ORDER_STATUS_CHANGED:UNKNOWN"));
        assertEquals(0, held(e));

        Engine restarted = live();
        broker.behaviour = "ok";
        restarted.liveCycle();
        assertEquals(1, broker.sent.size(), "reconciled by lookup, not resent");
        assertEquals(1, held(restarted));
        assertTrue(statuses(restarted).contains("ORDER_EXECUTED:FILLED"));
    }

    @Test
    void unknownOrderBlocksOpeningsUntilGraceThenCountsAsNotExecuted() {
        Engine e = live();
        broker.behaviour = "timeout-lost";
        rise(e);
        cycle(e, "10");
        cycle(e, "10");
        assertEquals(1, broker.sent.size(), "nothing else while unknown");
        broker.behaviour = "ok";
        cycle(e, "10");
        cycle(e, "10");
        assertTrue(statuses(e).contains("ORDER_REJECTED:REJECTED"));
        assertFalse(json(e.snapshot()).get("globalPause").asBoolean());
    }

    @Test
    void strangerPositionLatchesThePauseAndResumeDoesNotClearIt() {
        broker.open.put("x", new BrokerAdapter.BrokerPosition("x", null, "BTCUSD", "BUY", BigDecimal.ONE,
                broker.mid));
        Engine e = live();
        rise(e);
        assertTrue(broker.sent.isEmpty());
        assertTrue(json(e.snapshot()).get("globalPause").asBoolean());
        e.globalPause(false, "tentando");
        cycle(e, "10");
        assertTrue(json(e.snapshot()).get("globalPause").asBoolean());
        assertTrue(broker.sent.isEmpty());
    }

    @Test
    void realAccountAndBridgeDownSendNothing() {
        Engine e = live();
        broker.down = true;
        rise(e);
        assertTrue(broker.sent.isEmpty());
        assertFalse(json(e.snapshot()).at("/brokers/0/acceptingOrders").asBoolean());
        broker.down = false;
        broker.mode = BrokerAdapter.AccountMode.REAL;
        rise(e);
        assertTrue(broker.sent.isEmpty());
        assertTrue(json(e.snapshot()).get("globalPause").asBoolean());
    }

    @Test
    void killSwitchStopsAnIntentThatWasNotSentYet() {
        Engine e = live();
        e.subscribe(published -> {
            if (published.stream().anyMatch(p -> p.envelope().contains("\"type\":\"ORDER_SENT\""))) {
                e.globalPause(true, "kill");
            }
        });
        for (int i = 0; i < 10; i++) {
            cycle(e, "10");
        }
        assertTrue(broker.sent.isEmpty());
        assertTrue(statuses(e).contains("ORDER_REJECTED:REJECTED"));
    }

    @Test
    void dailyLossPausesAndClosesEverything() {
        Engine e = live();
        rise(e);
        assertEquals(1, held(e));
        broker.equity = new BigDecimal("900");
        cycle(e, "-10");
        assertTrue(json(e.snapshot()).get("globalPause").asBoolean());
        assertEquals(0, held(e));
        cycle(e, "10");
        assertEquals(2, broker.sent.size(), "one open and one close");
    }

    @Test
    void dailyLossBaselineMovesUpAfterDepositAndStillStopsAtSixty() {
        Engine e = live();
        e.liveCycle();
        broker.equity = new BigDecimal("5000.00");
        cycle(e, "0");
        List<JsonNode> baselines = events(e, "DAILY_EQUITY_BASELINE_CHANGED");
        JsonNode latestBaseline = baselines.get(baselines.size() - 1);
        assertEquals("5000.00", latestBaseline.at("/data/equity").asText());

        broker.equity = new BigDecimal("4940.00");
        cycle(e, "0");
        assertTrue(json(e.snapshot()).get("globalPause").asBoolean());
    }

    @Test
    void positionClosedByTheBrokerStopIsBooked() {
        Engine e = live();
        rise(e);
        broker.open.clear();
        broker.closedDeals.put("pos-1", new BrokerAdapter.Fill("stop-1", broker.mid.subtract(new BigDecimal("1500")),
                new BigDecimal("0.01"), BigDecimal.ZERO, clock.now, "pos-1"));
        cycle(e, "-10");
        assertEquals(0, held(e));
        assertEquals(1, broker.sent.size());
        assertFalse(json(e.snapshot()).get("globalPause").asBoolean());
    }

    @Test
    void wideSpreadSendsNothing() {
        broker.spread = new BigDecimal("500");
        Engine e = live();
        rise(e);
        assertTrue(broker.sent.isEmpty());
    }

    @Test
    void anOrderStillInFlightNeverCountsAsNotExecuted() {
        Engine e = live();
        broker.behaviour = "timeout-lost";
        broker.inFlight = true;
        rise(e);
        for (int i = 0; i < 6; i++) {
            cycle(e, "10");
        }
        assertEquals(1, broker.sent.size());
        assertFalse(statuses(e).contains("ORDER_REJECTED:REJECTED"));
    }

    @Test
    void onlyConfiguredFloorsTradeAtTheBroker() {
        floors = List.of("EXNESS_DEMO", "SENIOR");
        Engine e = live();
        rise(e);
        assertEquals(1, broker.sent.size());
        assertEquals("agt_crypto_3", events(e, "ORDER_SENT").get(0).get("agentId").asText());
    }

    @Test
    void theAccountIsWhateverTheBrokerHolds() {
        broker.equity = new BigDecimal("1500.00");
        Engine e = live();
        assertEquals("0.00", json(e.snapshot()).at("/account/equity").asText());
        cycle(e, "10");
        JsonNode account = json(e.snapshot()).get("account");
        assertEquals("1500.00", account.get("initialBalance").asText());
        assertEquals("1500.00", account.get("equity").asText());
    }

    @Test
    void anAccountTooSmallForTheLimitsStaysPaused() {
        broker.equity = new BigDecimal("200.00");
        Engine e = live();
        rise(e);
        assertTrue(broker.sent.isEmpty());
        assertTrue(json(e.snapshot()).get("globalPause").asBoolean());
    }
}
