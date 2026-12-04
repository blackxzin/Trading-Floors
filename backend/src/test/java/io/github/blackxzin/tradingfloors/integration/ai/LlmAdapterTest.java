package io.github.blackxzin.tradingfloors.integration.ai;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

class LlmAdapterTest {
    private static final Instant NOW = Instant.parse("2026-01-05T14:00:00Z");

    private LlmContext context(LlmContext.Task task) {
        return new LlmContext("ses_demo", NOW, "agt_demo", "CRYPTO", task,
                List.of(new LlmContext.News("news_1", "known headline", "known summary", "fixture")),
                List.of(new LlmContext.Note("Pesquisas/ses_demo/hip_1.md", "known research")));
    }

    @Test
    void localModeIsDeterministicAndCitesOnlySuppliedEvidence() {
        var context = context(LlmContext.Task.SUMMARY);
        var local = new DeterministicLlmAdapter();
        var first = local.generate(context);
        assertEquals(first, local.generate(context));
        assertEquals("known headline: known summary", ((LlmResult.Summary) first).text());
        assertEquals(List.of(new LlmResult.Ref("NEWS", "news_1")), first.refs());
    }

    @Test
    void validatorRejectsWrongTaskUnknownFutureRefAndRiskParameter() {
        var context = context(LlmContext.Task.STRATEGY_PROPOSAL);
        assertThrows(IllegalArgumentException.class,
                () -> LlmResultValidator.validate(context, new LlmResult.Summary("wrong type", List.of())));
        assertThrows(IllegalArgumentException.class, () -> LlmResultValidator.validate(context,
                new LlmResult.StrategyProposal("title", "text", Map.of(), List.of(new LlmResult.Ref("NEWS", "future")))));
        assertThrows(IllegalArgumentException.class, () -> LlmResultValidator.validate(context,
                new LlmResult.StrategyProposal("title", "text", Map.of("volume", BigDecimal.ONE), List.of())));
        assertThrows(IllegalArgumentException.class, () -> LlmResultValidator.validate(context,
                new LlmResult.StrategyProposal("title", "text", Map.of("lookbackBars", new BigDecimal("501")), List.of())));
    }

    @Test
    void validatorMakesUntrustedMarkdownInertAndCapsOutput() {
        var input = new LlmContext("ses_demo", NOW, "agt_demo", "CRYPTO", LlmContext.Task.RESEARCH,
                List.of(), List.of());
        var safe = (LlmResult.Research) LlmResultValidator.validate(input,
                new LlmResult.Research("<script>", "![[evil]] [x](javascript:alert(1)) <% run %>", List.of()));
        assertFalse(safe.title().contains("<"));
        assertFalse(safe.text().contains("[["));
        assertFalse(safe.text().contains("<%"));
        assertThrows(IllegalArgumentException.class, () -> LlmResultValidator.validate(input,
                new LlmResult.Research("title", "x".repeat(4_001), List.of())));
    }

    @Test
    void invalidPrimaryResultFallsBackToLocal() {
        var context = context(LlmContext.Task.SUMMARY);
        try (var adapter = new FallbackLlmAdapter(c -> new LlmResult.Summary("bad", List.of(
                new LlmResult.Ref("NEWS", "future"))), new DeterministicLlmAdapter(), Duration.ofSeconds(1))) {
            var result = adapter.generate(context);
            assertEquals("known headline: known summary", ((LlmResult.Summary) result).text());
        }
    }

    @Test
    void timeoutFallsBackToLocal() throws Exception {
        var context = context(LlmContext.Task.SUMMARY);
        var started = new CountDownLatch(1);
        LlmAdapter hanging = c -> {
            started.countDown();
            new CountDownLatch(1).await();
            return null;
        };
        try (var adapter = new FallbackLlmAdapter(hanging, new DeterministicLlmAdapter(), Duration.ofMillis(100))) {
            var result = adapter.generate(context);
            assertTrue(started.await(1, TimeUnit.SECONDS));
            assertEquals("known headline: known summary", ((LlmResult.Summary) result).text());
        }
    }
}
