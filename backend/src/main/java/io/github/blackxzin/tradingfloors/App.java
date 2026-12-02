package io.github.blackxzin.tradingfloors;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.JsonSerializer;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializerProvider;
import io.github.blackxzin.tradingfloors.broker.BrokerAdapter;
import io.github.blackxzin.tradingfloors.broker.SimulatorBroker;
import io.github.blackxzin.tradingfloors.engine.Engine;
import io.github.blackxzin.tradingfloors.engine.Fixtures;
import io.github.blackxzin.tradingfloors.engine.Model;
import io.github.blackxzin.tradingfloors.engine.Store;
import io.github.blackxzin.tradingfloors.engine.VaultService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.scheduling.annotation.EnableScheduling;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.Clock;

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

    @Bean
    BrokerAdapter broker(@Value("${trading.sim.spread-bps}") BigDecimal spread,
            @Value("${trading.sim.slippage-bps}") BigDecimal slippage,
            @Value("${trading.sim.fee-bps}") BigDecimal fee) {
        return new SimulatorBroker(spread, slippage, fee);
    }

    /** Limits and thresholds from {@code trading.rules.*}; there is no HTTP route that changes them. */
    @Bean
    @ConfigurationProperties("trading.rules")
    Model.Rules rules() {
        return new Model.Rules();
    }

    @Bean
    Engine engine(Model.Rules rules, Store store, ObjectMapper mapper, BrokerAdapter broker, Clock clock,
            @Value("${trading.fixtures-dir}") String fixtures, @Value("${trading.vault-dir}") String vault) {
        return new Engine(store, Fixtures.load(Path.of(fixtures), mapper), new VaultService(Path.of(vault)), broker, clock,
                rules);
    }
}
