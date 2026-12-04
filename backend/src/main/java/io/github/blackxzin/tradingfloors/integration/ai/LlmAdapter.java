package io.github.blackxzin.tradingfloors.integration.ai;

/** Implementations receive no service handles, credentials, orders or risk state. Call outside engine lock/tx. */
@FunctionalInterface
public interface LlmAdapter {
    LlmResult generate(LlmContext context) throws Exception;
}
