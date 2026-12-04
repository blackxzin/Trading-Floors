package io.github.blackxzin.tradingfloors.integration.ai;

import com.fasterxml.jackson.databind.ObjectMapper;

import java.net.URI;
import java.time.Duration;

/** Environment opt-in. Without TRADING_LLM_API_KEY, local deterministic behavior is the only mode. */
public final class LlmAdapterFactory {
    private LlmAdapterFactory() { }

    public static FallbackLlmAdapter fromEnvironment(ObjectMapper mapper) {
        String key = System.getenv("TRADING_LLM_API_KEY");
        if (key == null || key.isBlank()) {
            return new FallbackLlmAdapter(null, new DeterministicLlmAdapter(), Duration.ofSeconds(15));
        }
        String endpoint = System.getenv("TRADING_LLM_URL");
        String model = System.getenv("TRADING_LLM_MODEL");
        if (endpoint == null || endpoint.isBlank() || model == null || model.isBlank()) {
            throw new IllegalStateException("TRADING_LLM_URL and TRADING_LLM_MODEL required when API key is set");
        }
        OpenAiCompatibleLlmAdapter remote = new OpenAiCompatibleLlmAdapter(URI.create(endpoint), key, model,
                Duration.ofSeconds(15), mapper);
        return new FallbackLlmAdapter(remote, new DeterministicLlmAdapter(), Duration.ofSeconds(15));
    }
}
