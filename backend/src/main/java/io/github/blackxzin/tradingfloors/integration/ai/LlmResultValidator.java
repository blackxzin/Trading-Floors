package io.github.blackxzin.tradingfloors.integration.ai;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.Set;

/** Validates shape, size, task and citations; sanitizes text before caller persists it. */
public final class LlmResultValidator {
    private static final Set<String> ALLOWED_PARAMETERS = Set.of("lookbackBars", "entryThreshold", "exitThreshold",
            "maxHoldingBars");

    private LlmResultValidator() { }

    public static LlmResult validate(LlmContext context, LlmResult result) {
        if (result == null || !matches(context.task(), result)) {
            throw new IllegalArgumentException("LLM result does not match task");
        }
        List<LlmResult.Ref> refs = validateRefs(context, result.refs());
        if (result instanceof LlmResult.Summary x) {
            return new LlmResult.Summary(text(x.text(), 1_500, "summary"), refs);
        }
        if (result instanceof LlmResult.Dialogue x) {
            return new LlmResult.Dialogue(text(x.text(), 1_000, "dialogue"), refs);
        }
        if (result instanceof LlmResult.Research x) {
            return new LlmResult.Research(text(x.title(), 120, "research title"), text(x.text(), 4_000, "research"), refs);
        }
        LlmResult.StrategyProposal x = (LlmResult.StrategyProposal) result;
        if (x.parameters() == null || x.parameters().size() > 12) {
            throw new IllegalArgumentException("Invalid strategy parameters");
        }
        for (Map.Entry<String, BigDecimal> entry : x.parameters().entrySet()) {
            String name = entry.getKey();
            BigDecimal value = entry.getValue();
            if (!ALLOWED_PARAMETERS.contains(name) || value == null || Math.max(0, value.scale()) > 8
                    || !inRange(name, value)) {
                throw new IllegalArgumentException("Invalid strategy parameter");
            }
        }
        return new LlmResult.StrategyProposal(text(x.title(), 120, "strategy title"),
                text(x.rationale(), 1_500, "strategy rationale"), Map.copyOf(x.parameters()), refs);
    }

    private static boolean matches(LlmContext.Task task, LlmResult result) {
        return switch (task) {
            case SUMMARY -> result instanceof LlmResult.Summary;
            case DIALOGUE -> result instanceof LlmResult.Dialogue;
            case RESEARCH -> result instanceof LlmResult.Research;
            case STRATEGY_PROPOSAL -> result instanceof LlmResult.StrategyProposal;
        };
    }

    private static boolean inRange(String name, BigDecimal value) {
        return switch (name) {
            case "lookbackBars" -> value.scale() <= 0 && value.compareTo(BigDecimal.ONE) >= 0
                    && value.compareTo(BigDecimal.valueOf(500)) <= 0;
            case "maxHoldingBars" -> value.scale() <= 0 && value.compareTo(BigDecimal.ONE) >= 0
                    && value.compareTo(BigDecimal.valueOf(10_000)) <= 0;
            case "entryThreshold", "exitThreshold" -> value.compareTo(BigDecimal.ONE.negate()) >= 0
                    && value.compareTo(BigDecimal.ONE) <= 0;
            default -> false;
        };
    }

    private static List<LlmResult.Ref> validateRefs(LlmContext context, List<LlmResult.Ref> refs) {
        if (refs == null || refs.size() > 10) {
            throw new IllegalArgumentException("Invalid references");
        }
        Set<String> known = new HashSet<>();
        context.news().forEach(n -> known.add("NEWS\u0000" + n.newsId()));
        context.notes().forEach(n -> known.add("NOTE\u0000" + n.noteRef()));
        List<LlmResult.Ref> safe = new ArrayList<>();
        for (LlmResult.Ref ref : refs) {
            if (ref == null || ref.kind() == null || ref.id() == null || ref.id().length() > 300
                    || !Set.of("NEWS", "NOTE").contains(ref.kind())
                    || !known.contains(ref.kind() + "\u0000" + ref.id())) {
                throw new IllegalArgumentException("Unknown or future reference");
            }
            safe.add(ref);
        }
        return List.copyOf(safe);
    }

    private static String text(String value, int max, String field) {
        if (value == null || value.isBlank() || value.length() > max) {
            throw new IllegalArgumentException("Invalid " + field);
        }
        // Vault content and model output stay inert when written as Markdown.
        return value.replace("\r\n", "\n").replace('\r', '\n').replace("<", "‹").replace(">", "›")
                .replace("[", "［").replace("]", "］").replaceAll("`{3,}|~{3,}", "''' ")
                .replace("`=", "' =").replace("`$=", "' $=");
    }
}
