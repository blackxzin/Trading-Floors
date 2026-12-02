package io.github.blackxzin.tradingfloors.engine;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Optional;

/** Persistence: session state, event log and the unique keys that make effects idempotent. */
@Component
public class Store {

    public record Stored(long seq, String envelope) {
    }

    public record Saved(String requestHash, int status, String response) {
    }

    final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final ObjectMapper mapper;

    public Store(JdbcTemplate jdbc, TransactionTemplate tx, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.mapper = mapper;
    }

    void transaction(Runnable work) {
        tx.executeWithoutResult(status -> work.run());
    }

    Optional<Model.World> latest() {
        return jdbc.query("SELECT world FROM tf_session ORDER BY ordinal DESC LIMIT 1", (rs, i) -> rs.getString(1))
                .stream().findFirst().map(this::readWorld);
    }

    private Model.World readWorld(String json) {
        try {
            return mapper.readValue(json, Model.World.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored session is unreadable", e);
        }
    }

    void save(Model.World w) {
        String json = json(w);
        if (jdbc.update("UPDATE tf_session SET world = ? WHERE session_id = ?", json, w.sessionId) == 0) {
            Long next = jdbc.queryForObject("SELECT COALESCE(MAX(ordinal), 0) + 1 FROM tf_session", Long.class);
            jdbc.update("INSERT INTO tf_session (session_id, ordinal, world) VALUES (?, ?, ?)", w.sessionId, next, json);
        }
    }

    String json(Object o) {
        try {
            return mapper.writeValueAsString(o);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    public List<Stored> eventsAfter(String sessionId, long afterSeq) {
        return jdbc.query("SELECT seq, envelope FROM tf_event WHERE session_id = ? AND seq > ? ORDER BY seq",
                (rs, i) -> new Stored(rs.getLong(1), rs.getString(2)), sessionId, afterSeq);
    }

    public Optional<Saved> idempotent(String key) {
        return jdbc.query("SELECT request_hash, status, response FROM tf_idempotency WHERE idem_key = ?",
                (rs, i) -> new Saved(rs.getString(1), rs.getInt(2), rs.getString(3)), key).stream().findFirst();
    }

    public void remember(String key, Saved saved) {
        jdbc.update("INSERT INTO tf_idempotency (idem_key, request_hash, status, response) VALUES (?, ?, ?, ?)",
                key, saved.requestHash(), saved.status(), saved.response());
    }
}
