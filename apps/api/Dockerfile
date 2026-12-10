# Build with `npm run api:image`, which passes the image pinned in infra/images/temurin-jre.Dockerfile.
ARG JRE_IMAGE
FROM ${JRE_IMAGE} AS extract
WORKDIR /work
COPY target/api.jar api.jar
RUN java -Djarmode=tools -jar api.jar extract --layers --destination extracted

FROM ${JRE_IMAGE}
WORKDIR /app
RUN useradd --system --uid 10001 --no-create-home api
COPY --from=extract /work/extracted/dependencies/ ./
COPY --from=extract /work/extracted/spring-boot-loader/ ./
COPY --from=extract /work/extracted/snapshot-dependencies/ ./
COPY --from=extract /work/extracted/application/ ./
USER 10001
# The API never migrates; io.github.counthouse.migrate.Migrate does, as its own container.
ENTRYPOINT ["java", "-jar", "api.jar", "--spring.flyway.enabled=false"]
