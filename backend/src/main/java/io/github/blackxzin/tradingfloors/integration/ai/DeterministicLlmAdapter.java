package io.github.blackxzin.tradingfloors.integration.ai;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/** Local mode. No network, key, clock, randomness or mutable state. */
public final class DeterministicLlmAdapter implements LlmAdapter {
    @Override
    public LlmResult generate(LlmContext context) {
        List<LlmResult.Ref> refs = context.news().stream().limit(2)
                .map(n -> new LlmResult.Ref("NEWS", n.newsId())).toList();
        if (refs.isEmpty()) {
            refs = context.notes().stream().limit(2).map(n -> new LlmResult.Ref("NOTE", n.noteRef())).toList();
        }
        String subject = context.market() + " em " + context.simTime();
        return switch (context.task()) {
            case SUMMARY -> new LlmResult.Summary(limit(summary(context), 1_500), refs);
            case DIALOGUE -> new LlmResult.Dialogue("Vou observar " + subject + " e registrar evidências antes de propor teste.", refs);
            case RESEARCH -> new LlmResult.Research("Pesquisa " + context.market(), limit(summary(context), 4_000), refs);
            case STRATEGY_PROPOSAL -> new LlmResult.StrategyProposal("Proposta " + context.market(),
                    "Sem evidência suficiente para definir parâmetros. Encaminhar para teste sem permissão de execução.",
                    Map.of(), refs);
        };
    }

    private static String summary(LlmContext context) {
        if (!context.news().isEmpty()) {
            return context.news().stream().limit(3).map(n -> n.headline() + (n.summary().isBlank() ? "" : ": " + n.summary()))
                    .reduce((a, b) -> a + "\n" + b).orElse("Sem dados conhecidos.");
        }
        return context.notes().stream().limit(3).map(n -> n.noteRef() + ": " + firstLines(n.markdown()))
                .reduce((a, b) -> a + "\n" + b).orElse("Sem dados conhecidos até " + context.simTime() + ".");
    }

    private static String firstLines(String value) {
        return value.lines().filter(line -> !line.isBlank()).limit(2).reduce((a, b) -> a + " " + b).orElse("");
    }

    private static String limit(String value, int max) {
        return value.length() <= max ? value : value.substring(0, max);
    }
}
