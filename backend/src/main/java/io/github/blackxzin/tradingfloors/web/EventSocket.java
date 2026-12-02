package io.github.blackxzin.tradingfloors.web;

import io.github.blackxzin.tradingfloors.engine.Engine;
import io.github.blackxzin.tradingfloors.engine.Store;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Server to client only: replay of missed events after {@code afterSeq}, then live. */
@Configuration
@EnableWebSocket
public class EventSocket extends TextWebSocketHandler implements WebSocketConfigurer {

    private static final String RESYNC = "{\"type\":\"RESYNC_REQUIRED\"}";

    private static final class Client {
        final WebSocketSession socket;
        final String sessionId;
        long lastSent;

        Client(WebSocketSession socket, String sessionId, long lastSent) {
            this.socket = socket;
            this.sessionId = sessionId;
            this.lastSent = lastSent;
        }
    }

    private final Engine engine;
    private final Store store;
    private final String[] origins;
    private final Map<String, Client> clients = new ConcurrentHashMap<>();
    private final ExecutorService sender = Executors.newSingleThreadExecutor();

    public EventSocket(Engine engine, Store store, @Value("${trading.allowed-origins}") String[] origins) {
        this.engine = engine;
        this.store = store;
        this.origins = origins;
        // a slow client must never block the engine lock: all socket writes happen on one other thread
        engine.subscribe(events -> sender.execute(() -> publish(events)));
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(this, "/ws/v1").setAllowedOrigins(origins);
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession raw) {
        raw.setTextMessageSizeLimit(1024);
        var query = UriComponentsBuilder.fromUri(raw.getUri()).build().getQueryParams();
        String sessionId = query.getFirst("sessionId");
        long after;
        try {
            after = Long.parseLong(String.valueOf(query.getFirst("afterSeq")));
        } catch (NumberFormatException e) {
            after = -1;
        }
        WebSocketSession socket = new ConcurrentWebSocketSessionDecorator(raw, 5_000, 2 * 1024 * 1024);
        long afterSeq = after;
        sender.execute(() -> connect(raw.getId(), socket, sessionId, afterSeq));
    }

    /**
     * Runs on the sender thread, in order with publications: whatever is committed before the query is in the
     * backlog (and filtered out of later publications by seq); whatever comes after is published afterwards.
     */
    private void connect(String id, WebSocketSession socket, String sessionId, long after) {
        try {
            if (!engine.sessionId().equals(sessionId) || after < 0 || after > engine.lastSeq()) {
                socket.sendMessage(new TextMessage(RESYNC));
                socket.close(CloseStatus.NORMAL);
                return;
            }
            Client client = new Client(socket, sessionId, after);
            for (Store.Stored e : store.eventsAfter(sessionId, after)) {
                socket.sendMessage(new TextMessage(e.envelope()));
                client.lastSent = e.seq();
            }
            if (socket.isOpen()) {
                clients.put(id, client);
            }
        } catch (IOException | RuntimeException e) {
            clients.remove(id);
        }
    }

    @PreDestroy
    void stop() {
        sender.shutdownNow();
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws IOException {
        session.close(CloseStatus.POLICY_VIOLATION);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        clients.remove(session.getId());
    }

    private void publish(List<Engine.Published> events) {
        for (var entry : clients.entrySet()) {
            Client client = entry.getValue();
            try {
                for (Engine.Published e : events) {
                    boolean resync = e.seq() < 0;
                    if (client.sessionId.equals(e.sessionId()) && (resync || e.seq() > client.lastSent)) {
                        client.socket.sendMessage(new TextMessage(e.envelope()));
                        if (!resync) {
                            client.lastSent = e.seq();
                        }
                    }
                }
            } catch (IOException | RuntimeException e) {
                clients.remove(entry.getKey());
            }
        }
    }

    @Scheduled(fixedRate = 250)
    void tick() {
        engine.tick();
    }
}
