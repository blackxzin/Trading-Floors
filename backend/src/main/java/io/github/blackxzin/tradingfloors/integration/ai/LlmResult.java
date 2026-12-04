package io.github.blackxzin.tradingfloors.integration.ai;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/** Typed, untrusted adapter output. Backend assigns all IDs, authors, timestamps and versions. */
public sealed interface LlmResult permits LlmResult.Summary, LlmResult.Dialogue, LlmResult.Research,
        LlmResult.StrategyProposal {

    record Ref(String kind, String id) { }

    List<Ref> refs();

    record Summary(String text, List<Ref> refs) implements LlmResult { }

    record Dialogue(String text, List<Ref> refs) implements LlmResult { }

    record Research(String title, String text, List<Ref> refs) implements LlmResult { }

    /** Declarative parameters only; never code, volume, budget, risk, order, state or floor. */
    record StrategyProposal(String title, String rationale, Map<String, BigDecimal> parameters,
                            List<Ref> refs) implements LlmResult { }
}
