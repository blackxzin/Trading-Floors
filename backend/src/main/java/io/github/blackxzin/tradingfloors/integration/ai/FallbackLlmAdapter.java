package io.github.blackxzin.tradingfloors.integration.ai;

import java.time.Duration;
import java.util.Objects;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** Bounded primary call; invalid output, exception or timeout uses validated local output. */
public final class FallbackLlmAdapter implements LlmAdapter, AutoCloseable {
    private final LlmAdapter primary;
    private final LlmAdapter local;
    private final long timeoutMillis;
    private final ExecutorService executor = new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<>(8), r -> {
        Thread thread = new Thread(r, "llm-adapter");
        thread.setDaemon(true);
        return thread;
    }, new ThreadPoolExecutor.AbortPolicy());

    public FallbackLlmAdapter(LlmAdapter primary, LlmAdapter local, Duration timeout) {
        this.primary = primary;
        this.local = Objects.requireNonNull(local);
        this.timeoutMillis = Objects.requireNonNull(timeout).toMillis();
        if (timeoutMillis < 1 || timeoutMillis > 30_000) {
            throw new IllegalArgumentException("LLM timeout must be 1..30000 ms");
        }
    }

    @Override
    public LlmResult generate(LlmContext context) {
        if (primary == null) {
            return local(context);
        }
        Future<LlmResult> pending = null;
        try {
            pending = executor.submit(() -> primary.generate(context));
            return LlmResultValidator.validate(context, pending.get(timeoutMillis, TimeUnit.MILLISECONDS));
        } catch (TimeoutException | ExecutionException | IllegalArgumentException e) {
            if (pending != null) pending.cancel(true);
            return local(context);
        } catch (InterruptedException e) {
            if (pending != null) pending.cancel(true);
            Thread.currentThread().interrupt();
            return local(context);
        } catch (Exception e) {
            if (pending != null) pending.cancel(true);
            return local(context);
        }
    }

    private LlmResult local(LlmContext context) {
        try {
            return LlmResultValidator.validate(context, local.generate(context));
        } catch (Exception e) {
            throw new IllegalStateException("Deterministic LLM fallback failed", e);
        }
    }

    @Override
    public void close() {
        executor.shutdownNow();
    }
}
