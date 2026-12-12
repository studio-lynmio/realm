# AGENTS.md — `realm` Repository Governance

## 1. Project Positioning & Repository Isolation

- **`realm`** is Studio Lynmio's ontology-driven asset, context, and task management application repository (`https://git.lynmio.com/Lynka/realm.git`).
- **Physical Isolation from GitOps**: This repository holds **application source code, ontology definitions, database migrations, and local dev tooling only**. Kubernetes manifests, Argo CD applications, and Infisical `ExternalSecret` definitions belong exclusively in `studio-lynmio/k8s-gitops`. Never commit cluster deployment manifests into `realm`.

## 2. Directory Ownership

| Path                  | Ownership & Purpose                                                                     |
| :-------------------- | :-------------------------------------------------------------------------------------- |
| `ontology/`           | Pure W3C dual-file SSOT (VocBench `lynmio-profile.ttl` + `lynmio-shapes.shacl.ttl`)     |
| `ontology/generated/` | **Auto-generated only** — JSON-LD `@context`, JSON Schema, SKOS concept exports         |
| `db/init/`            | Local PostgreSQL sandbox initialization scripts (`realm_dev`, `realm_test`)             |
| `db/migrations/`      | Versioned PostgreSQL migrations (`omc_core`, `omc_meta`, `api`, `app`, `workflow`, RLS) |
| `db/functions/`       | PL/pgSQL state-machine & PROV-O audit RPCs                                              |
| `db/tests/`           | pgTAP database unit & authorization tests                                               |
| `apps/api/`           | PostGraphile v5 (Grafast) + Hono thin sidecar (`/ext/*`)                                |
| `apps/web/`           | React 19 + Ant Design v6 frontend (`ui -> domain -> features -> pages`)                 |
| `apps/web/src/gql/`   | **Auto-generated only** — `graphql-codegen` types and hooks                             |
| `docs/adr/`           | Architecture Decision Records                                                           |
| `.agent/rules/`       | Modular Antigravity agent rules                                                         |

## 3. Spec-First Workflow

All domain model changes must follow the deterministic top-down pipeline:

1. Maintain the ontology incrementally in VocBench 3 and export `ontology/lynmio-profile.ttl`, maintain `ontology/lynmio-shapes.shacl.ttl` in Git, and validate with `ROBOT` + `pyshacl -m`.
2. Regenerate downstream artifacts into `ontology/generated/` via `SHACL Play! CLI` + `robot query` (`pnpm generate:ontology`).
3. Author versioned database migrations (`db/migrations/`), RPCs (`db/functions/`), and `pgTAP` tests (`db/tests/`).
4. Expose contracts via the PostgreSQL `api` schema for PostGraphile v5.
5. Regenerate frontend GraphQL types/hooks into `apps/web/src/gql/` before building UI.

## 4. Hard Prohibitions

- **No Hand-Editing Generated Files**: Never manually edit anything under `ontology/generated/` or `apps/web/src/gql/`. Always regenerate from the upstream source of truth.
- **No Plaintext Secrets**: Never read, write, log, or commit real credentials, tokens, or `.env` files. Only `.env.example` with non-sensitive local sandbox defaults may be committed.
- **No Direct Production DB Access**: Local development and testing must use the local Docker PostgreSQL sandbox (`127.0.0.1:5432`, `realm_dev` / `realm_test`) via `pnpm db:up`. Never point local tools or migrations at production CloudNativePG.

## 5. Mandatory Verification Gate

Before any commit or task handoff, you **MUST** run and pass:

```bash
pnpm verify
```
All Biome checks and TypeScript strict-mode checks across all workspaces must exit with `0` errors.
