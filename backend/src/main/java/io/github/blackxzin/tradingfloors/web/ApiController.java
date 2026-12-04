package io.github.blackxzin.tradingfloors.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.blackxzin.tradingfloors.engine.Engine;
import io.github.blackxzin.tradingfloors.engine.InvalidRequest;
import io.github.blackxzin.tradingfloors.engine.Store;
import io.github.blackxzin.tradingfloors.engine.Model;
import io.github.blackxzin.tradingfloors.integration.ai.LlmResult;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.function.Consumer;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

@RestController
@RequestMapping("/api/v1")
public class ApiController {

    private final Engine engine;
    private final Store store;
    private final ObjectMapper mapper;
    private final ConcurrentMap<String, CompletableFuture<Store.Saved>> researchInFlight = new ConcurrentHashMap<>();

    public ApiController(Engine engine, Store store, ObjectMapper mapper) {
        this.engine = engine;
        this.store = store;
        this.mapper = mapper;
    }

    private static ResponseEntity<String> body(int status, String json) {
        return ResponseEntity.status(status)
                .header("Content-Type", status < 400 ? "application/json;charset=UTF-8" : "application/problem+json")
                .body(json);
    }

    private static ResponseEntity<String> found(String json) {
        return json == null ? body(404, Problem.json(404, "NOT_FOUND", "Não encontrado.")) : body(200, json);
    }

    /** 503 when the live cycle stopped: the runner restarts the backend. */
    @GetMapping("/health")
    ResponseEntity<String> health() {
        return engine.cycleHealthy() ? body(200, "{\"status\":\"UP\"}")
                : body(503, Problem.json(503, "LIVE_CYCLE_STALLED", "Ciclo ao vivo parado."));
    }

    @GetMapping("/snapshot")
    ResponseEntity<String> snapshot() {
        return body(200, engine.snapshot());
    }

    /** Downloadable Markdown report, generated on demand in memory; no filesystem writes. */
    @GetMapping(value = "/reports/dog", produces = "text/markdown;charset=UTF-8")
    ResponseEntity<byte[]> dogReport(@RequestParam Instant from, @RequestParam Instant to) {
        byte[] report = engine.dogReport(from, to).getBytes(StandardCharsets.UTF_8);
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_TYPE, "text/markdown;charset=UTF-8")
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=dog-patrol-report.md")
                .body(report);
    }

    @GetMapping("/agents/{id}")
    ResponseEntity<String> agent(@PathVariable String id) {
        return found(engine.agentDetail(id));
    }

    @GetMapping("/agents/{id}/chart")
    ResponseEntity<String> chart(@PathVariable String id, @RequestParam(required = false) String symbol) {
        return found(engine.chart(id, symbol));
    }

    @GetMapping("/news")
    ResponseEntity<String> news(@RequestParam(required = false) Instant before,
            @RequestParam(defaultValue = "50") int limit) {
        if (limit < 1 || limit > 100) {
            throw new InvalidRequest("limit deve ficar entre 1 e 100");
        }
        return body(200, engine.news(before, limit));
    }

    @GetMapping("/hypotheses")
    ResponseEntity<String> hypotheses(@RequestParam(required = false) String market) {
        return body(200, engine.hypotheses(market));
    }

    @GetMapping("/tests/{id}")
    ResponseEntity<String> test(@PathVariable String id) {
        return found(engine.test(id));
    }

    @GetMapping("/orders/{id}")
    ResponseEntity<String> order(@PathVariable String id) {
        return found(engine.order(id));
    }

    @GetMapping("/calls/{id}")
    ResponseEntity<String> call(@PathVariable String id) {
        return found(engine.callDetail(id));
    }

    @GetMapping("/notes")
    ResponseEntity<String> note(@RequestParam String ref) {
        var note = engine.note(ref);
        return found(note == null ? null : write(note));
    }

    private String write(Object o) {
        try {
            return mapper.writeValueAsString(o);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    // ------------------------------------------------------------------ commands

    private static final String JSON_TYPE = "application/json";

    @PostMapping(value = "/replay/{command}", consumes = JSON_TYPE)
    ResponseEntity<String> replay(@PathVariable String command,
            @RequestHeader(value = "Idempotency-Key", required = false) String key, HttpServletRequest request)
            throws IOException {
        return command(key, request, in -> {
            switch (command) {
                case "play" -> engine.play();
                case "pause" -> engine.pause();
                case "step" -> engine.step(integer(in, "steps"));
                case "speed" -> engine.speed(integer(in, "speed"));
                case "restart" -> engine.restart();
                default -> throw new NotFound();
            }
        });
    }

    @PostMapping(value = "/agents/{id}/{command}", consumes = JSON_TYPE)
    ResponseEntity<String> agentCommand(@PathVariable String id, @PathVariable String command,
            @RequestHeader(value = "Idempotency-Key", required = false) String key, HttpServletRequest request)
            throws IOException {
        return command(key, request, in -> {
            boolean ok = switch (command) {
                case "pause" -> engine.pauseAgent(id, reason(in));
                case "resume" -> engine.resumeAgent(id, reason(in));
                default -> throw new NotFound();
            };
            if (!ok) {
                throw new NotFound();
            }
        });
    }

    /** Read-only research result; no caller-provided prompt, context, path or risk fields. */
    @PostMapping("/agents/{id}/research")
    ResponseEntity<String> research(@PathVariable String id,
            @RequestHeader(value = "Idempotency-Key", required = false) String key, HttpServletRequest request)
            throws IOException {
        if (key == null || key.isBlank() || key.length() > 200) {
            return body(400, Problem.json(400, "IDEMPOTENCY_KEY", "Header Idempotency-Key obrigatório."));
        }
        byte[] raw = request.getInputStream().readNBytes(LocalOnlyFilter.MAX_BODY + 1);
        if (raw.length > LocalOnlyFilter.MAX_BODY) {
            return body(413, Problem.json(413, "BODY_TOO_LARGE", "Corpo acima de 16 KiB."));
        }
        if (raw.length != 0) {
            throw new InvalidRequest("Pesquisa não aceita corpo.");
        }
        String requestHash = hash(request.getRequestURI());
        var saved = store.idempotent(key);
        if (saved.isPresent()) {
            return saved.get().requestHash().equals(requestHash) ? body(saved.get().status(), saved.get().response())
                    : body(409, Problem.json(409, "IDEMPOTENCY_CONFLICT", "Chave já usada com outro pedido."));
        }
        CompletableFuture<Store.Saved> pending = new CompletableFuture<>();
        CompletableFuture<Store.Saved> active = researchInFlight.putIfAbsent(key, pending);
        if (active != null) {
            Store.Saved result;
            try {
                result = active.join();
            } catch (CompletionException e) {
                throw new IllegalStateException("Pesquisa idempotente concorrente falhou.", e.getCause());
            }
            return result.requestHash().equals(requestHash) ? body(result.status(), result.response())
                    : body(409, Problem.json(409, "IDEMPOTENCY_CONFLICT", "Chave já usada com outro pedido."));
        }
        try {
            LlmResult result = engine.research(id);
            Store.Saved completed = new Store.Saved(requestHash, 200, write(result));
            store.remember(key, completed);
            pending.complete(completed);
            return body(completed.status(), completed.response());
        } catch (RuntimeException e) {
            pending.completeExceptionally(e);
            throw e;
        } finally {
            researchInFlight.remove(key, pending);
        }
    }

    /** Agent research only: backend owns identity, market, timestamp, note path and all trading risk fields. */
    @PostMapping(value = "/agents/{id}/hypotheses", consumes = JSON_TYPE)
    ResponseEntity<String> hypothesis(@PathVariable String id,
            @RequestHeader(value = "Idempotency-Key", required = false) String key, HttpServletRequest request)
            throws IOException {
        return command(key, request, in -> {
            rejectUnknown(in, java.util.Set.of("title", "idea", "why", "evidence"));
            String title = requiredText(in, "title", 160);
            String idea = requiredText(in, "idea", 3000);
            String why = requiredText(in, "why", 2000);
            engine.createHypothesis(id, title, idea, why, evidence(in));
        });
    }

    /** General agent note with a server-generated path; still uses local-only host, body cap and idempotency. */
    @PostMapping(value = "/agents/{id}/notes", consumes = JSON_TYPE)
    ResponseEntity<String> note(@PathVariable String id,
            @RequestHeader(value = "Idempotency-Key", required = false) String key, HttpServletRequest request)
            throws IOException {
        return command(key, request, in -> {
            rejectUnknown(in, java.util.Set.of("title", "text", "evidence"));
            engine.createAgentNote(id, requiredText(in, "title", 160), requiredText(in, "text", 4000), evidence(in));
        });
    }

    private static void rejectUnknown(JsonNode in, java.util.Set<String> allowed) {
        var names = in.fieldNames();
        while (names.hasNext()) {
            if (!allowed.contains(names.next())) {
                throw new InvalidRequest("Campo desconhecido no pedido.");
            }
        }
    }

    private static java.util.List<Model.Ref> evidence(JsonNode in) {
        JsonNode evidenceNode = in.get("evidence");
        if (evidenceNode != null && !evidenceNode.isArray()) {
            throw new InvalidRequest("evidence deve ser uma lista.");
        }
        java.util.List<Model.Ref> evidence = new java.util.ArrayList<>();
        if (evidenceNode != null) {
            if (evidenceNode.size() > 10) {
                throw new InvalidRequest("No máximo 10 evidências.");
            }
            for (JsonNode item : evidenceNode) {
                if (!item.isObject() || item.size() != 2 || !item.path("kind").isTextual()
                        || !item.path("id").isTextual()) {
                    throw new InvalidRequest("Cada evidência exige kind e id.");
                }
                evidence.add(new Model.Ref(item.path("kind").asText(), item.path("id").asText()));
            }
        }
        return evidence;
    }

    private static String requiredText(JsonNode in, String name, int max) {
        JsonNode value = in.get(name);
        if (value == null || !value.isTextual() || value.asText().isBlank() || value.asText().length() > max) {
            throw new InvalidRequest("Campo textual inválido: " + name);
        }
        return value.asText();
    }

    @PostMapping(value = "/trading/{command}", consumes = JSON_TYPE)
    ResponseEntity<String> trading(@PathVariable String command,
            @RequestHeader(value = "Idempotency-Key", required = false) String key, HttpServletRequest request)
            throws IOException {
        return command(key, request, in -> {
            switch (command) {
                case "pause" -> engine.globalPause(true, reason(in));
                case "resume" -> engine.globalPause(false, reason(in));
                default -> throw new NotFound();
            }
        });
    }

    static final class NotFound extends RuntimeException {
    }

    private static int integer(JsonNode in, String field) {
        JsonNode v = in.get(field);
        if (v == null || !v.isIntegralNumber() || !v.canConvertToInt()) {
            throw new InvalidRequest("Campo inteiro obrigatório: " + field);
        }
        return v.intValue();
    }

    private static String reason(JsonNode in) {
        String reason = in.path("reason").asText("");
        if (reason.length() > 500) {
            throw new InvalidRequest("reason acima de 500 caracteres");
        }
        return reason;
    }

    /** Same key and same request: the stored answer, no second effect. Same key, other request: 409. */
    private synchronized ResponseEntity<String> command(String key, HttpServletRequest request,
            Consumer<JsonNode> effect) throws IOException {
        if (key == null || key.isBlank() || key.length() > 200) {
            return body(400, Problem.json(400, "IDEMPOTENCY_KEY", "Header Idempotency-Key obrigatório."));
        }
        byte[] raw = request.getInputStream().readNBytes(LocalOnlyFilter.MAX_BODY + 1);
        if (raw.length > LocalOnlyFilter.MAX_BODY) {
            return body(413, Problem.json(413, "BODY_TOO_LARGE", "Corpo acima de 16 KiB."));
        }
        String hash = hash(request.getRequestURI() + "\n" + new String(raw, StandardCharsets.UTF_8));
        var saved = store.idempotent(key);
        if (saved.isPresent()) {
            return saved.get().requestHash().equals(hash) ? body(saved.get().status(), saved.get().response())
                    : body(409, Problem.json(409, "IDEMPOTENCY_CONFLICT", "Chave já usada com outro pedido."));
        }
        JsonNode in;
        try {
            in = mapper.readTree(raw);
        } catch (IOException e) {
            throw new InvalidRequest("JSON inválido");
        }
        if (in == null || !in.isObject()) {
            throw new InvalidRequest("O corpo deve ser um objeto JSON");
        }
        effect.accept(in);
        String response = engine.replay();
        store.remember(key, new Store.Saved(hash, 200, response));
        return body(200, response);
    }

    private static String hash(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
