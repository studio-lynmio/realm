# Studio Lynmio — `realm`

Ontology-driven asset, context, and task management platform for Studio Lynmio — built on **Pure W3C (OWL/SHACL/SKOS)** & **MovieLabs OMC v2.8**, **PostgreSQL 4-Schema Isolation (`omc_core`, `omc_meta`, `app`, `workflow`)**, **SpiffWorkflow BPMN 2.0 + OASIS WS-HumanTask 1.1**, and **Windmill CE** Layer-2 connectors.

---

## Repository Layout

| Path | Purpose |
| :--- | :------ |
| `ontology/` | Pure W3C dual-file SSOT (`lynmio-profile.ttl`, `lynmio-shapes.shacl.ttl`) & `generated/` artifacts |
| `db/` | PostgreSQL migrations (`0001`–`0031`), PL/pgSQL RPCs (`functions/`), and `pgTAP` tests (`tests/`) |
| `apps/api/` | PostGraphile v5 (Grafast) `/graphql` + Hono sidecar (`/ext/*`, `/collab`) |
| `apps/workflow-engine/` | Python 3.12 / FastAPI / SpiffWorkflow 3.2 orchestrator & Windmill CE dispatcher/reconciler |
| `apps/web/` | React 19 + Ant Design v6 + `bpmn-js` frontend (`ui -> domain -> features -> pages`) |
| `connectors/windmill/` | Git-as-SSOT Layer-2 Windmill CE Python connector scripts (`f/connectors/*`) |
| `docs/` | Architecture baseline, ADRs, naming standards, and feature specs |

---

## Key Documentation

- [**Architecture Baseline**](docs/architecture.md) — Authoritative system boundaries, 4-Schema isolation, and runtime map
- [**ADR 002: Pure W3C Ontology SSOT**](docs/adr/002-pure-w3c-ontology-ssot.md) — Dual-file W3C pipeline & whole-row `pg_jsonschema` validation
- [**Cross-Layer Naming Conventions**](docs/standards/naming-conventions.md) — Canonical OMC / SQL / GraphQL / TypeScript naming rules
- [**Production Pipeline Standards (Draft)**](docs/standards/dcc-p4-ayon-pipeline.md) — Perforce (`p4d`), AYON, Maya/MD/ZBrush/SP & dual-engine (UE5 + Unity) conventions
- [**Spec 014: Windmill Connector Runtime**](docs/specs/014-windmill-connector-runtime.md) — Layer-2 Windmill CE scope, Pull reconciler & Camunda 3-state semantics
- [**Spec 017: Phase 4+ Convergence Roadmap**](docs/specs/017-phase4-roadmap-and-post-method-b-convergence.md) — Completed Phases 1–5 delivery record

---

## Local Development & Verification

```bash
# 1. Start local PostgreSQL sandbox (+ optional Windmill CE profile)
pnpm db:up
# Optional local Windmill CE (isolated windmill-db on port 8000):
docker compose --profile windmill up -d

# 2. Apply migrations (0001–0031), seed ontology metadata, and run pgTAP suite
pnpm db:migrate -- --target all
pnpm db:seed:ontology
pnpm test:db

# 3. Start backend API (:4001) and frontend dev server (:5173)
pnpm --filter @realm/api dev
pnpm --filter @realm/web dev

# 4. Run verification gates
pnpm --filter @realm/api test
pnpm --filter @realm/web check:layers
pnpm --filter @realm/web test
pnpm --filter @realm/web build
(cd apps/workflow-engine && TEST_DATABASE_URL="postgresql://realm:realm_local_dev_only@127.0.0.1:5432/realm_test" uv run pytest tests)
pnpm verify   # Biome + TypeScript + ROBOT/pySHACL ontology lint
```
