package io.github.blackxzin.tradingfloors;

import io.github.blackxzin.tradingfloors.engine.Engine;
import io.github.blackxzin.tradingfloors.engine.Fixtures;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Polls configured publisher RSS feeds. Headlines and links remain untrusted, attributable display data. */
@Component
@ConditionalOnProperty(name = "trading.mode", havingValue = "live")
final class LiveNewsFeedRunner {
    private static final int MAX_BYTES = 256 * 1024;
    private static final int MAX_ITEMS = 100;
    private static final Set<String> MARKETS = Set.of("CRYPTO", "GOLD", "SILVER", "FOREX", "STOCKS", "INDICES");
    private final Engine engine;
    private final List<Feed> feeds;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(java.time.Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NEVER).build();

    record Feed(String source, URI uri, List<String> markets) { }

    LiveNewsFeedRunner(Engine engine, @Value("${trading.live.news.feeds:CoinDesk|https://www.coindesk.com/arc/outboundfeeds/rss/|CRYPTO}") String configured) {
        this.engine = engine;
        this.feeds = parseFeeds(configured);
    }

    static List<Feed> parseFeeds(String configured) {
        if (configured == null || configured.isBlank()) {
            return List.of();
        }
        List<Feed> result = new ArrayList<>();
        for (String entry : configured.split(";")) {
            String[] fields = entry.trim().split("\\|", -1);
            if (fields.length != 3 || fields[0].isBlank() || fields[0].trim().length() > 160) {
                throw new IllegalStateException("Live news feed must be source|https-url|markets");
            }
            URI uri = URI.create(fields[1].trim());
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null
                    || uri.getFragment() != null || Set.of("localhost", "127.0.0.1", "::1").contains(uri.getHost())) {
                throw new IllegalStateException("Live news feed must use an external HTTPS URL");
            }
            List<String> markets = fields[2].isBlank() ? List.of()
                    : java.util.Arrays.stream(fields[2].split(",")).map(String::trim).toList();
            if (!MARKETS.containsAll(markets)) {
                throw new IllegalStateException("Live news feed has unsupported market tag");
            }
            result.add(new Feed(fields[0].trim(), uri, List.copyOf(markets)));
        }
        return List.copyOf(result);
    }

    @Scheduled(fixedDelayString = "${trading.live.news.poll-ms:60000}", initialDelayString = "${trading.live.news.initial-delay-ms:1000}")
    void poll() {
        Instant checkedAt = Instant.now();
        List<Fixtures.News> all = new ArrayList<>();
        List<Map<String, Object>> sources = new ArrayList<>();
        for (Feed feed : feeds) {
            try {
                all.addAll(fetch(feed, checkedAt));
                sources.add(Map.of("source", feed.source(), "status", "OK", "checkedAt", checkedAt));
            } catch (Exception ignored) {
                // Error detail can contain response text or URLs; publish only a fixed status code.
                sources.add(Map.of("source", feed.source(), "status", "UNAVAILABLE", "checkedAt", checkedAt));
            }
        }
        engine.acceptLiveNews(all);
        engine.newsFeedStatus(Map.of("status", feeds.isEmpty() ? "NOT_CONFIGURED"
                : sources.stream().anyMatch(s -> "OK".equals(s.get("status"))) ? "DELAYED" : "UNAVAILABLE",
                "checkedAt", checkedAt, "pollIntervalSeconds", 60, "sources", sources));
    }

    private List<Fixtures.News> fetch(Feed feed, Instant fetchedAt) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(feed.uri()).timeout(java.time.Duration.ofSeconds(5))
                .header("Accept", "application/rss+xml, application/atom+xml, application/xml, text/xml")
                .header("User-Agent", "TradingFloors/1.0 RSS reader").GET().build();
        HttpResponse<InputStream> response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
        try (InputStream body = response.body()) {
            if (response.statusCode() != 200) {
                throw new IllegalStateException("Feed HTTP status");
            }
            byte[] bytes = body.readNBytes(MAX_BYTES + 1);
            if (bytes.length > MAX_BYTES) {
                throw new IllegalStateException("Feed too large");
            }
            return parseFeed(feed, bytes, fetchedAt);
        }
    }

    static List<Fixtures.News> parseFeed(Feed feed, byte[] xml, Instant fetchedAt) throws Exception {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
        factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        factory.setXIncludeAware(false);
        factory.setExpandEntityReferences(false);
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        var document = factory.newDocumentBuilder().parse(new ByteArrayInputStream(xml));
        NodeList entries = document.getElementsByTagName("item");
        if (entries.getLength() == 0) {
            entries = document.getElementsByTagNameNS("*", "entry");
        }
        List<Fixtures.News> result = new ArrayList<>();
        for (int i = 0; i < Math.min(entries.getLength(), MAX_ITEMS); i++) {
            Element entry = (Element) entries.item(i);
            String headline = child(entry, "title");
            String link = link(entry);
            String identity = firstNonblank(child(entry, "guid"), child(entry, "id"), link);
            Instant published = published(entry);
            if (headline == null || headline.isBlank() || headline.length() > 1000 || link == null
                    || link.length() > 2048 || identity == null || identity.length() > 2048 || published == null) {
                continue;
            }
            URI article = URI.create(link);
            if (!("https".equalsIgnoreCase(article.getScheme()) || "http".equalsIgnoreCase(article.getScheme()))
                    || article.getHost() == null || article.getUserInfo() != null) {
                continue;
            }
            String id = "news_" + hash(feed.source() + "\n" + identity);
            result.add(new Fixtures.News(id, headline.trim(), null, feed.source(), article.toASCIIString(), published,
                    null, fetchedAt, "DELAYED", feed.markets()));
        }
        return List.copyOf(result);
    }

    private static String child(Element element, String localName) {
        NodeList children = element.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node node = children.item(i);
            if (node instanceof Element e && (localName.equalsIgnoreCase(e.getLocalName())
                    || localName.equalsIgnoreCase(e.getTagName()))) {
                return e.getTextContent().trim();
            }
        }
        return null;
    }

    private static String link(Element entry) {
        NodeList children = entry.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node node = children.item(i);
            if (node instanceof Element e && "link".equalsIgnoreCase(e.getLocalName() == null ? e.getTagName() : e.getLocalName())) {
                String href = e.getAttribute("href");
                if (!href.isBlank() && (e.getAttribute("rel").isBlank() || "alternate".equals(e.getAttribute("rel")))) {
                    return href.trim();
                }
                if (!e.getTextContent().isBlank()) {
                    return e.getTextContent().trim();
                }
            }
        }
        return null;
    }

    private static Instant published(Element entry) {
        String value = firstNonblank(child(entry, "pubDate"), child(entry, "published"), child(entry, "updated"));
        if (value == null) {
            return null;
        }
        try { return Instant.parse(value); } catch (RuntimeException ignored) { }
        try { return OffsetDateTime.parse(value).toInstant(); } catch (RuntimeException ignored) { }
        try { return ZonedDateTime.parse(value, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant(); }
        catch (RuntimeException ignored) { return null; }
    }

    private static String firstNonblank(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank()) return value.trim();
        }
        return null;
    }

    private static String hash(String value) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        return HexFormat.of().formatHex(digest).substring(0, 20);
    }
}
