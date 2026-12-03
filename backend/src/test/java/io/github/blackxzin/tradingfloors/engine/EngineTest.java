package io.github.blackxzin.tradingfloors.engine;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.github.blackxzin.tradingfloors.broker.SimulatorBroker;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class EngineTest extends EngineTestSupport {

    /** A new engine over the same database and vault is a server restart. */
    Engine engine() {
        return new Engine(store(), Fixtures.load(FIXTURES, mapper), new VaultService(vaultDir),
                new SimulatorBroker(new BigDecimal("2"), BigDecimal.ONE, BigDecimal.ONE), Clock.systemUTC());
    }

    @Test
    void tournamentSnapshotUsesOnlyFixtureRosterAndExistingVirtualRiskRules() {
        Engine e = engine();
        JsonNode snapshot = json(e.snapshot());
        JsonNode tournament = snapshot.get("tournament");
        assertEquals("REPLAY", tournament.get("mode").asText());
        assertEquals("ROSTER_INCOMPLETE", tournament.get("status").asText());
        assertEquals("VIRTUAL", tournament.get("money").asText());
        assertEquals("REPLAY", tournament.get("priceFeed").asText());
        assertEquals(10, tournament.get("targetParticipants").asInt());
        assertEquals(4, tournament.get("participantCount").asInt());
        assertEquals(snapshot.get("agents").size(), tournament.get("participants").size());
        assertTrue(tournament.get("winnerAgentId").isNull());
        for (JsonNode participant : tournament.get("participants")) {
            assertEquals(6, participant.get("promotionCriteria").size());
            assertTrue(snapshot.get("agents").toString().contains(participant.get("agentId").asText()));
        }
    }

    @Test
    void fullReplayPromotesOnceAndHiresOneRookie() {
        Engine e = engine();
        assertEquals(4, json(e.snapshot()).get("agents").size());
        e.step(1000);

        JsonNode snapshot = json(e.snapshot());
        assertEquals("FINISHED", snapshot.at("/replay/status").asText());
        assertEquals(1, events(e, "AGENT_PROMOTED").size());
        assertEquals(1, events(e, "ROOKIE_JOINED").size());
        assertEquals(5, snapshot.get("agents").size());
        JsonNode promoted = events(e, "AGENT_PROMOTED").get(0);
        assertEquals("agt_crypto", promoted.get("agentId").asText());
        JsonNode rookie = events(e, "ROOKIE_JOINED").get(0).at("/data/agent");
        assertEquals(promoted.at("/data/fromDeskId").asText(), rookie.get("deskId").asText());
        assertEquals("SILVER", rookie.get("specialty").asText());
        assertFalse(events(e, "NEWS_RECEIVED").isEmpty());
        assertFalse(events(e, "MESSAGE_POSTED").isEmpty());
        assertTrue(events(e, "TEST_FINISHED").stream().anyMatch(x -> x.at("/data/test/passed").asBoolean()));

        long previous = 0;
        for (JsonNode x : events(e)) {
            assertEquals(++previous, x.get("seq").asLong(), "seq has no gaps");
        }
    }

    @Test
    void hypothesisIsANoteInTheVaultWithTheSameReference() throws IOException {
        Engine e = engine();
        e.step(8);
        JsonNode h = json(e.hypotheses("CRYPTO")).at("/items/0");
        assertEquals("VALIDATED", h.get("status").asText());
        String ref = h.get("noteRef").asText();
        assertTrue(Files.readString(vaultDir.resolve(ref)).contains("Validada no teste"));
        assertNotNull(e.note(ref));
        assertEquals("hipotese", e.note(ref).frontmatter().get("tipo"));
    }

    @Test
    void duplicatePromotionBeforeAndAfterRestartCreatesNothing() {
        Engine e = engine();
        e.step(1000);
        String evaluation = events(e, "AGENT_PROMOTED").isEmpty() ? null
                : events(e, "PROMOTION_EVALUATED").stream().filter(x -> x.at("/data/eligible").asBoolean())
                .findFirst().orElseThrow().at("/data/evaluationId").asText();
        long seq = e.lastSeq();
        assertFalse(e.promote("agt_crypto", evaluation));

        Engine restarted = engine();
        assertFalse(restarted.promote("agt_crypto", evaluation));
        assertEquals(seq, restarted.lastSeq());
        assertEquals(1, events(restarted, "ROOKIE_JOINED").size());
        assertEquals(5, json(restarted.snapshot()).get("agents").size());
    }

    @Test
    void stateSurvivesRestartAndReplayContinuesWithoutRepeating() {
        Engine e = engine();
        e.step(20);
        e.pauseAgent("agt_index", "teste");
        JsonNode before = json(e.snapshot());
        e.play();

        Engine restarted = engine();
        JsonNode after = json(restarted.snapshot());
        assertEquals("PAUSED", after.at("/replay/status").asText(), "never resumes by itself");
        assertEquals(before.get("agents"), after.get("agents"));
        assertEquals(before.get("portfolios"), after.get("portfolios"));
        assertEquals(before.get("hypotheses"), after.get("hypotheses"));
        assertEquals(before.at("/replay/simTime"), after.at("/replay/simTime"));
        restarted.step(1000);
        assertEquals(1, events(restarted, "AGENT_PROMOTED").size());
        assertEquals(1, events(restarted, "ROOKIE_JOINED").size());
    }

    @Test
    void committedPromotionSurvivesPublishFailureAndResendsAfterRestart() {
        Engine e = engine();
        String sessionId = e.sessionId();
        e.subscribe(published -> {
            throw new IllegalStateException("simulated publish failure after commit");
        });

        assertThrows(IllegalStateException.class, () -> e.step(72));
        long committedSeq = store().eventsAfter(sessionId, 0).getLast().seq();
        assertEquals(1, events(e, "AGENT_PROMOTED").size());
        assertEquals(1, events(e, "ROOKIE_JOINED").size());

        Engine restarted = engine();
        assertEquals(sessionId, restarted.sessionId());
        assertEquals(committedSeq, restarted.lastSeq());
        assertEquals(5, json(restarted.snapshot()).get("agents").size());
        assertEquals(1, events(restarted, "AGENT_PROMOTED").size());
        assertEquals(1, events(restarted, "ROOKIE_JOINED").size());
        String evaluationId = events(restarted, "PROMOTION_EVALUATED").stream()
                .filter(x -> x.at("/data/eligible").asBoolean())
                .findFirst().orElseThrow().at("/data/evaluationId").asText();
        assertFalse(restarted.promote("agt_crypto", evaluationId));
        assertEquals(1, events(restarted, "ROOKIE_JOINED").size());
        assertEquals(committedSeq, store().eventsAfter(sessionId, committedSeq - 1).getFirst().seq());
    }

    /** No output may mention anything dated after the simulated clock. */
    @Test
    void nothingFromTheFutureLeavesTheBackend() {
        Engine e = engine();
        for (int step = 0; step <= 40; step++) {
            if (step > 0) {
                e.step(1);
            }
            JsonNode snapshot = json(e.snapshot());
            Instant now = Instant.parse(snapshot.at("/replay/simTime").asText());
            List<String> times = new ArrayList<>();
            snapshot.get("news").forEach(n -> times.add(n.get("publishedAt").asText()));
            json(e.chart("agt_crypto", null)).get("bars").forEach(b -> times.add(b.get("time").asText()));
            json(e.news(null, 100)).get("items").forEach(n -> times.add(n.get("publishedAt").asText()));
            times.forEach(t -> assertFalse(Instant.parse(t).isAfter(now), t + " visible at " + now));
            String all = e.snapshot();
            if (step < 30) {
                assertFalse(all.contains("Índices sobem após"), "news update before updatedAt");
            }
            if (step < 20) {
                assertFalse(all.contains("news_003"));
            }
        }
        assertTrue(e.snapshot().contains("Índices sobem após"));
        events(e).forEach(x -> {
            Instant at = Instant.parse(x.get("simTime").asText());
            JsonNode published = x.at("/data/news/publishedAt");
            if (!published.isMissingNode()) {
                assertFalse(Instant.parse(published.asText()).isAfter(at));
            }
        });
    }

    @Test
    void notesAreHiddenUntilKnownAndForOtherSessions() {
        Engine e = engine();
        VaultService vault = new VaultService(vaultDir);
        vault.write("Pesquisas/futura.md", java.util.Map.of("conhecido_em", "2026-01-05T20:00:00Z"), "segredo");
        vault.write("Pesquisas/sem_data.md", java.util.Map.of("autor", "x"), "segredo");
        assertNull(e.note("Pesquisas/futura.md"));
        assertNull(e.note("Pesquisas/sem_data.md"));

        e.step(8);
        String ref = json(e.hypotheses(null)).at("/items/0/noteRef").asText();
        assertNotNull(e.note(ref));
        e.restart();
        e.step(8);
        assertNull(e.note(ref), "note of the previous session may describe the future of this one");
    }

    @Test
    void vaultRefusesPathsOutsideItsRootAndSymlinks() throws IOException {
        VaultService vault = new VaultService(vaultDir);
        for (String bad : List.of("../x.md", "a/../../x.md", "/etc/passwd", "a/b.txt", ".obsidian/x.md")) {
            assertThrows(IllegalArgumentException.class, () -> vault.write(bad, java.util.Map.of(), "x"), bad);
            assertTrue(vault.read(bad, Instant.MAX, "s").isEmpty());
        }
        Path outside = Files.createTempDirectory("outside");
        Files.createSymbolicLink(vaultDir.resolve("link"), outside);
        assertThrows(IllegalArgumentException.class, () -> vault.write("link/x.md", java.util.Map.of(), "x"));
        assertFalse(VaultService.clean("<script> ![[x]] ```dataviewjs").matches(".*(<|!\\[|\\[\\[|```).*"));
    }

    @Test
    void externalTextCannotBecomeActiveMarkdown() {
        String clean = VaultService.clean("~~~dataviewjs\nx\n~~~\n````js\n[[[Nota]]] ![[[[a]] <b>\rfim");
        for (String active : List.of("~~~", "```", "[[", "![", "<", ">", "\r")) {
            assertFalse(clean.contains(active), active + " survived in " + clean);
        }
    }

    @Test
    void onlyAnAllowedDemoBrokerWithKnownStateAcceptsOrders() {
        var demo = io.github.blackxzin.tradingfloors.broker.BrokerAdapter.AccountMode.DEMO;
        var unknown = io.github.blackxzin.tradingfloors.broker.BrokerAdapter.AccountMode.UNKNOWN;
        assertTrue(status("EXNESS_DEMO", demo, true).acceptingOrders());
        assertFalse(status("EXNESS_REAL", demo, true).acceptingOrders());
        assertFalse(status(null, demo, true).acceptingOrders());
        assertFalse(status("EXNESS_DEMO", unknown, true).acceptingOrders());
        assertFalse(status("EXNESS_DEMO", demo, false).acceptingOrders());
    }

    private static io.github.blackxzin.tradingfloors.broker.BrokerAdapter.Status status(String broker,
            io.github.blackxzin.tradingfloors.broker.BrokerAdapter.AccountMode mode, boolean certain) {
        return new io.github.blackxzin.tradingfloors.broker.BrokerAdapter.Status(broker, true, mode, certain, "");
    }

    @Test
    void profitAndLossMatchesTheFills() {
        Engine e = engine();
        e.step(18);
        List<JsonNode> fills = events(e, "ORDER_EXECUTED").stream()
                .filter(x -> x.get("agentId").asText().equals("agt_crypto")).toList();
        assertEquals(2, fills.size());
        BigDecimal buy = new BigDecimal(fills.get(0).at("/data/fill/price").asText());
        BigDecimal sell = new BigDecimal(fills.get(1).at("/data/fill/price").asText());
        BigDecimal realized = sell.subtract(buy).multiply(new BigDecimal("0.002"))
                .setScale(2, java.math.RoundingMode.HALF_UP);
        BigDecimal fees = new BigDecimal(fills.get(0).at("/data/fill/fee").asText())
                .add(new BigDecimal(fills.get(1).at("/data/fill/fee").asText()));
        JsonNode portfolio = json(e.agentDetail("agt_crypto")).get("portfolio");
        assertEquals(realized.toPlainString(), portfolio.get("realizedPnl").asText());
        assertEquals(fees.toPlainString(), portfolio.get("fees").asText());
        assertEquals(new BigDecimal("50.00").add(realized).subtract(fees).toPlainString(),
                portfolio.get("virtualBalance").asText());
        assertEquals("0.00", portfolio.get("marginUsed").asText());
    }

    @Test
    void chartReturnsFillsThatMatchTheExecutionEvents() {
        Engine e = engine();
        e.step(18);
        JsonNode fills = json(e.chart("agt_crypto", null)).get("fills");
        List<JsonNode> executed = events(e, "ORDER_EXECUTED").stream()
                .filter(x -> x.get("agentId").asText().equals("agt_crypto")).toList();
        assertEquals(2, fills.size());
        for (int i = 0; i < fills.size(); i++) {
            JsonNode fill = fills.get(i);
            for (String field : List.of("fillId", "price", "volume", "fee", "time")) {
                assertEquals(executed.get(i).at("/data/fill/" + field).asText(), fill.get(field).asText(), field);
            }
            assertEquals(executed.get(i).at("/data/order/orderId").asText(), fill.get("orderId").asText());
        }
        assertNotEquals(fills.get(0).get("fillId"), fills.get(1).get("fillId"));
    }

    @Test
    void callsHappenOnceWithoutLookaheadAndWithoutOrders() {
        Engine e = engine();
        e.step(5);
        assertTrue(events(e, "CALL_STARTED").isEmpty());
        assertEquals(0, json(e.snapshot()).get("calls").size());
        e.step(1);
        JsonNode open = json(e.snapshot()).at("/calls/0");
        assertTrue(open.get("endedAt").isNull());
        assertTrue(open.get("summary").isNull(), "summary is not known before the call ends");
        String callId = open.get("callId").asText();

        Engine restarted = engine();
        restarted.step(1000);
        assertEquals(3, events(restarted, "CALL_STARTED").size());
        assertEquals(3, events(restarted, "CALL_ENDED").size());
        assertEquals(1, events(restarted, "CALL_STARTED").stream()
                .filter(x -> x.at("/data/callId").asText().equals(callId)).count());
        JsonNode detail = json(restarted.callDetail(callId));
        assertEquals("NEWS", detail.at("/topic/kind").asText());
        assertEquals(2, detail.get("lines").size());
        assertTrue(events(restarted, "MESSAGE_POSTED").stream().anyMatch(x -> x.toString().contains(callId)));
        assertTrue(events(restarted).stream().filter(x -> x.get("type").asText().startsWith("ORDER_"))
                .noneMatch(x -> x.toString().contains("call_")), "calls never create orders");
        events(restarted, "CALL_STARTED").forEach(x -> {
            JsonNode news = events(restarted, "NEWS_RECEIVED").stream()
                    .filter(n -> n.at("/data/news/newsId").equals(x.at("/data/topic/id"))).findFirst().orElseThrow();
            assertTrue(news.get("seq").asLong() < x.get("seq").asLong(), "topic published before the call");
        });
    }

    @Test
    void repeatedCallActionCreatesNothing() {
        Engine e = engine();
        e.step(6);
        long seq = e.lastSeq();
        Fixtures fixtures = Fixtures.load(FIXTURES, mapper);
        Fixtures.Action again = fixtures.actionsAt(6).stream().filter(a -> a.type().equals("call")).findFirst().orElseThrow();
        Model.Agent from = new Model.Agent();
        from.agentId = again.agentId();
        e.startCall(from, again);
        assertEquals(seq, e.lastSeq());
        assertEquals(1, json(e.snapshot()).get("calls").size());
    }

    /** Releases all orders at the same instant, one thread each. */
    private static List<Model.Order> concurrently(List<java.util.concurrent.Callable<Model.Order>> orders)
            throws Exception {
        var pool = java.util.concurrent.Executors.newFixedThreadPool(orders.size());
        var ready = new java.util.concurrent.CountDownLatch(orders.size());
        var go = new java.util.concurrent.CountDownLatch(1);
        try {
            var futures = orders.stream().map(order -> pool.submit(() -> {
                ready.countDown();
                go.await();
                return order.call();
            })).toList();
            assertTrue(ready.await(10, java.util.concurrent.TimeUnit.SECONDS));
            go.countDown();
            List<Model.Order> done = new ArrayList<>();
            for (var f : futures) {
                done.add(f.get(30, java.util.concurrent.TimeUnit.SECONDS));
            }
            return done;
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void concurrentOrdersOfOneAgentNeverExceedItsCap() throws Exception {
        Engine e = engine();
        List<java.util.concurrent.Callable<Model.Order>> orders = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            orders.add(() -> e.placeOrder("agt_crypto", "BUY", new BigDecimal("0.006"))); // margin ~25 of 50
        }
        List<Model.Order> done = concurrently(orders);
        assertEquals(1, done.stream().filter(o -> o.status.equals("FILLED")).count());
        assertEquals(7, done.stream().filter(o -> o.status.equals("REJECTED")
                && o.rejection.code().equals("AGENT_LIMIT")).count());
        JsonNode portfolio = json(e.agentDetail("agt_crypto")).get("portfolio");
        assertEquals(1, portfolio.get("positions").size());
        assertTrue(new BigDecimal(portfolio.get("marginUsed").asText()).compareTo(new BigDecimal("50.00")) <= 0);
    }

    @Test
    void concurrentOrdersOfManyAgentsNeverExceedTheGlobalCap() throws Exception {
        for (int round = 0; round < 5; round++) {
            database();
            engine();
            // per-agent limits of 200 so that only the global cap (300) can stop the orders
            Model.World world = store().latest().orElseThrow();
            world.budgets.values().forEach(b -> b.limit = new BigDecimal("200.00"));
            store().save(world);
            Engine e = engine();
            // each order needs about 120 to 126 of margin: any two fit, a third never does
            var volumes = java.util.Map.of("agt_crypto", "0.030", "agt_gold", "0.06", "agt_forex", "0.11",
                    "agt_index", "0.5");
            List<java.util.concurrent.Callable<Model.Order>> orders = new ArrayList<>();
            volumes.forEach((agent, volume) -> orders.add(() -> e.placeOrder(agent, "BUY", new BigDecimal(volume))));
            List<Model.Order> done = concurrently(orders);

            assertEquals(2, done.stream().filter(o -> o.status.equals("FILLED")).count());
            assertEquals(2, done.stream().filter(o -> o.status.equals("REJECTED")
                    && o.rejection.code().equals("GLOBAL_LIMIT")).count());
            assertEquals(2, events(e, "ORDER_EXECUTED").size());
            BigDecimal used = new BigDecimal(json(e.snapshot()).at("/account/marginUsed").asText());
            assertTrue(used.compareTo(new BigDecimal("300.00")) <= 0, "margin " + used);
            assertTrue(used.compareTo(new BigDecimal("200")) > 0, "two orders really are open: " + used);
        }
    }

    private JsonNode budget(Engine e, String agent) {
        return json(e.agentDetail(agent)).get("budget");
    }

    /** Spec demo: 50 → ends at 35 → cap 25 → 35 → 50, every change with the event that caused it. */
    @Test
    void goldBudgetFallsAndRecoversAsRoundsAreApproved() {
        Engine e = engine();
        e.step(23);
        assertEquals("50.00", budget(e, "agt_gold").get("limit").asText());
        assertEquals("35.00", budget(e, "agt_gold").get("balance").asText());
        assertEquals("REVIEW", json(e.agentDetail("agt_gold")).at("/agent/state").asText());
        assertEquals("0.00", budget(e, "agt_gold").get("effectiveLimit").asText());
        e.step(1);
        assertEquals("25.00", budget(e, "agt_gold").get("limit").asText());
        e.step(24);
        assertEquals("35.00", budget(e, "agt_gold").get("limit").asText());
        assertEquals("CAUTIOUS", json(e.agentDetail("agt_gold")).at("/agent/state").asText());
        assertEquals("17.50", budget(e, "agt_gold").get("effectiveLimit").asText());
        e.step(24);
        assertEquals("50.00", budget(e, "agt_gold").get("limit").asText());
        assertEquals("NORMAL", json(e.agentDetail("agt_gold")).at("/agent/state").asText());

        JsonNode history = json(e.agentDetail("agt_gold")).get("budgetHistory");
        List<String> limits = new ArrayList<>();
        List<String> codes = new ArrayList<>();
        history.forEach(h -> {
            limits.add(h.get("limit").asText());
            codes.add(h.get("reasonCode").asText());
            String cause = h.get("causeEventId").asText();
            assertTrue(events(e).stream().anyMatch(x -> x.get("eventId").asText().equals(cause)), cause);
        });
        assertEquals(List.of("25.00", "35.00", "50.00"), limits);
        assertEquals(List.of("ROUND_LOSS", "ROUND_APPROVED", "ROUND_APPROVED"), codes);
        assertEquals("1800.00", json(e.snapshot()).at("/account/initialBalance").asText());
        assertEquals(json(e.snapshot()).get("agents").size(), json(e.snapshot()).at("/account/allocations").size());
    }

    @Test
    void promotionOnlyAtRoundEndWithAllCriteria() {
        Engine e = engine();
        e.step(71);
        assertTrue(events(e, "AGENT_PROMOTED").isEmpty(), "three wins are not enough before the round closes");
        e.step(1);
        assertEquals(1, events(e, "AGENT_PROMOTED").size());
        JsonNode criteria = events(e, "PROMOTION_EVALUATED").stream()
                .filter(x -> x.at("/data/eligible").asBoolean()).findFirst().orElseThrow().at("/data/criteria");
        assertEquals(6, criteria.size());
    }

    @Test
    void riskViolationPutsTheAgentInReviewAndBlocksPromotionAndNewPositions() {
        Engine e = engine();
        e.step(28);
        assertEquals("REVIEW", json(e.agentDetail("agt_forex")).at("/agent/state").asText());
        assertEquals("AGENT_IN_REVIEW", e.placeOrder("agt_forex", "BUY", new BigDecimal("0.01")).rejection.code());
        e.step(1000);
        assertTrue(events(e, "AGENT_PROMOTED").stream().noneMatch(x -> x.get("agentId").asText().equals("agt_forex")));
        assertEquals("RULE_VIOLATION",
                json(e.agentDetail("agt_forex")).at("/budgetHistory/0/reasonCode").asText());
    }

    @Test
    void demotionWithFullLabWaitsInReviewAndHiresNobody() {
        Engine e = engine();
        e.step(80);
        assertEquals("SIM_DESK", json(e.agentDetail("agt_crypto")).at("/agent/floor").asText());
        assertEquals("REJECTED", e.placeOrder("agt_crypto", "BUY", BigDecimal.ONE).status);
        e.step(16);
        JsonNode agent = json(e.agentDetail("agt_crypto")).get("agent");
        assertEquals("SIM_DESK", agent.get("floor").asText());
        assertEquals("REVIEW", agent.get("state").asText());
        assertTrue(agent.get("awaitingLabSeat").asBoolean());
        assertEquals(1, events(e, "AGENT_DEMOTED").size());
        assertEquals(1, events(e, "ROOKIE_JOINED").size());
        Engine restarted = engine();
        assertTrue(json(restarted.agentDetail("agt_crypto")).at("/agent/awaitingLabSeat").asBoolean());
    }

    @Test
    void rulesNeverLiftAManualPauseAndResumeRestoresTheStateUnderneath() {
        Engine e = engine();
        e.pauseAgent("agt_gold", null);
        e.step(30);
        assertEquals("PAUSED", json(e.agentDetail("agt_gold")).at("/agent/state").asText());
        e.resumeAgent("agt_gold", null);
        String state = json(e.agentDetail("agt_gold")).at("/agent/state").asText();
        assertEquals("NORMAL", state, "paused before the losing trade opened, so no loss to react to");

        e.restart();
        e.step(23);
        assertEquals("REVIEW", json(e.agentDetail("agt_gold")).at("/agent/state").asText());
        e.pauseAgent("agt_gold", null);
        e.step(1);
        assertEquals("PAUSED", json(e.agentDetail("agt_gold")).at("/agent/state").asText());
        e.resumeAgent("agt_gold", null);
        assertEquals("REVIEW", json(e.agentDetail("agt_gold")).at("/agent/state").asText());
    }

    @Test
    void roundEndClosesPositionsEvenUnderGlobalPause() {
        Engine e = engine();
        e.step(10);
        e.pauseAgent("agt_gold", null);
        e.globalPause(true, null);
        e.step(14);
        assertEquals(0, json(e.agentDetail("agt_gold")).at("/portfolio/positions").size());
        assertEquals(0, json(e.agentDetail("agt_crypto")).at("/portfolio/positions").size());
    }

    @Test
    void chatAloneNeverApprovesARound() {
        Engine e = engine();
        e.step(24);
        assertTrue(events(e, "MESSAGE_POSTED").stream().anyMatch(x -> x.get("agentId").asText().equals("agt_index")
                || x.at("/data/message/toAgentId").asText().equals("agt_index")) || !events(e, "CALL_STARTED").isEmpty(),
                "there was talk in the round");
        assertEquals("50.00", budget(e, "agt_index").get("limit").asText());
        assertEquals(0, budget(e, "agt_index").get("approvedStreak").asInt());
        JsonNode results = events(e, "ROUND_FINISHED").get(0).at("/data/results");
        for (JsonNode r : results) {
            if (r.get("agentId").asText().equals("agt_index")) {
                assertFalse(r.get("approved").asBoolean(), "no closed trade and no test");
            }
        }
    }

    @Test
    void unsafeRulesAreRefusedAtStartUp() {
        Model.Rules rules = new Model.Rules();
        rules.cautiousFactor = new BigDecimal("2");
        assertThrows(IllegalStateException.class, () -> rules.validate(new BigDecimal("1800"), 16));
        Model.Rules unordered = new Model.Rules();
        unordered.ladder = List.of(new BigDecimal("50"), new BigDecimal("25"));
        assertThrows(IllegalStateException.class, () -> unordered.validate(new BigDecimal("1800"), 16));
        Model.Rules noSample = new Model.Rules();
        noSample.minTrades = 0;
        assertThrows(IllegalStateException.class, () -> noSample.validate(new BigDecimal("1800"), 16));
        Model.Rules capAboveGlobal = new Model.Rules();
        capAboveGlobal.globalLimit = new BigDecimal("40");
        assertThrows(IllegalStateException.class, () -> capAboveGlobal.validate(new BigDecimal("1800"), 16));
        new Model.Rules().validate(new BigDecimal("1800"), 16);
    }

    @Test
    void aLosingRoundWhilePausedStillMakesTheAgentCautiousOnResume() {
        Model.Rules rules = new Model.Rules();
        rules.maxLossPct = new BigDecimal("0.90"); // the loss counts as a bad round without reaching the maximum
        Engine e = new Engine(store(), Fixtures.load(FIXTURES, mapper), new VaultService(vaultDir),
                new SimulatorBroker(new BigDecimal("2"), BigDecimal.ONE, BigDecimal.ONE), Clock.systemUTC(), rules);
        e.step(12);
        e.pauseAgent("agt_gold", null);
        e.step(12);
        assertEquals("PAUSED", json(e.agentDetail("agt_gold")).at("/agent/state").asText());
        e.resumeAgent("agt_gold", null);
        assertEquals("CAUTIOUS", json(e.agentDetail("agt_gold")).at("/agent/state").asText());
    }

    @Test
    void maxLossHitWhilePausedResumesInReview() {
        Model.Rules rules = new Model.Rules();
        rules.maxLossPct = new BigDecimal("0.20"); // 10.00: reached by the open position before the round ends
        Engine e = new Engine(store(), Fixtures.load(FIXTURES, mapper), new VaultService(vaultDir),
                new SimulatorBroker(new BigDecimal("2"), BigDecimal.ONE, BigDecimal.ONE), Clock.systemUTC(), rules);
        e.step(12);
        assertEquals("NORMAL", json(e.agentDetail("agt_gold")).at("/agent/state").asText());
        e.pauseAgent("agt_gold", null);
        e.step(11);
        assertEquals("PAUSED", json(e.agentDetail("agt_gold")).at("/agent/state").asText());
        assertTrue(new BigDecimal(budget(e, "agt_gold").get("lossUsed").asText()).compareTo(new BigDecimal("10.00")) >= 0);
        e.resumeAgent("agt_gold", null);
        assertEquals("REVIEW", json(e.agentDetail("agt_gold")).at("/agent/state").asText());
    }

    @Test
    void internalPromoteRefusesPausedAgentsEvenWithCriteriaMet() {
        Engine e = engine();
        e.step(71);
        e.pauseAgent("agt_crypto", null);
        e.step(1);
        assertTrue(events(e, "AGENT_PROMOTED").isEmpty());
        assertFalse(e.promote("agt_crypto", "manual-evaluation"));
        e.resumeAgent("agt_crypto", null);
        assertTrue(e.promote("agt_crypto", "manual-evaluation"));
    }

    @Test
    void waitingDemotedAgentTakesTheNextLabSeatInsteadOfARookieInOrderOfArrival() {
        Engine e = engine();
        e.step(96); // scripted: crypto violates upstairs and is demoted while the Lab is full
        assertTrue(json(e.agentDetail("agt_crypto")).at("/agent/awaitingLabSeat").asBoolean());
        assertEquals(1, events(e, "ROOKIE_JOINED").size());

        Model.World w = store().latest().orElseThrow();
        // a second agent waits too, having arrived later
        Model.Agent second = w.agent("agt_forex");
        second.floor = "SIM_DESK";
        second.deskId = "desk_sim_desk_2";
        second.state = "REVIEW";
        second.awaitingLabSeat = true;
        w.records.get("agt_forex").waitingSince = w.records.get("agt_crypto").waitingSince + 1;
        w.records.get("agt_forex").demotionId = "dem_second";
        // give the index agent everything the criteria ask for
        Model.Agent index = w.agent("agt_index");
        index.state = "NORMAL";
        w.records.get("agt_index").closedTrades = 3;
        w.records.get("agt_index").violations = 0;
        w.budgets.get("agt_index").approvedStreak = 2;
        w.portfolios.get("agt_index").realizedPnl = new BigDecimal("5.00");
        Model.TestRun test = new Model.TestRun();
        test.testId = "tst_extra";
        test.strategyId = index.strategyId;
        test.passed = true;
        w.tests.add(test);
        String seat = index.deskId;
        store().save(w);

        Engine restarted = engine();
        assertTrue(restarted.promote("agt_index", "extra-evaluation"));
        JsonNode crypto = json(restarted.agentDetail("agt_crypto")).get("agent");
        assertEquals("LAB", crypto.get("floor").asText());
        assertEquals(seat, crypto.get("deskId").asText());
        assertFalse(crypto.get("awaitingLabSeat").asBoolean());
        assertTrue(json(restarted.agentDetail("agt_forex")).at("/agent/awaitingLabSeat").asBoolean(), "FIFO");
        assertEquals(1, events(restarted, "ROOKIE_JOINED").size(), "no rookie for that vacancy");

        Engine again = engine();
        assertFalse(again.promote("agt_index", "extra-evaluation"));
        assertEquals(seat, json(again.agentDetail("agt_crypto")).at("/agent/deskId").asText());
        assertEquals(5, json(again.snapshot()).get("agents").size());
    }

    @Test
    void areaHistoryUsesTheSameFiltersAndNeverExposesEvaluationResults() {
        Engine e = engine();
        e.step(8);
        VaultService vault = new VaultService(vaultDir);
        Instant now = Instant.parse(json(e.snapshot()).at("/replay/simTime").asText());
        vault.write("Pesquisas/futura.md", java.util.Map.of("conhecido_em", "2026-01-05T20:00:00Z", "mercado", "CRYPTO"), "futuro");
        vault.write("Pesquisas/sem_data.md", java.util.Map.of("mercado", "CRYPTO"), "sem data");
        vault.write("Pesquisas/outra_sessao.md", java.util.Map.of("conhecido_em", "2026-01-05T13:00:00Z",
                "mercado", "CRYPTO", "sessao", "ses_outra"), "outra");
        vault.write("Pesquisas/manual.md", java.util.Map.of("conhecido_em", "2026-01-05T13:00:00Z", "mercado", "CRYPTO"),
                "nota à mão");

        List<VaultService.Note> history = vault.readArea("CRYPTO", now, e.sessionId(), 50);
        assertEquals(2, history.size(), history.toString());
        assertTrue(history.get(0).noteRef().startsWith("Pesquisas/" + e.sessionId() + "/"), "newest first");
        assertEquals("Pesquisas/manual.md", history.get(1).noteRef());
        assertTrue(history.stream().noneMatch(n -> n.markdown().contains("Avaliação: P&L")));
        assertEquals(1, vault.readArea("CRYPTO", now, e.sessionId(), 1).size());
        assertTrue(vault.readArea("GOLD", now, e.sessionId(), 50).isEmpty());
    }

    @Test
    void limitsAndPausesRejectOrders() {
        Engine e = engine();
        e.step(26);
        assertEquals("AGENT_LIMIT", json(e.agentDetail("agt_forex")).at("/orders/0/rejection/code").asText());

        Engine paused = engine();
        paused.restart();
        paused.pauseAgent("agt_crypto", null);
        paused.step(9);
        assertEquals("AGENT_PAUSED", json(paused.agentDetail("agt_crypto")).at("/orders/0/rejection/code").asText());
        paused.resumeAgent("agt_crypto", null);
        assertEquals("NORMAL", json(paused.agentDetail("agt_crypto")).at("/agent/state").asText());

        paused.restart();
        paused.globalPause(true, null);
        paused.step(9);
        assertEquals("GLOBAL_PAUSE", json(paused.agentDetail("agt_crypto")).at("/orders/0/rejection/code").asText());
        assertTrue(engine().snapshot().contains("\"globalPause\":true"), "global pause survives restart");
    }

    @Test
    void globalLimitCountsEveryAgentMargin() {
        Model.World w = new Model.World();
        Model.Agent a = new Model.Agent();
        a.agentId = "a";
        for (String id : List.of("a", "b")) {
            Model.Portfolio p = new Model.Portfolio();
            p.marginUsed = new BigDecimal(id.equals("b") ? "295.00" : "0.00");
            w.portfolios.put(id, p);
            Model.Budget b = new Model.Budget();
            b.limit = new BigDecimal("50.00");
            w.budgets.put(id, b);
        }
        var spec = new io.github.blackxzin.tradingfloors.broker.BrokerAdapter.SymbolSpec("X", "CRYPTO",
                BigDecimal.ONE, new BigDecimal("0.1"), new BigDecimal("0.1"), 1);
        var broker = new SimulatorBroker(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO).status();
        assertEquals("GLOBAL_LIMIT", Risk.check(w, a, spec, BigDecimal.ONE, BigDecimal.TEN, false, broker).code());
        assertEquals("VOLUME_MIN",
                Risk.check(w, a, spec, new BigDecimal("0.01"), BigDecimal.TEN, false, broker).code());
        assertEquals("VOLUME_STEP",
                Risk.check(w, a, spec, new BigDecimal("0.15"), BigDecimal.TEN, false, broker).code());
        var real = new io.github.blackxzin.tradingfloors.broker.BrokerAdapter.Status("SIMULATOR", true,
                io.github.blackxzin.tradingfloors.broker.BrokerAdapter.AccountMode.REAL, true, "");
        assertEquals("REAL_ACCOUNT", Risk.check(w, a, spec, BigDecimal.ONE, BigDecimal.TEN, false, real).code());
    }

    @Test
    void enteringReviewClosesTheOpenPosition() {
        Engine e = engine();
        e.placeOrder("agt_crypto", "BUY", new BigDecimal("0.001"));
        e.placeOrder("agt_crypto", "BUY", new BigDecimal("0.0001"));
        JsonNode snapshot = json(e.snapshot());
        for (JsonNode p : snapshot.get("portfolios")) {
            assertEquals(0, p.get("positions").size());
        }
        assertEquals(1, events(e, "REVIEW_STARTED").size());
        assertEquals(2, events(e, "ORDER_EXECUTED").size());
    }

    @Test
    void promotionAddsTheBonusOnceFromTheNextRound() {
        Engine e = engine();
        String cause = null;
        for (int step = 0; step < 96 && events(e, "AGENT_PROMOTED").isEmpty(); step++) {
            e.step(1);
        }
        JsonNode promoted = events(e, "AGENT_PROMOTED").get(0);
        List<JsonNode> bonus = events(e, "BUDGET_CHANGED").stream()
                .filter(x -> x.at("/data/reasonCode").asText().equals("PROMOTION_BONUS")).toList();
        assertEquals(1, bonus.size());
        cause = bonus.get(0).at("/data/reason").asText();
        assertTrue(cause.contains(promoted.at("/data/promotionId").asText()), cause);
        BigDecimal before = new BigDecimal(bonus.get(0).at("/data/previousLimit").asText());
        BigDecimal after = new BigDecimal(bonus.get(0).at("/data/budget/limit").asText());
        assertEquals(0, after.subtract(before).compareTo(new BigDecimal("100")));

        // a restart does not grant it again, and a later demotion takes it away
        Engine restarted = engine();
        restarted.step(1000);
        assertEquals(1, events(restarted, "BUDGET_CHANGED").stream()
                .filter(x -> x.at("/data/reasonCode").asText().equals("PROMOTION_BONUS")).count());
        for (JsonNode b : json(restarted.snapshot()).get("budgets")) {
            assertEquals(0, new BigDecimal(b.get("bonus").asText()).signum(), b.toString());
        }
    }

    @Test
    void promotionBonusNeverPassesTheGlobalCap() {
        Model.Rules rules = new Model.Rules();
        rules.globalLimit = new BigDecimal("80.00");
        Engine e = new Engine(store(), Fixtures.load(FIXTURES, mapper), new VaultService(vaultDir),
                new SimulatorBroker(new BigDecimal("2"), BigDecimal.ONE, BigDecimal.ONE), Clock.systemUTC(), rules);
        e.step(1000);
        for (JsonNode x : events(e, "BUDGET_CHANGED")) {
            assertTrue(new BigDecimal(x.at("/data/budget/limit").asText()).compareTo(rules.globalLimit) <= 0);
        }
    }
}
