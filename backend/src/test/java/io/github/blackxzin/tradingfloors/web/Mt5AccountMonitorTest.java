package io.github.blackxzin.tradingfloors.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class Mt5AccountMonitorTest {

    @TempDir Path temp;
    private final Instant now = Instant.parse("2026-12-03T20:00:00Z");

    @Test
    void returnsOnlyFreshDemoSummaryAndOmitsAccountIdentity() throws Exception {
        writeState("2026-12-03T19:59:59Z", "DEMO", 5000, 4973.82, 2, true);
        var view = monitor().read();
        assertEquals("CURRENT", view.status());
        assertEquals(0, view.balance().compareTo(new BigDecimal("5000.00")));
        assertEquals(0, view.equity().compareTo(new BigDecimal("4973.82")));
        assertEquals(2, view.openPositions());
        assertNull(view.message());
    }

    @Test
    void hidesValuesWhenStateIsStale() throws Exception {
        writeState("2026-12-03T19:59:00Z", "DEMO", 1473.82, 1473.82, 0, true);
        var view = monitor().read();
        assertEquals("STALE", view.status());
        assertNull(view.balance());
        assertNull(view.equity());
    }

    @Test
    void hidesValuesUnlessAccountIsDemo() throws Exception {
        writeState("2026-12-03T19:59:59Z", "REAL", 5000, 5000, 0, true);
        var view = monitor().read();
        assertEquals("BLOCKED", view.status());
        assertNull(view.balance());
        assertNull(view.equity());
    }

    private Mt5AccountMonitor monitor() {
        return new Mt5AccountMonitor(temp.toString(), 3, new ObjectMapper(), Clock.fixed(now, ZoneOffset.UTC));
    }

    private void writeState(String at, String mode, double balance, double equity, int positions, boolean ready) throws Exception {
        String rows = java.util.stream.IntStream.range(0, positions).mapToObj(i -> "{}").collect(java.util.stream.Collectors.joining(","));
        Files.writeString(temp.resolve("state.json"), "{\"generated_at_utc\":\"" + at
                + "\",\"status\":\"" + (ready ? "READY" : "WAITING_FOR_DEMO")
                + "\",\"connected\":true,\"account\":{\"trade_mode\":\"" + mode
                + "\",\"login\":123456,\"server\":\"private\",\"currency\":\"USD\",\"balance\":" + balance
                + ",\"equity\":" + equity + "},\"positions\":[" + rows + "]}");
    }
}
