package io.github.blackxzin.tradingfloors.web;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.IOException;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.CountDownLatch;

import io.github.blackxzin.tradingfloors.integration.ai.LlmAdapter;
import io.github.blackxzin.tradingfloors.integration.ai.LlmContext;
import io.github.blackxzin.tradingfloors.integration.ai.LlmResult;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.doAnswer;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApiTest {

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) throws IOException {
        var vault = Files.createTempDirectory("vault");
        registry.add("spring.datasource.url", () -> "jdbc:h2:mem:api;MODE=PostgreSQL;DB_CLOSE_DELAY=-1");
        registry.add("spring.datasource.username", () -> "sa");
        registry.add("trading.vault-dir", vault::toString);
    }

    @LocalServerPort
    int port;

    @Autowired
    org.springframework.core.env.Environment env;

    @MockBean
    LlmAdapter llmAdapter;

    final HttpClient http = HttpClient.newHttpClient();

    HttpResponse<String> get(String path) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).build(),
                HttpResponse.BodyHandlers.ofString());
    }

    HttpResponse<String> post(String path, String key, String body, String type, String origin) throws Exception {
        var b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Content-Type", type).POST(HttpRequest.BodyPublishers.ofString(body));
        if (key != null) {
            b.header("Idempotency-Key", key);
        }
        if (origin != null) {
            b.header("Origin", origin);
        }
        return http.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }

    HttpResponse<String> postNoBody(String path, String key, String origin) throws Exception {
        var b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .POST(HttpRequest.BodyPublishers.noBody());
        if (key != null) {
            b.header("Idempotency-Key", key);
        }
        if (origin != null) {
            b.header("Origin", origin);
        }
        return http.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }

    String raw(String request) throws IOException {
        try (Socket s = new Socket("127.0.0.1", port)) {
            s.setSoTimeout(5000);
            s.getOutputStream().write(request.getBytes(StandardCharsets.US_ASCII));
            return new String(s.getInputStream().readNBytes(15), StandardCharsets.US_ASCII);
        }
    }

    @Test
    void foreignHostAndOriginAreRefusedOnRestAndWebSocket() throws Exception {
        assertTrue(raw("GET /api/v1/snapshot HTTP/1.1\r\nHost: evil.example\r\nConnection: close\r\n\r\n").contains("403"));
        assertEquals(403, post("/api/v1/replay/step", "k-evil", "{\"steps\":1}", "application/json",
                "http://evil.example").statusCode());
        String upgrade = "GET /ws/v1?sessionId=x&afterSeq=0 HTTP/1.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                + "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n";
        assertTrue(raw(upgrade + "Host: localhost\r\nOrigin: http://evil.example\r\n\r\n").contains("403"));
        assertTrue(raw(upgrade + "Host: evil.example\r\n\r\n").contains("403"));
        assertTrue(raw(upgrade + "Host: localhost\r\nOrigin: http://localhost:5173\r\n\r\n").contains("101"));
    }

    @Test
    void commandsAreValidatedAndIdempotent() throws Exception {
        String ok = "http://localhost:5173";
        assertEquals(400, post("/api/v1/replay/step", null, "{\"steps\":1}", "application/json", ok).statusCode());
        assertEquals(415, post("/api/v1/replay/step", "a", "{}", "text/plain", ok).statusCode());
        assertEquals(413, post("/api/v1/replay/step", "b", "x".repeat(20_000), "application/json", ok).statusCode());
        assertEquals(400, post("/api/v1/replay/step", "c", "{\"steps\":5000}", "application/json", ok).statusCode());
        assertEquals(400, post("/api/v1/replay/speed", "d", "{\"speed\":3}", "application/json", ok).statusCode());
        assertEquals(404, post("/api/v1/agents/nobody/pause", "e", "{}", "application/json", ok).statusCode());

        post("/api/v1/replay/restart", "restart-1", "{}", "application/json", ok);
        var first = post("/api/v1/replay/step", "same", "{\"steps\":3}", "application/json", ok);
        var repeated = post("/api/v1/replay/step", "same", "{\"steps\":3}", "application/json", ok);
        assertEquals(200, first.statusCode());
        assertEquals(first.body(), repeated.body());
        assertEquals(409, post("/api/v1/replay/step", "same", "{\"steps\":4}", "application/json", ok).statusCode());

        var snapshot = get("/api/v1/snapshot");
        assertTrue(snapshot.body().contains("\"simTime\":\"2026-01-05T13:15:00Z\""), snapshot.body());
        assertTrue(snapshot.body().contains("\"initialBalance\":\"2400.00\""));
        assertTrue(snapshot.body().contains("\"globalLimit\":\"2400.00\""));
        assertTrue(snapshot.body().contains("\"allocatedLimits\":\"2400.00\""));
        assertTrue(snapshot.body().contains("\"targetParticipants\":12"));
        assertEquals(404, get("/api/v1/notes?ref=../../etc/passwd.md").statusCode());
        var missing = get("/api/v1/orders/nope");
        assertEquals(404, missing.statusCode());
        assertFalse(missing.body().contains("Exception"));
        assertEquals(400, get("/api/v1/news?limit=500").statusCode());
    }

    @Test
    void researchEndpointIsBodylessValidatedAndIdempotent() throws Exception {
        when(llmAdapter.generate(any(LlmContext.class)))
                .thenReturn(new LlmResult.Research("Curadoria", "Resumo validado.", java.util.List.of()));
        String path = "/api/v1/agents/agt_crypto/research";
        String origin = "http://localhost:5173";

        var missingKey = postNoBody(path, null, origin);
        assertEquals(400, missingKey.statusCode());
        assertTrue(missingKey.body().contains("\"code\":\"IDEMPOTENCY_KEY\""));

        var first = postNoBody(path, "research-1", origin);
        assertEquals(200, first.statusCode());
        assertTrue(first.headers().firstValue("Content-Type").orElse("").startsWith("application/json"));
        assertTrue(first.body().contains("\"title\":\"Curadoria\""));
        assertTrue(first.body().contains("\"text\":\"Resumo validado.\""));
        assertTrue(first.body().contains("\"refs\":[]"));

        var repeated = postNoBody(path, "research-1", origin);
        assertEquals(200, repeated.statusCode());
        assertEquals(first.body(), repeated.body());
        verify(llmAdapter, times(1)).generate(any(LlmContext.class));

        var conflict = postNoBody("/api/v1/agents/agt_gold/research", "research-1", origin);
        assertEquals(409, conflict.statusCode());
        assertTrue(conflict.body().contains("\"code\":\"IDEMPOTENCY_CONFLICT\""));

        var body = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Idempotency-Key", "research-body")
                .POST(HttpRequest.BodyPublishers.ofString("{}"))
                .build();
        var rejectedBody = http.send(body, HttpResponse.BodyHandlers.ofString());
        assertEquals(400, rejectedBody.statusCode());
        assertTrue(rejectedBody.body().contains("\"code\":\"INVALID_REQUEST\""));
    }

    @Test
    void concurrentResearchDuplicateInvokesAdapterOnceAndReturnsSameResponse() throws Exception {
        CountDownLatch adapterStarted = new CountDownLatch(1);
        CountDownLatch releaseAdapter = new CountDownLatch(1);
        doAnswer(invocation -> {
            adapterStarted.countDown();
            assertTrue(releaseAdapter.await(5, TimeUnit.SECONDS));
            return new LlmResult.Research("Concorrente", "Uma resposta.", java.util.List.of());
        }).when(llmAdapter).generate(any(LlmContext.class));
        String url = "http://127.0.0.1:" + port + "/api/v1/agents/agt_crypto/research";
        var request = HttpRequest.newBuilder(URI.create(url)).header("Idempotency-Key", "research-race")
                .POST(HttpRequest.BodyPublishers.noBody()).build();
        var first = http.sendAsync(request, HttpResponse.BodyHandlers.ofString());
        assertTrue(adapterStarted.await(5, TimeUnit.SECONDS));
        var duplicate = http.sendAsync(request, HttpResponse.BodyHandlers.ofString());
        releaseAdapter.countDown();
        var a = first.get(5, TimeUnit.SECONDS);
        var b = duplicate.get(5, TimeUnit.SECONDS);
        assertEquals(200, a.statusCode());
        assertEquals(a.body(), b.body());
        verify(llmAdapter, times(1)).generate(any(LlmContext.class));
    }

    @Test
    void dogReportIsReadOnlyDownloadAndRejectsUnboundedRange() throws Exception {
        String path = "/api/v1/reports/dog?from=2026-01-05T00:00:00Z&to=2026-01-05T23:59:59Z";
        var report = get(path);
        assertEquals(200, report.statusCode());
        assertTrue(report.headers().firstValue("Content-Disposition").orElse("").contains("attachment"));
        assertTrue(report.body().contains("Modo: REPLAY"));
        assertTrue(report.body().contains("Visão de câmera/ambiente real: indisponível"));
        assertTrue(report.body().contains("fonte fixtures/v1"));
        assertEquals(400, get("/api/v1/reports/dog?from=2026-01-01T00:00:00Z&to=2026-03-01T00:00:00Z").statusCode());
    }

    @Test
    void webSocketResendsAfterSeqAndAsksResyncForUnknownSession() throws Exception {
        post("/api/v1/replay/step", "ws-1", "{\"steps\":2}", "application/json", null);
        String session = get("/api/v1/snapshot").body().split("\"sessionId\":\"")[1].split("\"")[0];

        var inbox = new LinkedBlockingQueue<String>();
        WebSocket.Listener listener = new WebSocket.Listener() {
            final StringBuilder partial = new StringBuilder();

            @Override
            public CompletionStage<?> onText(WebSocket ws, CharSequence data, boolean last) {
                partial.append(data);
                if (last) {
                    inbox.add(partial.toString());
                    partial.setLength(0);
                }
                ws.request(1);
                return null;
            }
        };
        http.newWebSocketBuilder().buildAsync(URI.create("ws://127.0.0.1:" + port + "/ws/v1?sessionId=" + session
                + "&afterSeq=0"), listener).get(5, TimeUnit.SECONDS);
        assertTrue(inbox.poll(5, TimeUnit.SECONDS).contains("\"seq\":1,"));

        http.newWebSocketBuilder().buildAsync(URI.create("ws://127.0.0.1:" + port + "/ws/v1?sessionId=ses_old&afterSeq=0"),
                listener).get(5, TimeUnit.SECONDS);
        String message;
        do {
            message = inbox.poll(5, TimeUnit.SECONDS);
            assertNotNull(message, "expected RESYNC_REQUIRED");
        } while (!message.contains("RESYNC_REQUIRED"));
    }
}
