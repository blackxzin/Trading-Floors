package io.github.blackxzin.tradingfloors.engine;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** Shared in-memory database, vault and JSON helpers. */
abstract class EngineTestSupport {

    static final Path FIXTURES = Path.of("../fixtures/v1");

    @TempDir
    Path vaultDir;

    final ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule())
            .disable(com.fasterxml.jackson.databind.SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .registerModule(new com.fasterxml.jackson.databind.module.SimpleModule()
                    .addSerializer(BigDecimal.class, new io.github.blackxzin.tradingfloors.App.DecimalAsString()));
    DriverManagerDataSource dataSource;

    @BeforeEach
    void database() {
        dataSource = new DriverManagerDataSource("jdbc:h2:mem:" + UUID.randomUUID()
                + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1", "sa", "");
        new ResourceDatabasePopulator(new ClassPathResource("schema.sql")).execute(dataSource);
    }

    Store store() {
        return new Store(new JdbcTemplate(dataSource),
                new TransactionTemplate(new DataSourceTransactionManager(dataSource)), mapper);
    }

    JsonNode json(String s) {
        try {
            return mapper.readTree(s);
        } catch (IOException e) {
            throw new AssertionError(e);
        }
    }

    List<JsonNode> events(Engine e) {
        return store().eventsAfter(e.sessionId(), 0).stream().map(x -> json(x.envelope())).toList();
    }

    List<JsonNode> events(Engine e, String type) {
        return events(e).stream().filter(x -> x.get("type").asText().equals(type)).toList();
    }
}
