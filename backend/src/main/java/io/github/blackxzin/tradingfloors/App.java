package io.github.blackxzin.tradingfloors;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.JsonSerializer;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializerProvider;
import io.github.blackxzin.tradingfloors.broker.BrokerAdapter;
import io.github.blackxzin.tradingfloors.broker.SimulatorBroker;
import io.github.blackxzin.tradingfloors.engine.Engine;
import io.github.blackxzin.tradingfloors.engine.Fixtures;
import io.github.blackxzin.tradingfloors.engine.LiveSettings;
import io.github.blackxzin.tradingfloors.engine.Model;
import io.github.blackxzin.tradingfloors.engine.Store;
import io.github.blackxzin.tradingfloors.engine.VaultService;
import io.github.blackxzin.tradingfloors.integration.ai.LlmAdapter;
import io.github.blackxzin.tradingfloors.integration.ai.LlmAdapterFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;
import org.springframework.scheduling.annotation.EnableScheduling;

import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@SpringBootApplication
@EnableScheduling
public class App {

    public static void main(String[] args) {
        SpringApplication.run(App.class, args);
    }

    /** Money, price and volume travel as decimal strings. */
    @Bean
    Jackson2ObjectMapperBuilderCustomizer decimals() {
        return builder -> builder.serializerByType(BigDecimal.class, new DecimalAsString());
    }

    public static final class DecimalAsString extends JsonSerializer<BigDecimal> {
        @Override
        public void serialize(BigDecimal value, JsonGenerator gen, SerializerProvider provider) throws IOException {
            gen.writeString(value.toPlainString());
        }
    }

    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }

    /** LIVE mode takes its broker from the MT5 adapter instead; without one the application does not start. */
    @Bean
    @ConditionalOnProperty(name = "trading.mode", havingValue = "replay", matchIfMissing = true)
    BrokerAdapter broker(@Value("${trading.sim.spread-bps}") BigDecimal spread,
            @Value("${trading.sim.slippage-bps}") BigDecimal slippage,
            @Value("${trading.sim.fee-bps}") BigDecimal fee) {
        return new SimulatorBroker(spread, slippage, fee);
    }

    /** Shared rule defaults stay LIVE-safe; REPLAY tournament risk is loaded from {@code trading.replay.*}. */
    @Bean
    @ConfigurationProperties("trading.rules")
    Model.Rules rules() {
        return new Model.Rules();
    }

    /** Environment opt-in: without TRADING_LLM_API_KEY the deterministic local mode is the only mode. */
    @Bean(destroyMethod = "close")
    LlmAdapter llmAdapter(ObjectMapper mapper) {
        return LlmAdapterFactory.fromEnvironment(mapper);
    }

    @Bean
    Engine engine(Model.Rules rules, Store store, ObjectMapper mapper, BrokerAdapter broker, Clock clock,
            Environment env, @Value("${trading.fixtures-dir}") String fixtures,
            @Value("${trading.vault-dir}") String vault, LlmAdapter llm,
            @Value("${trading.research.obsidian-vault-dir:${user.home}/cerebelo/codex-cli}") String obsidianVault) {
        String mode = env.getProperty("trading.mode", "replay");
        if (!mode.equals("replay") && !mode.equals("live")) {
            throw new IllegalStateException("trading.mode must be replay or live");
        }
        LiveSettings liveSettings = null;
        if (mode.equals("replay")) {
            configureReplayRisk(rules, env);
        } else {
            liveSettings = liveSettings(env);
        }
        return new Engine(store, Fixtures.load(Path.of(fixtures), mapper), new VaultService(Path.of(vault)), broker, clock,
                rules, liveSettings, llm, Path.of(obsidianVault));
    }

    static void configureReplayRisk(Model.Rules rules, Environment env) {
        BigDecimal agentBudget = env.getRequiredProperty("trading.replay.agent-budget", BigDecimal.class);
        BigDecimal maxAgentLoss = env.getRequiredProperty("trading.replay.max-agent-loss", BigDecimal.class);
        BigDecimal globalLimit = env.getRequiredProperty("trading.replay.global-limit", BigDecimal.class);
        BigDecimal promotionBonus = env.getRequiredProperty("trading.replay.promotion-bonus", BigDecimal.class);
        if (agentBudget.signum() <= 0 || maxAgentLoss.signum() <= 0 || maxAgentLoss.compareTo(agentBudget) > 0
                || globalLimit.signum() <= 0 || promotionBonus.signum() < 0) {
            throw new IllegalStateException("Invalid REPLAY tournament risk limits");
        }
        rules.initialLimit = agentBudget;
        rules.maxLossPct = maxAgentLoss.divide(agentBudget, 8, RoundingMode.HALF_UP);
        rules.globalLimit = globalLimit;
        rules.ladder = List.of(agentBudget);
        rules.promotionBonus = promotionBonus;
    }

    private static LiveSettings liveSettings(Environment env) {
        Map<String, String> displaySymbols = new LinkedHashMap<>();
        for (String pair : env.getProperty("trading.mt5.symbol-map", "").split(",")) {
            String[] parts = pair.trim().split("=", 2);
            if (parts.length == 2 && !parts[0].isBlank() && !parts[1].isBlank()) {
                displaySymbols.put(parts[0].trim(), parts[1].trim());
            }
        }
        return new LiveSettings(
                List.of(env.getRequiredProperty("trading.live.floors", String[].class)),
                List.of(env.getRequiredProperty("trading.live.symbols", String[].class)),
                env.getRequiredProperty("trading.live.max-spread-bps", BigDecimal.class),
                env.getRequiredProperty("trading.live.max-daily-loss", BigDecimal.class),
                Duration.ofSeconds(env.getRequiredProperty("trading.live.bar-seconds", Long.class)),
                Duration.ofSeconds(env.getRequiredProperty("trading.live.unknown-grace-seconds", Long.class)),
                Duration.ofSeconds(env.getRequiredProperty("trading.live.max-quote-age-seconds", Long.class)),
                displaySymbols,
                env.getRequiredProperty("trading.live.agent-budget", BigDecimal.class),
                env.getRequiredProperty("trading.live.max-agent-loss", BigDecimal.class));
    }
}
