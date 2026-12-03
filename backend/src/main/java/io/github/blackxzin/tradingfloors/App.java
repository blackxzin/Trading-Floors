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

    /** Replay limits use {@code trading.rules.*}; LIVE applies its fixed per-agent allocation from {@code trading.live.*}. */
    @Bean
    @ConfigurationProperties("trading.rules")
    Model.Rules rules() {
        return new Model.Rules();
    }

    @Bean
    Engine engine(Model.Rules rules, Store store, ObjectMapper mapper, BrokerAdapter broker, Clock clock,
            Environment env, @Value("${trading.fixtures-dir}") String fixtures,
            @Value("${trading.vault-dir}") String vault) {
        String mode = env.getProperty("trading.mode", "replay");
        if (!mode.equals("replay") && !mode.equals("live")) {
            throw new IllegalStateException("trading.mode must be replay or live");
        }
        return new Engine(store, Fixtures.load(Path.of(fixtures), mapper), new VaultService(Path.of(vault)), broker, clock,
                rules, mode.equals("live") ? liveSettings(env) : null);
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
