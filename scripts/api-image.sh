#!/usr/bin/env bash
# Builds the API image from target/api.jar, then checks it against a fresh PostgreSQL: the migrations run once as the
# migrator, and the API starts as counthouse_app without running them. `npm run api:image` packages the jar first.
set -euo pipefail
cd "$(dirname "$0")/.."

image=counthouse-api:local
run=counthouse-image-check-$$

pinned() { sed -n 's/^FROM //p' "infra/images/$1.Dockerfile"; }
fail() {
  echo "api image: $1" >&2
  if docker inspect "$run-api" > /dev/null 2>&1; then docker logs "$run-api" 2>&1 | tail -30 >&2; fi
  exit 1
}
cleanup() {
  docker rm -fv "$run-api" "$run-db" > /dev/null 2>&1 || true
  docker network rm "$run" > /dev/null 2>&1 || true
}
trap cleanup EXIT

docker build --quiet --build-arg JRE_IMAGE="$(pinned temurin-jre)" --tag "$image" apps/api
[ "$(docker run --rm --entrypoint id "$image" -u)" = 10001 ] || fail "does not run as uid 10001"

docker network create "$run" > /dev/null
docker run --detach --name "$run-db" --network "$run" \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=counthouse "$(pinned postgres)" > /dev/null
# Over TCP: the entrypoint's init server listens only on the socket.
timeout 60 sh -c "until docker exec $run-db pg_isready -h 127.0.0.1 -U postgres -q; do sleep 1; done"
docker exec -i "$run-db" psql -q -v ON_ERROR_STOP=1 -U postgres -d counthouse \
  < apps/api/src/test/resources/db/roles.sql

url=jdbc:postgresql://$run-db:5432/counthouse
migrate() {
  local password=$1
  shift
  docker run --rm --network "$run" -e SPRING_DATASOURCE_URL="$url" \
    -e SPRING_DATASOURCE_USERNAME=counthouse_migrator -e SPRING_DATASOURCE_PASSWORD="$password" "$@" \
    --entrypoint java "$image" -cp api.jar io.github.counthouse.migrate.Migrate
}
if migrate wrong > /dev/null 2>&1; then fail "migrate exits 0 with a wrong password"; fi
if migrate migrator -e SPRING_FLYWAY_ENABLED=false > /dev/null 2>&1; then fail "migrate exits 0 with Flyway off"; fi
migrate migrator || fail "migrate failed"

applied=$(docker exec "$run-db" psql -U postgres -d counthouse -Atc \
  "select count(*) from flyway_schema_history where success")
expected=$(find apps/api/src/main/resources/db/migration -name '*.sql' | wc -l)
[ "$applied" -eq "$expected" ] || fail "$applied of $expected migrations applied"

docker run --detach --name "$run-api" --network "$run" --publish 127.0.0.1::8080 \
  -e SPRING_DATASOURCE_URL="$url" -e SPRING_DATASOURCE_USERNAME=counthouse_app -e SPRING_DATASOURCE_PASSWORD=app \
  -e COUNTHOUSE_AUTH_ISSUER=https://auth.example.test/realms/counthouse \
  -e COUNTHOUSE_AUTH_JWK_SET_URI=https://auth.example.test/certs \
  -e COUNTHOUSE_AUTH_CLIENT_ID=backoffice -e COUNTHOUSE_AUTH_RESOURCE=https://api.example.test "$image" > /dev/null
address=$(docker port "$run-api" 8080) || fail "the API did not start"
curl --silent --fail --retry 60 --retry-delay 1 --retry-all-errors --max-time 5 --retry-max-time 60 \
  "http://$address/actuator/health" > /dev/null || fail "the API is not healthy"
echo "api image: $image built and checked"
