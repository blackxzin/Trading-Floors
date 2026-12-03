package io.github.blackxzin.tradingfloors.integration.broker;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.blackxzin.tradingfloors.broker.BrokerAdapter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Loopback-only adapter. Fake broker is rejected unless constructor is explicitly test-enabled. */
@Component
@ConditionalOnProperty(name = "trading.mode", havingValue = "live")
public final class Mt5BridgeBrokerAdapter implements BrokerAdapter {
    private static final String BROKER = "EXNESS_DEMO";
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);
    private static final Duration MAX_QUOTE_AGE = Duration.ofSeconds(120);
    private static final Map<String, String> MARKETS = Map.of("BTCUSD", "CRYPTO", "XAUUSD", "GOLD",
            "EURUSD", "FOREX", "US500", "INDICES");

    private final URI base;
    private final String token;
    private final boolean allowFake;
    private final Map<String, String> symbolToBroker;
    private final Map<String, String> brokerToSymbol;
    private final ObjectMapper mapper;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(REQUEST_TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER).build();

    public Mt5BridgeBrokerAdapter(
            @Value("${trading.bridge.url:http://127.0.0.1:8792}") String baseUrl,
            @Value("${BRIDGE_TOKEN:}") String token,
            @Value("${trading.bridge.allow-fake:false}") boolean allowFake,
            @Value("${trading.mt5.symbol-map:BTCUSD=BTCUSD,XAUUSD=XAUUSD,EURUSD=EURUSD,US500=US500}") String symbols,
            ObjectMapper mapper) {
        this.base = validateBase(URI.create(baseUrl));
        if (token == null || token.length() < 32 || token.contains("\r") || token.contains("\n")) {
            throw new IllegalArgumentException("BRIDGE_TOKEN must contain at least 32 characters");
        }
        this.token = token;
        this.allowFake = allowFake;
        this.mapper = mapper;
        this.symbolToBroker = parseSymbols(symbols);
        Map<String, String> reverse = new LinkedHashMap<>();
        this.symbolToBroker.forEach((canonical, brokerSymbol) -> {
            if (reverse.put(brokerSymbol, canonical) != null) {
                throw new IllegalArgumentException("Duplicate broker symbol mapping");
            }
        });
        this.brokerToSymbol = Map.copyOf(reverse);
    }

    @Override
    public Status status() {
        try {
            JsonNode health = get("/health");
            String mode = health.path("accountMode").asText("UNKNOWN");
            boolean fake = "FAKE".equals(mode) || health.path("fake").asBoolean(false);
            if (fake && !allowFake) {
                return new Status(BROKER, false, AccountMode.UNKNOWN, false, "Fake bridge refused in live mode.");
            }
            AccountMode accountMode = fake ? AccountMode.DEMO : switch (mode) {
                case "DEMO" -> AccountMode.DEMO;
                case "REAL" -> AccountMode.REAL;
                default -> AccountMode.UNKNOWN;
            };
            boolean connected = health.path("connected").asBoolean(false);
            boolean certain = health.path("stateCertain").asBoolean(false);
            boolean accepting = health.path("acceptingOrders").asBoolean(false);
            if (connected && !accepting) {
                return new Status(BROKER, false, AccountMode.UNKNOWN, false, "MT5 EA trading gate is disabled.");
            }
            return new Status(BROKER, connected, accountMode, certain,
                    fake ? "Explicit fake bridge for tests." : "MT5 bridge status verified.");
        } catch (RuntimeException e) {
            return new Status(BROKER, false, AccountMode.UNKNOWN, false, "MT5 bridge unavailable.");
        }
    }

    @Override
    public Fill submit(Request request, SymbolSpec spec) {
        try {
            JsonNode result;
            if (request.positionId() != null) {
                if (!request.positionId().matches("[0-9]+")) {
                    throw new Rejected("Invalid position ticket.");
                }
                result = post("/positions/" + request.positionId() + "/close",
                        Map.of("clientOrderId", request.clientOrderId()));
            } else {
                if (request.stopLossPrice() == null) {
                    throw new Rejected("Opening order requires broker-side stop loss.");
                }
                Map<String, Object> body = new LinkedHashMap<>();
                body.put("clientOrderId", request.clientOrderId());
                body.put("symbol", mapSymbol(request.symbol()));
                body.put("side", request.side());
                body.put("volume", request.volume().toPlainString());
                body.put("stopLoss", request.stopLossPrice().toPlainString());
                body.put("takeProfit", request.takeProfitPrice() == null ? null : request.takeProfitPrice().toPlainString());
                result = post("/orders", body);
            }
            if ("REJECTED".equals(result.path("status").asText())) {
                throw new Rejected("Broker rejected order before execution.");
            }
            if (!"SENT".equals(result.path("status").asText())) {
                throw new IllegalStateException("Broker order state is unknown.");
            }
            return fill(result);
        } catch (Rejected e) {
            throw e;
        } catch (Exception e) {
            // Every ambiguous transport or provider failure remains UNKNOWN; caller must reconcile, never retry.
            throw new IllegalStateException("MT5 order state unknown; reconcile before new order.");
        }
    }

    @Override
    public Optional<Fill> find(String clientOrderId) {
        JsonNode row = get("/orders/" + encode(clientOrderId));
        return switch (row.path("status").asText("UNKNOWN")) {
            case "NOT_FOUND", "REJECTED" -> Optional.empty();
            case "SENT" -> Optional.of(fill(row));
            case "UNKNOWN" -> throw new IllegalStateException("MT5 order state remains unknown.");
            default -> throw new IllegalStateException("Unrecognised MT5 order state.");
        };
    }

    @Override
    public Optional<Quote> quote(String symbol) {
        JsonNode row = get("/quotes?symbol=" + encode(mapSymbol(symbol)));
        Instant time = Instant.parse(requiredText(row, "time"));
        if (time.isAfter(Instant.now().plusSeconds(5)) || time.isBefore(Instant.now().minus(MAX_QUOTE_AGE))) {
            throw new IllegalStateException("MT5 quote stale or invalid.");
        }
        return Optional.of(new Quote(symbol, decimal(row, "bid"), decimal(row, "ask"), time));
    }

    @Override
    public Optional<SymbolSpec> symbol(String symbol) {
        JsonNode row = get("/symbols/info?symbol=" + encode(mapSymbol(symbol)));
        int leverage = row.path("leverage").asInt(0);
        if (leverage < 1) throw new IllegalStateException("MT5 leverage unavailable.");
        return Optional.of(new SymbolSpec(symbol, MARKETS.getOrDefault(symbol, "CRYPTO"), decimal(row, "contractSize"),
                decimal(row, "volumeMin"), decimal(row, "volumeStep"), leverage));
    }

    @Override
    public List<BrokerPosition> positions() {
        JsonNode rows = get("/positions");
        if (!rows.isArray()) {
            throw new IllegalStateException("MT5 positions response invalid.");
        }
        List<BrokerPosition> result = new ArrayList<>();
        for (JsonNode row : rows) {
            String brokerSymbol = requiredText(row, "symbol");
            String canonical = brokerToSymbol.get(brokerSymbol);
            if (canonical == null) {
                throw new IllegalStateException("Unknown MT5 position symbol; reconciliation required.");
            }
            result.add(new BrokerPosition(requiredText(row, "positionId"), nullableText(row, "clientOrderId"), canonical,
                    requiredText(row, "side"), decimal(row, "volume"), decimal(row, "openPrice")));
        }
        return List.copyOf(result);
    }

    @Override
    public Optional<Account> account() {
        JsonNode row = get("/account");
        String mode = row.path("accountMode").asText("UNKNOWN");
        if ("FAKE".equals(mode) && !allowFake) {
            throw new IllegalStateException("Fake account refused in live mode.");
        }
        if (!row.path("connected").asBoolean(false) || !("DEMO".equals(mode) || (allowFake && "FAKE".equals(mode)))) {
            throw new IllegalStateException("Verified demo account unavailable.");
        }
        return Optional.of(new Account(decimal(row, "balance"), decimal(row, "equity")));
    }

    @Override
    public Optional<Fill> closingFill(String positionId) {
        if (positionId == null || !positionId.matches("[0-9]+")) {
            throw new IllegalArgumentException("Invalid position ticket.");
        }
        JsonNode row = get("/positions/" + positionId + "/close");
        return switch (row.path("status").asText("UNKNOWN")) {
            case "OPEN" -> Optional.empty();
            case "SENT" -> Optional.of(fill(row));
            default -> throw new IllegalStateException("Could not reconcile close fill.");
        };
    }

    private JsonNode get(String path) {
        return exchange("GET", path, null);
    }

    private JsonNode post(String path, Object body) {
        return exchange("POST", path, body);
    }

    private JsonNode exchange(String method, String path, Object body) {
        try {
            HttpRequest.Builder builder = HttpRequest.newBuilder(base.resolve(path)).timeout(REQUEST_TIMEOUT)
                    .header("X-Bridge-Token", token).header("Accept", "application/json");
            if ("POST".equals(method)) {
                builder.header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)));
            } else {
                builder.GET();
            }
            HttpResponse<String> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            JsonNode parsed = mapper.readTree(response.body());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                if (response.statusCode() == 409 && "REJECTED".equals(parsed.path("status").asText())) return parsed;
                throw new BridgeHttpException(response.statusCode());
            }
            return parsed;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("MT5 bridge request interrupted.");
        } catch (IOException e) {
            throw new IllegalStateException("MT5 bridge request failed.");
        }
    }

    private Fill fill(JsonNode row) {
        String fee = row.path("fee").isMissingNode() || row.path("fee").isNull() ? "0" : row.path("fee").asText();
        return new Fill(requiredText(row, "fillId"), decimal(row, "price"), decimal(row, "volume"),
                new BigDecimal(fee), Instant.parse(requiredText(row, "time")), nullableText(row, "positionId"));
    }

    private static BigDecimal decimal(JsonNode row, String field) {
        JsonNode value = row.path(field);
        if (value.isMissingNode() || value.isNull() || !value.isNumber() && !value.isTextual()) {
            throw new IllegalStateException("Missing numeric bridge field: " + field);
        }
        BigDecimal result = new BigDecimal(value.asText());
        if (result.signum() < 0) {
            throw new IllegalStateException("Negative bridge numeric field: " + field);
        }
        return result;
    }

    private static String requiredText(JsonNode row, String field) {
        JsonNode value = row.path(field);
        if (!value.isTextual() || value.asText().isBlank()) {
            throw new IllegalStateException("Missing bridge field: " + field);
        }
        return value.asText();
    }

    private static String nullableText(JsonNode row, String field) {
        JsonNode value = row.path(field);
        return value.isMissingNode() || value.isNull() || value.asText().isBlank() ? null : value.asText();
    }

    private String mapSymbol(String canonical) {
        String symbol = symbolToBroker.get(canonical);
        if (symbol == null) {
            throw new IllegalArgumentException("Unsupported canonical symbol.");
        }
        return symbol;
    }

    private static Map<String, String> parseSymbols(String config) {
        Map<String, String> result = new LinkedHashMap<>();
        for (String pair : config.split(",")) {
            String[] parts = pair.trim().split("=", 2);
            if (parts.length != 2 || !MARKETS.containsKey(parts[0]) || !parts[1].matches("[A-Za-z0-9._-]{1,32}")) {
                throw new IllegalArgumentException("Invalid MT5 symbol mapping.");
            }
            result.put(parts[0], parts[1]);
        }
        if (result.isEmpty()) {
            throw new IllegalArgumentException("MT5 symbol map empty.");
        }
        return Map.copyOf(result);
    }

    private static URI validateBase(URI uri) {
        if (!"http".equalsIgnoreCase(uri.getScheme()) || !"127.0.0.1".equals(uri.getHost())
                || uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null
                || uri.getPort() < 1 || uri.getPort() > 65535) {
            throw new IllegalArgumentException("Bridge URL must be local HTTP on 127.0.0.1.");
        }
        String path = uri.getPath();
        if (path != null && !path.isEmpty() && !"/".equals(path)) {
            throw new IllegalArgumentException("Bridge URL path must be empty.");
        }
        return URI.create(uri.getScheme() + "://127.0.0.1:" + uri.getPort() + "/");
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private static final class BridgeHttpException extends RuntimeException {
        private final int status;
        private BridgeHttpException(int status) { this.status = status; }
    }
}
