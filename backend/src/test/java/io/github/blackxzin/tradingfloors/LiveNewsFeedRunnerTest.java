package io.github.blackxzin.tradingfloors;

import org.junit.jupiter.api.Test;

import java.net.URI;
import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class LiveNewsFeedRunnerTest {
    private static final Instant FETCHED = Instant.parse("2026-12-03T12:00:00Z");
    private static final LiveNewsFeedRunner.Feed FEED = new LiveNewsFeedRunner.Feed("CoinDesk",
            URI.create("https://www.coindesk.com/arc/outboundfeeds/rss/"), List.of("CRYPTO"));

    @Test
    void parsesAttributableRssAsDelayedAndKeepsPublisherTime() throws Exception {
        byte[] xml = ("<?xml version=\"1.0\"?><rss><channel><item><guid>story-1</guid>"
                + "<title>Bitcoin moves</title><link>https://www.coindesk.com/story-1</link>"
                + "<pubDate>Thu, 03 Dec 2026 11:55:00 GMT</pubDate></item></channel></rss>")
                .getBytes(java.nio.charset.StandardCharsets.UTF_8);
        var items = LiveNewsFeedRunner.parseFeed(FEED, xml, FETCHED);
        assertEquals(1, items.size());
        assertEquals("CoinDesk", items.getFirst().source());
        assertEquals("https://www.coindesk.com/story-1", items.getFirst().url());
        assertEquals(Instant.parse("2026-12-03T11:55:00Z"), items.getFirst().publishedAt());
        assertEquals(FETCHED, items.getFirst().fetchedAt());
        assertEquals("DELAYED", items.getFirst().feed());
        assertEquals(List.of("CRYPTO"), items.getFirst().markets());
    }

    @Test
    void configuredFeedsMustBeHttpsAndUseKnownMarketTags() {
        assertThrows(IllegalStateException.class,
                () -> LiveNewsFeedRunner.parseFeeds("feed|http://example.com/rss|CRYPTO"));
        assertThrows(IllegalStateException.class,
                () -> LiveNewsFeedRunner.parseFeeds("feed|https://example.com/rss|SECRET"));
    }

    @Test
    void rejectsXmlExternalEntityDeclarations() {
        byte[] xml = ("<!DOCTYPE rss [<!ENTITY xxe SYSTEM \"file:///etc/passwd\">]>"
                + "<rss><channel><item><title>&xxe;</title></item></channel></rss>")
                .getBytes(java.nio.charset.StandardCharsets.UTF_8);
        assertThrows(Exception.class, () -> LiveNewsFeedRunner.parseFeed(FEED, xml, FETCHED));
    }
}
