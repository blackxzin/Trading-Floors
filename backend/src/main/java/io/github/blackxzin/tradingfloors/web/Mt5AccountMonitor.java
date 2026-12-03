package io.github.blackxzin.tradingfloors.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/** Read-only MT5 account view. Never sends or queues broker commands. */
@Component
public final class Mt5AccountMonitor {

    public record View(String status, String source, Instant updatedAt, Long ageSeconds, String currency,
            BigDecimal balance, BigDecimal equity, Integer openPositions, String message) {}

    private static final long MAX_STATE_BYTES = 1024 * 1024;
    private final Path stateFile;
    private final long maxAgeSeconds;
    private final ObjectMapper mapper;
    private final Clock clock;

    public Mt5AccountMonitor(
            @Value("${trading.mt5.monitor-files-dir:${user.home}/.wine-tf/drive_c/Program Files/MetaTrader 5 EXNESS/MQL5/Files}") String filesDir,
            @Value("${trading.mt5.monitor-max-age-seconds:3}") long maxAgeSeconds,
            ObjectMapper mapper, Clock clock) {
        this.stateFile = Path.of(filesDir).resolve("state.json");
        this.maxAgeSeconds = Math.max(1, maxAgeSeconds);
        this.mapper = mapper;
        this.clock = clock;
    }

    public View read() {
        try {
            if (Files.isSymbolicLink(stateFile)
                    || !Files.isRegularFile(stateFile, LinkOption.NOFOLLOW_LINKS)
                    || Files.size(stateFile) > MAX_STATE_BYTES) {
                return unavailable("Arquivo de leitura do MT5 indisponível.");
            }
            JsonNode state = mapper.readTree(Files.readAllBytes(stateFile));
            Instant updatedAt = Instant.parse(state.path("generated_at_utc").asText());
            long age = Duration.between(updatedAt, clock.instant()).getSeconds();
            if (age < -5 || age > maxAgeSeconds) {
                return new View("STALE", "MT5 · somente leitura", updatedAt, Math.max(0, age), null, null, null, null,
                        "Leitura do MT5 atrasada. Deixe TFBridge ativo no MT5.");
            }
            JsonNode account = state.path("account");
            if (!state.path("connected").asBoolean(false) || !"READY".equals(state.path("status").asText())) {
                return new View("WAITING", "MT5 · somente leitura", updatedAt, Math.max(0, age), null, null, null, null,
                        "MT5 ainda não publicou uma leitura pronta.");
            }
            if (!"DEMO".equals(account.path("trade_mode").asText())) {
                return new View("BLOCKED", "MT5 · somente leitura", updatedAt, Math.max(0, age), null, null, null, null,
                        "Conta não confirmada como DEMO; valores ocultos.");
            }
            JsonNode positions = state.path("positions");
            if (!positions.isArray() || !account.path("balance").isNumber() || !account.path("equity").isNumber()) {
                return unavailable("Leitura do MT5 incompleta.");
            }
            return new View("CURRENT", "MT5 · somente leitura", updatedAt, Math.max(0, age),
                    account.path("currency").asText("USD"), account.path("balance").decimalValue(),
                    account.path("equity").decimalValue(), positions.size(), null);
        } catch (IOException | RuntimeException e) {
            return unavailable("Leitura do MT5 indisponível.");
        }
    }

    private static View unavailable(String message) {
        return new View("UNAVAILABLE", "MT5 · somente leitura", null, null, null, null, null, null, message);
    }
}
