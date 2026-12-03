package io.github.blackxzin.tradingfloors;

import io.github.blackxzin.tradingfloors.engine.Engine;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** The one thread that talks to the broker in LIVE mode: cycles never overlap, so nothing is sent twice. */
@Component
@ConditionalOnProperty(name = "trading.mode", havingValue = "live")
class LiveRunner implements SmartLifecycle {

    private static final Logger LOG = LoggerFactory.getLogger(LiveRunner.class);

    private final Engine engine;
    private final long seconds;
    private ScheduledExecutorService executor;

    LiveRunner(Engine engine, @Value("${trading.live.cycle-seconds}") long seconds) {
        this.engine = engine;
        this.seconds = seconds;
    }

    @Override
    public void start() {
        executor = Executors.newSingleThreadScheduledExecutor(r -> new Thread(r, "live-cycle"));
        executor.scheduleWithFixedDelay(() -> {
            try {
                engine.liveCycle();
            } catch (Throwable e) {
                // anything escaping would cancel the schedule for good
                // the type only: broker errors must not put request data in the log
                LOG.error("Live cycle failed: {}", e.getClass().getName());
            }
        }, 0, seconds, TimeUnit.SECONDS);
    }

    @Override
    public void stop() {
        executor.shutdown();
        try {
            executor.awaitTermination(20, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        executor = null;
    }

    @Override
    public boolean isRunning() {
        return executor != null;
    }
}
