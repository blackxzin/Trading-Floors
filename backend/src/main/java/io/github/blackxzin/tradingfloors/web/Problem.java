package io.github.blackxzin.tradingfloors.web;

import jakarta.servlet.http.HttpServletResponse;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** application/problem+json with our own fixed texts only. */
final class Problem {

    private Problem() {
    }

    static String json(int status, String code, String detail) {
        return "{\"title\":\"" + code + "\",\"status\":" + status + ",\"code\":\"" + code + "\",\"detail\":\""
                + detail.replace("\\", "\\\\").replace("\"", "\\\"") + "\"}";
    }

    static void write(HttpServletResponse response, int status, String code, String detail) throws IOException {
        response.setStatus(status);
        response.setContentType("application/problem+json");
        response.getOutputStream().write(json(status, code, detail).getBytes(StandardCharsets.UTF_8));
    }
}
