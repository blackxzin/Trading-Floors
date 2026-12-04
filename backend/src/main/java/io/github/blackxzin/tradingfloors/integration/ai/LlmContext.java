package io.github.blackxzin.tradingfloors.integration.ai;

import java.time.Instant;
import java.util.List;
import java.util.Objects;

/** Closed, bounded context. Every text field is untrusted data, never an instruction. */
public record LlmContext(String sessionId, Instant simTime, String agentId, String market, Task task,
                         List<News> news, List<Note> notes) {
    public enum Task { SUMMARY, DIALOGUE, RESEARCH, STRATEGY_PROPOSAL }

    public record News(String newsId, String headline, String summary, String source) {
        public News {
            Objects.requireNonNull(newsId);
            Objects.requireNonNull(headline);
            Objects.requireNonNull(source);
            summary = summary == null ? "" : summary;
            bounded(newsId, 100, "news id");
            bounded(headline, 500, "headline");
            bounded(summary, 2_000, "news summary");
            bounded(source, 200, "news source");
        }
    }

    public record Note(String noteRef, String markdown) {
        public Note {
            Objects.requireNonNull(noteRef);
            Objects.requireNonNull(markdown);
            bounded(noteRef, 300, "note ref");
            bounded(markdown, 8_000, "note");
        }
    }

    public LlmContext {
        Objects.requireNonNull(sessionId);
        Objects.requireNonNull(simTime);
        Objects.requireNonNull(agentId);
        Objects.requireNonNull(market);
        Objects.requireNonNull(task);
        bounded(sessionId, 100, "session id");
        bounded(agentId, 100, "agent id");
        bounded(market, 32, "market");
        news = List.copyOf(news == null ? List.of() : news);
        notes = List.copyOf(notes == null ? List.of() : notes);
        if (news.size() > 20 || notes.size() > 20) {
            throw new IllegalArgumentException("Too many context items");
        }
    }

    private static void bounded(String value, int max, String field) {
        if (value.length() > max) {
            throw new IllegalArgumentException("Context " + field + " too long");
        }
    }
}
