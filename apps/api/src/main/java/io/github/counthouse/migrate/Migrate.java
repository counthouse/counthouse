package io.github.counthouse.migrate;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.flyway.autoconfigure.FlywayAutoConfiguration;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationInitializer;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;

/**
 * Applies the migrations and exits. A main class of its own rather than a profile of the API: it starts only the data
 * source and Flyway, so it needs no Keycloak settings and no JPA.
 */
@ImportAutoConfiguration({DataSourceAutoConfiguration.class, FlywayAutoConfiguration.class})
public class Migrate {

    public static void main(String[] args) {
        var application = new SpringApplication(Migrate.class);
        application.setWebApplicationType(WebApplicationType.NONE);
        try (var context = application.run(args)) {
            // Fails when Flyway is turned off, instead of exiting 0 with nothing migrated.
            context.getBean(FlywayMigrationInitializer.class);
        }
    }
}
