# ADR 001: Architecture Baseline for `realm`

- **Status**: Accepted
- **Date**: 2026-12-05

## Context

Studio Lynmio needs an ontology-driven asset, context, and task management platform (`realm`) capable of modeling rich media/production relationships, enforcing row-level security, maintaining provenance audit trails, and scaling cleanly without coupling application development to cluster operations.

## Decision

We establish the following architectural baseline for `realm`:

1. **Repository Separation (App vs. GitOps)**
   - `realm` contains only application source code, LinkML ontology definitions, database migrations/tests, and local sandbox tooling.
   - Kubernetes deployment manifests, Argo CD applications, and Infisical `ExternalSecret` resources remain strictly isolated in `studio-lynmio/k8s-gitops`.

2. **Monorepo & Toolchain Discipline**
   - Managed with `pnpm` workspaces (`apps/*`, `packages/*`) and `Turborepo`.
   - Enforced code quality via `Biome` (lint + format) and `TypeScript` strict mode (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), gated by `pnpm verify`.
   - Local database development uses a `postgres:17-alpine` Docker Compose sandbox bound to `127.0.0.1:5432` with isolated `realm_dev` and `realm_test` databases.

3. **Ontology SSOT (LinkML + OMC + PROV-O)**
   - `LinkML` serves as the single source of truth in `ontology/`, profiling MovieLabs OMC with `lynmio:` extensions and W3C PROV-O provenance primitives.
   - Compilation deterministically outputs SQL DDL skeletons, JSON Schemas (for `custom_attrs`), and JSON-LD `@context` into `ontology/generated/`.

   > **Superseded by [ADR 002](./002-pure-w3c-ontology-ssot.md)**: Replaced LinkML with pure W3C OWL/SKOS/SHACL toolchain (VocBench 3 + ROBOT + pySHACL + SHACL Play! CLI) and Method B whole-row JSON-LD trigger validation.

4. **PostgreSQL Dual-Schema Kernel + RLS**
   - Physical storage resides in private `omc_core` schema (class-table inheritance, relationships, `prov_activities`, `saved_views`, `pg_jsonschema` constraints).
   - Public contract resides in `api` schema (versioned views and `VOLATILE` PL/pgSQL state-machine RPCs), protected by role-based `GRANT`s and Row-Level Security (`RLS`).

5. **API Engine & Thin Sidecar**
   - `PostGraphile v5` (`Grafast`) introspects only the `api` schema and maps Authentik OIDC JWT claims (`jose` JWKS verification) into PostgreSQL transaction-local roles and settings.
   - `Hono` hosts both PostGraphile and a thin `/ext/*` sidecar for Cloudflare R2 presigned uploads and `/healthz` / `/readyz` probes.

6. **Strongly-Typed Frontend**
   - `React 19` + `Vite` + `Ant Design v6`, structured with strict unidirectional dependencies (`ui -> domain -> features -> pages`).
   - `graphql-codegen` generates typed hooks into `apps/web/src/gql/`, paired with `TanStack Query` / `TanStack Table`, `oidc-client-ts`, `cmdk`, and `React Flow` (for graph exploration).

## Consequences

- **Positive**: Clear separation of concerns between ontology, storage, API contract, UI, and cluster operations; deterministic code generation reduces drift; strict local sandbox prevents accidental production DB contamination.
- **Trade-offs**: Requires disciplined Spec-First adherence (never hand-editing `ontology/generated/` or `apps/web/src/gql/`) and upfront tooling setup (`pnpm verify`, `pgTAP`, `linkml-lint`) before feature velocity peaks.
