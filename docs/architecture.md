# Studio Lynmio `realm` — Architecture Baseline

> **Baseline**: `94ad8a2` (`main`, Phases 1–5 shipped, migrations `0001`–`0031`)
> **Scope**: Authoritative architectural contract for `lynmio-realm`. Supersedes all pre-ADR-002 draft specs for ongoing development.

---

## 1. System Role & Studio Topology (Hard Boundaries)

| System | Role & Ownership | Hard Boundaries |
| :----- | :--------------- | :-------------- |
| **Realm (`lynmio-realm`)** | **Sole Core SSOT**: MovieLabs OMC v2.8 ontology master data, SpiffWorkflow BPMN 2.0 orchestration, OASIS WS-HumanTask 1.1 approvals. | **Never** perform bidirectional master-data sync with AYON; **never** store production 3D binaries in Postgres. |
| **AYON** | **Multi-Machine Remote DCC Execution Plane** (mandatory): Cross-machine Launcher (DCC versions & plugins), workspace/path mapping, Pyblish QC, version publish & load. | Independent of unattended render-farm presence. Realm remains SSOT; future integration is one-way API/event via Windmill CE. |
| **Perforce (`p4d`)** | **Authoritative 3D Production Asset VCS**: Stores official 3D assets, scenes, and rigs. | Realm stores `p4://...` paths & Changelists only. Cloudflare **R2** is restricted to optional web previews (MP4, screenshots, QC reports). |
| **Windmill CE** | **Layer-2 Container Connector Runtime**: Linux/Docker `MODE=worker` against isolated `windmill-db`; executes API/notification/QC connectors & manages encrypted P4/R2/AYON credentials. | **Zero** direct DB access to Realm (`omc_core`/`workflow`). **No Windmill EE** (`MODE=agent` / `windmill-ee.exe` forbidden). |

### 3-Layer Automation Scope

- **Layer 1 (Lightweight Trigger Automation)**: **Deferred**. Retain `workflow.webhook_outbox` standard signed envelope unchanged.
- **Layer 2 (Cloud / Container Standard Connectors)**: **Shipped in Phase 5**. Runs in k3s or local Docker Windmill CE (`MODE=worker`) with Pull-first reconciliation (`reconcile_dispatched_jobs_once`) and Camunda 3-state semantics (`completed` / `failed` / `bpmn_error`).
- **Layer 3 (Unattended Host Batch / Render-Farm Workers)**: **Deferred** (no multi-node unattended render farm). Extension slot reserved via `external_provider` / future pure HTTP Camunda External Task Worker; daily remote DCC execution stays in AYON.

---

## 2. Pure W3C Ontology SSOT (`ADR 002`)

`lynmio-realm` enforces a pure W3C dual-file Single Source of Truth (LinkML retired):

- **`ontology/lynmio-profile.ttl`**: Maintained incrementally in **VocBench 3** (`https://lynmio.com/ontology/`, English-only `@en` labels). Exports are strictly one-way via `export_ttl`. Contains **45** SKOS concepts for Task/BPMN/WS-HumanTask taxonomies.
- **`ontology/lynmio-shapes.shacl.ttl`**: Maintained in Git. Defines **61** `sh:NodeShape` constraints across **201** verified native `omc:*` IRIs (`CreativeWork`, `Asset`, `Document`, `Task`, `Participant`, `Context`, `Relationship`).
- **Validation & Generation Pipeline**:
  1. `ROBOT` (ELK reasoner + quality report) + `pyshacl -m` (Meta-SHACL + positive/negative fixtures).
  2. `shacl-play-app` + `robot query` (`pnpm generate:ontology`) → `ontology/generated/` (JSON-LD `@context`, Draft 2020-12 JSON Schemas, SKOS concept exports).
  3. `pnpm db:seed:ontology` loads SKOS concepts and JSON Schemas into `omc_meta`.
  4. PostgreSQL `pg_jsonschema` triggers validate whole-row JSON-LD (`*_to_jsonld`) on every write to `omc_core`.

---

## 3. 4-Schema PostgreSQL Isolation (`0001`–`0031`)

Migrations `0001`–`0031` are immutable; all new forward migrations start at **`0032_`**.

| Schema | Ownership & Tables | Isolation Invariants |
| :----- | :----------------- | :------------------- |
| **`omc_core`** | Pure ontology core (8 tables): `entities`, `creative_works`, `assets`, `documents`, `tasks`, `participants`, `contexts`, `relationships`. | **Zero** UI state, workflow state, or non-ontology columns. Protected by RLS + `pg_jsonschema` triggers. |
| **`omc_meta`** | Ontology metadata (2 tables): `skos_concepts`, `validation_schemas`. | Read-only to studio roles via `api.v1_skos_concepts` & `api.v1_validation_schemas`. |
| **`app`** | UI & app runtime substrate (7 tables): `saved_views`, `view_configs`, `lens_definitions`, `user_preferences`, `prov_activities`, `entity_ui_state`, `task_personal_schedule`. | Absorbs non-ontology UI/personal fields (`sort_order`, `external_links`, `defer_until`, `planned_at`). |
| **`workflow`** | BPMN & WS-HumanTask orchestration (8 tables): `task_transition_rules`, `workflow_definitions`, `workflow_instances`, `workflow_task_bindings`, `workflow_timers`, `workflow_events_outbox`, `workflow_async_jobs`, `webhook_outbox`. | Private `state_json`, `input_payload`, and `callback_token_hash` are **denied** to studio roles. |
| **`api`** | PostGraphile v5 contract: `api.v1_*` (`security_invoker = true`) views & `SECURITY DEFINER` RPCs. | `api.v1_workflow_async_jobs` uses column-level grants, strictly excluding `input_payload` and `callback_token_hash`. |

---

## 4. Application & Runtime Map

- **`apps/api` (Node / TypeScript)**:
  - **PostGraphile v5 (Grafast)** GraphQL endpoint (`/graphql`) + **Hono** sidecar (`/ext/*`, `/collab` via Hocuspocus).
  - Auth: OIDC (`jose` JWKS) in production, `AUTH_MODE=dev` locally; optional `WORKFLOW_SERVICE_TOKEN` (`crypto.timingSafeEqual`) for Windmill inbound calls on `POST /ext/workflows/instances` and `/signal` (server forces `started_by = "service:windmill"`).
  - Proxies `GET /ext/workflows/connectors` to `workflow-engine`.
- **`apps/workflow-engine` (Python 3.12 / FastAPI / SpiffWorkflow 3.2)**:
  - Executes BPMN 2.0 graphs with `RestrictedPython` AST guardrails and deadlock-free Phase A/B/C workers (`FOR UPDATE SKIP LOCKED` short lease → out-of-tx I/O → short commit + `pg_notify('workflow_events', instance_id)`).
  - `CONNECTOR_BACKEND=local` (default for offline CI) or `windmill` (uniform `async` dispatch, `15s→30s→60s→120s` Pull reconciler, `10s→30s→90s` retry backoff, `64 KiB` output cap, optional `POST /internal/jobs/{job_id}/callback`, `GET /internal/connectors`).
- **`apps/web` (React 19 / Ant Design v6 / Vite)**:
  - Strict unidirectional layering (`ui -> domain -> features -> pages`, enforced by `pnpm --filter @realm/web check:layers`).
  - Dynamic SHACL/JSON-Schema `extra_properties` form (`EntityExtraPropertiesSection`), `bpmn-js` Modeler (`BpmnPropertiesPanel` connector catalog `<Select>` + Form/JSON toggle), and `WorkflowInstanceViewer` (live `v1WorkflowAsyncJobsList` status & Windmill log links).
- **`connectors/windmill/`**:
  - Git-as-SSOT Layer-2 Windmill CE Python scripts (`f/connectors/dcc/inspect_avatar_mesh.py`, `f/connectors/notify/pipeline_alert.py` + `.script.yaml`).

---

## 5. Documentation Authority & Index

When documents conflict, authority resolves in strict descending order:

1. [ADR 002: Pure W3C Ontology SSOT & Whole-Row JSON-LD Validation](adr/002-pure-w3c-ontology-ssot.md)
2. **This Baseline** (`docs/architecture.md`)
3. [Cross-Layer Naming Conventions](standards/naming-conventions.md)
4. [Spec 014: Windmill Connector Runtime (CE Scope Locked)](specs/014-windmill-connector-runtime.md)
5. [Spec 017: Phase 4+ Convergence Roadmap (Completed)](specs/017-phase4-roadmap-and-post-method-b-convergence.md)
6. Historical specs (`docs/specs/001`–`016`, pre-ADR-002) — retained for historical context only.
