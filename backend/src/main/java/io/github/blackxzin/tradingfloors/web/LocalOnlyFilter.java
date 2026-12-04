package io.github.blackxzin.tradingfloors.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;

/**
 * Local API protection, applied to REST and to the WebSocket handshake: known Host only (DNS rebinding),
 * known Origin only (rejected server side, not just by CORS headers), bounded bodies.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class LocalOnlyFilter extends OncePerRequestFilter {

    static final int MAX_BODY = 16 * 1024;
    private static final Set<String> HOSTS = Set.of("127.0.0.1", "localhost");

    private final Set<String> origins;

    public LocalOnlyFilter(@Value("${trading.allowed-origins}") Set<String> origins) {
        this.origins = origins;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String host = request.getHeader("Host");
        String name = host == null ? "" : host.replaceFirst(":\\d{1,5}$", "");
        if (!HOSTS.contains(name)) {
            Problem.write(response, 403, "HOST_NOT_ALLOWED", "Host não permitido.");
            return;
        }
        String origin = request.getHeader("Origin");
        if (origin != null) {
            if (!origins.contains(origin)) {
                Problem.write(response, 403, "ORIGIN_NOT_ALLOWED", "Origem não permitida.");
                return;
            }
            response.setHeader("Access-Control-Allow-Origin", origin);
            response.setHeader("Vary", "Origin");
            if ("OPTIONS".equals(request.getMethod())) {
                response.setHeader("Access-Control-Allow-Methods", "GET, POST");
                response.setHeader("Access-Control-Allow-Headers", "Content-Type, Idempotency-Key");
                response.setStatus(204);
                return;
            }
        }
        if ("POST".equals(request.getMethod())) {
            String type = request.getContentType();
            boolean bodylessResearch = request.getRequestURI().matches("/api/v1/agents/[^/]+/research");
            if (type == null && bodylessResearch) {
                // Research carries identity only in the path and is explicitly bodyless.
            } else if (type == null || !type.split(";")[0].trim().equalsIgnoreCase("application/json")) {
                Problem.write(response, 415, "CONTENT_TYPE", "Use Content-Type application/json.");
                return;
            }
            if (request.getContentLengthLong() > MAX_BODY) {
                Problem.write(response, 413, "BODY_TOO_LARGE", "Corpo acima de 16 KiB.");
                return;
            }
        }
        response.setHeader("X-Content-Type-Options", "nosniff");
        chain.doFilter(request, response);
    }
}
