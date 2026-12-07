# Multi-stage PostgreSQL 17 image with pg_jsonschema (v0.3.4) and pgTAP
FROM rust:1.86-bookworm AS builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    clang \
    curl \
    git \
    gnupg \
    libclang-dev \
    lsb-release \
    pkg-config \
    && install -d /usr/share/postgresql-common/pgdg \
    && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
      | gpg --dearmor -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.gpg \
    && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.gpg] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
      > /etc/apt/sources.list.d/pgdg.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends \
      postgresql-17 \
      postgresql-server-dev-17 \
    && rm -rf /var/lib/apt/lists/*

RUN cargo install --locked cargo-pgrx --version 0.16.1 \
    && cargo pgrx init --pg17 /usr/lib/postgresql/17/bin/pg_config

WORKDIR /tmp/pg_jsonschema
RUN git clone --depth 1 --branch v0.3.4 https://github.com/supabase/pg_jsonschema.git . \
    && cargo pgrx package \
      --pg-config /usr/lib/postgresql/17/bin/pg_config \
      --features pg17 \
      --no-default-features \
    && mkdir -p /out/lib /out/extension \
    && cp target/release/pg_jsonschema-pg17/usr/lib/postgresql/17/lib/pg_jsonschema.so /out/lib/ \
    && cp target/release/pg_jsonschema-pg17/usr/share/postgresql/17/extension/pg_jsonschema* /out/extension/

FROM postgres:17-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
    postgresql-17-pgtap \
    libtap-parser-sourcehandler-pgtap-perl \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /out/lib/pg_jsonschema.so /usr/lib/postgresql/17/lib/
COPY --from=builder /out/extension/pg_jsonschema* /usr/share/postgresql/17/extension/
