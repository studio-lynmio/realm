# 010 — Explicit Ontology Task Taxonomy (`task_functional_class`, `task_structural_class`, `service_connector_type`)

- **Status**: Draft (Ready for Implementation)
- **Date**: 2026-12-10
- **Normative References**:
  - OMG Business Process Model and Notation (BPMN) 2.0.2 — §10.2.3 (Tasks)
  - OASIS WS-HumanTask 1.1 (`docs/specs/006-ws-humantask-lifecycle-and-review-loop.md`)
  - MovieLabs OMC v2.8 `TaskAsFunction` / `TaskFunctionalClass` (`docs/specs/007-sidebar-lenses-omc-predicates-and-plan.md`)
- **Scope**: `ontology/omc-profile.yaml`, `db/migrations/0022_task_ontology_columns_and_bpmn_taxonomy.sql`, `db/functions/`, `apps/api/`, `apps/web/src/domain/`, `apps/web/src/ui/`, `apps/web/src/features/entity-detail/`, and downstream Spec 011 (`SpiffWorkflow` + `bpmn-js`).

---

## 1. Explicit Ontology Column Naming & Three-Namespace Isolation

To eliminate MVP synonym ambiguity (`task_type` vs. `task_kind`) permanently without baking namespace prefixes into SQL column names, `omc_core.tasks` uses symmetric, ontology-aligned column names across PostgreSQL, PostGraphile GraphQL, LinkML, and BPMN XML:

| Control Position                                | PostgreSQL Column (`omc_core.tasks`)                     | GraphQL Field          | Ontology Namespace (in LinkML)                               | Semantic Responsibility                                                                                                                                                            |
| :---------------------------------------------- | :------------------------------------------------------- | :--------------------- | :----------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Left Dropdown**                               | **`task_structural_class`** _(renamed from `task_kind`)_ | `taskStructuralClass`  | **`bpmn:`** (`http://www.omg.org/spec/BPMN/20100524/MODEL#`) | **Structural / execution form in BPMN 2.0.2** — maps 1-to-1 to BPMN XML element tags (`<bpmn:task>`, `<bpmn:userTask>`, `<bpmn:serviceTask>`, etc.).                               |
| **Left Secondary Pill** _(when `service_task`)_ | **`service_connector_type`** _(new nullable column)_     | `serviceConnectorType` | **`lynmio:`** (`https://lynmio.com/ontology/`)               | **Execution adapter** for `bpmn:ServiceTask` (`external_worker`, `http`, `send_event`, `ai_agent`, etc.).                                                                          |
| **Right Tag**                                   | **`task_functional_class`** _(renamed from `task_type`)_ | `taskFunctionalClass`  | **`omc:`** (`https://movielabs.com/omc/rdf/`)                | **Creative/engineering discipline** (`omc:TaskFunctionalClass`, driving 5+1 Sidebar Lens routing in SDD 007: `animation`, `rigging`, `fx`, `lookdev`, `tool_dev`, `review`, etc.). |

### 1.1 Strict Three-Namespace Isolation (Zero Cross-Namespace Pollution)

Namespaces live in LinkML (`meaning:` / `enum_uri:`) and JSON-LD/RDF exports — never as redundant prefixes on SQL column names:

- **`omc:`** (`https://movielabs.com/omc/rdf/`): Reserved strictly for MovieLabs OMC v2.8 production concepts (`omc:Task`, `omc:TaskFunctionalClass`, `omc:Animate`, `omc:Rig`, `omc:CreateVisualEffects`). **BPMN values MUST NOT be placed under `omc:`.**
- **`bpmn:`** (`http://www.omg.org/spec/BPMN/20100524/MODEL#`): Standalone BPMN 2.0.2 execution taxonomy (`TaskStructuralClass` declared as an independent BPMN enum with `enum_uri: bpmn:Task` and per-value `meaning: bpmn:Task | bpmn:UserTask | ...`).
- **`lynmio:`** (`https://lynmio.com/ontology/`): Studio Lynmio extensions, including scheduling `milestone` (`meaning: lynmio:Milestone`, `close_mappings: [bpmn:IntermediateThrowEvent]`), studio R&D/infra disciplines, and all `ServiceConnectorType` adapters (`enum_uri: lynmio:ServiceTaskConnector`).

### 1.2 Backend Canonical Keys vs. Freely Editable Display Labels (`meaning` vs. `title`)

- **Backend / DB / GraphQL / BPMN XML**: Always persist stable `snake_case` enum keys anchored to their authoritative ontology IRI via LinkML `meaning:` (expanded to full IRIs on JSON-LD / RDF export).
- **Frontend UI Display Names**: Completely decoupled from database column names and enum keys. All user-facing labels are sourced exclusively from LinkML `title` (= `skos:prefLabel`, with optional `aliases` = `skos:altLabel`), materialized into `omc_core.skos_concepts.pref_label` and generated TypeScript metadata in `ontology/generated/`.
- Renaming any UI display label (e.g., `"Abstract Task"` → `"General Task"` or localized Chinese labels) only updates `title` in `ontology/omc-profile.yaml` and regenerates artifacts — **zero database migrations and zero breaking changes to stored `.bpmn` XML or historical rows**.

This orthogonal design allows any OMC functional discipline to pair with any BPMN structural form:

- `task_functional_class = "rigging"` + `task_structural_class = "user_task"` (Artist completes rigging with WS-HumanTask 1.1 lifecycle)
- `task_functional_class = "fx"` + `task_structural_class = "service_task"` + `service_connector_type = "external_worker"` (Automated Houdini / `trimesh` farm worker)
- `task_functional_class = "review"` + `task_structural_class = "service_task"` + `service_connector_type = "ai_agent"` (Automated LLM/Vision pre-check agent)

---

## 2. Canonical BPMN 2.0.2 Task Taxonomy (`TaskStructuralClass` / `task_structural_class`)

Default for all newly created tasks: **`abstract_task`**.

|  #  | Enum Key (`task_structural_class`) | Default `title` (`skos:prefLabel`) | LinkML `meaning` IRI                                        | BPMN 2.0 XML Element            | Top-Left Marker / Icon                  | Execution & Lifecycle Semantics                                                                                                              |
| :-: | :--------------------------------- | :--------------------------------- | :---------------------------------------------------------- | :------------------------------ | :-------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `abstract_task`                    | **Abstract Task** _(Default)_      | `bpmn:Task`                                                 | `<bpmn:task>`                   | None (clean task outline)               | Unspecified placeholder during early planning or lightweight tracking; can be refined later.                                                 |
|  2  | `user_task`                        | **User Task**                      | `bpmn:UserTask`                                             | `<bpmn:userTask>`               | User silhouette (`User`)                | Engine-managed human task with full **WS-HumanTask 1.1** lifecycle (`claim`, `start`, `delegate`, `forward`, `complete`, forms/review loop). |
|  3  | `manual_task`                      | **Manual Task**                    | `bpmn:ManualTask`                                           | `<bpmn:manualTask>`             | Hand (`Hand`)                           | Purely offline/physical human action not managed by the workflow engine (e.g., physical prop check, studio walkthrough).                     |
|  4  | `service_task`                     | **Service Task**                   | `bpmn:ServiceTask`                                          | `<bpmn:serviceTask>`            | Gear (`GearSix`)                        | Automated software execution (API, worker, AI connector). Further specialized by `service_connector_type` (§3).                              |
|  5  | `script_task`                      | **Script Task**                    | `bpmn:ScriptTask`                                           | `<bpmn:scriptTask>`             | Scroll / Script (`Scroll`)              | Built-in script executed directly inside the workflow engine's `RestrictedPython` sandbox.                                                   |
|  6  | `business_rule_task`               | **Business Rule Task**             | `bpmn:BusinessRuleTask`                                     | `<bpmn:businessRuleTask>`       | Table / Rule grid (`Table`)             | Evaluates structured business rules or decision tables (DMN routing, SHACL/QC threshold checks).                                             |
|  7  | `send_task`                        | **Send Task**                      | `bpmn:SendTask`                                             | `<bpmn:sendTask>`               | Filled envelope (`EnvelopeSimple` fill) | Dispatches an outbound message/notification to an external system or participant.                                                            |
|  8  | `receive_task`                     | **Receive Task**                   | `bpmn:ReceiveTask`                                          | `<bpmn:receiveTask>`            | Outlined envelope (`EnvelopeSimple`)    | Pauses and waits for an inbound external message before continuing; supports `customAttrs.instantiating: boolean`.                           |
|  —  | `milestone`                        | **Milestone** _(Scheduling)_       | `lynmio:Milestone` _(close: `bpmn:IntermediateThrowEvent`)_ | `<bpmn:intermediateThrowEvent>` | Diamond (`Diamond`)                     | Zero-duration production schedule milestone (retained for Gantt/Calendar/Outliner compatibility).                                            |

### Backward Compatibility for Legacy `task` Value

- Existing rows with `task_kind = 'task'` are migrated to `task_structural_class = 'abstract_task'` in migration `0022`.
- Frontend normalizers (`normalizeTask` / `viewCodec` / filter engine) map any legacy saved-view `"task"` token seamlessly to `"abstract_task"`.

---

## 3. Service Connector Extensions (`ServiceConnectorType` / `service_connector_type`)

When `task_structural_class === "service_task"`, an optional connector enum `service_connector_type` (nullable column `omc_core.tasks.service_connector_type`, exposed in BPMN XML as `lynmio:serviceConnectorType`) specifies the execution adapter under the `lynmio:` namespace:

### 3.1 Core Integration & Automation Connectors

| Enum Key (`service_connector_type`) | Default `title` (`skos:prefLabel`) | LinkML `meaning` IRI             | Group         | Description                                                                                                        |
| :---------------------------------- | :--------------------------------- | :------------------------------- | :------------ | :----------------------------------------------------------------------------------------------------------------- |
| `mail`                              | **Mail Task**                      | `lynmio:MailConnector`           | Integration   | Send transactional or notification emails via SMTP / mail provider.                                                |
| `http`                              | **HTTP Task**                      | `lynmio:HttpConnector`           | Integration   | Execute HTTP/REST API requests (headers, auth ref, payload template, response mapping).                            |
| `shell`                             | **Shell Task**                     | `lynmio:ShellConnector`          | Integration   | Execute OS shell scripts/commands via isolated runner/worker (never inside API DB transactions).                   |
| `dmn_decision`                      | **DMN / Decision Task**            | `lynmio:DmnDecisionConnector`    | Orchestration | Invoke a DMN decision table and bind output variables.                                                             |
| `case`                              | **Case Task**                      | `lynmio:CaseConnector`           | Orchestration | Start or link a CMMN Case instance for adaptive production workflows.                                              |
| `send_event`                        | **Send Event Task**                | `lynmio:SendEventConnector`      | Messaging     | Emit structured events to an external event bus/channel (DingTalk Webhook, n8n, NATS, etc.).                       |
| `external_worker`                   | **External Worker Task**           | `lynmio:ExternalWorkerConnector` | Async Compute | Enqueue work for an external asynchronous worker pool (headless Blender/Houdini, `trimesh` QC, render farm nodes). |

### 3.2 AI Agent & LLM Connectors

| Enum Key (`service_connector_type`) | Default `title` (`skos:prefLabel`) | LinkML `meaning` IRI        | Group    | Description                                                                                        |
| :---------------------------------- | :--------------------------------- | :-------------------------- | :------- | :------------------------------------------------------------------------------------------------- |
| `ai_agent`                          | **AI Agent Task**                  | `lynmio:AiAgentConnector`   | AI / LLM | Invoke an LLM + tool-calling agent connector (structured prompt, tool whitelist, output schema).   |
| `rag_vector`                        | **RAG / Vector DB Task**           | `lynmio:RagVectorConnector` | AI / LLM | Query or upsert embeddings against a vector database connector for Retrieval-Augmented Generation. |
| `a2a_agent`                         | **A2A Agent Task**                 | `lynmio:A2aAgentConnector`  | AI / LLM | Delegate/collaborate with an external agent via the Agent-to-Agent (A2A) protocol connector.       |

> **Constraint**: `service_connector_type` is only valid when `task_structural_class = 'service_task'` (enforced by PostgreSQL `CHECK (service_connector_type IS NULL OR task_structural_class = 'service_task')`). Switching `task_structural_class` away from `service_task` clears `service_connector_type` to `NULL`.
> **Execution Boundary**: All I/O-heavy or external `service_task` connectors (`http`, `shell`, `mail`, `send_event`, `external_worker`, `ai_agent`, `rag_vector`, `a2a_agent`) MUST execute asynchronously outside PostgreSQL `FOR UPDATE` transactions via `workflow_async_jobs` / outbox callbacks (see Spec 011).

---

## 4. Schema, Ontology & Migration Changes

1. **Ontology SSOT (`ontology/omc-profile.yaml`)**:
   - Add `bpmn: http://www.omg.org/spec/BPMN/20100524/MODEL#` to `prefixes`.
   - Rename `TaskType` enum & `task_type` slot to `TaskFunctionalClass` & `task_functional_class`, adding `exact_mappings: [omc:TaskFunctionalClass]` and `title:` (`skos:prefLabel`) on every permissible value.
   - Add `TaskStructuralClass` enum (`enum_uri: bpmn:Task`, slot `task_structural_class`, default `abstract_task`) with `meaning:` and `title:` on every permissible value (strictly in `bpmn:` namespace, except `milestone` in `lynmio:`).
   - Add `ServiceConnectorType` enum (`enum_uri: lynmio:ServiceTaskConnector`, optional slot `service_connector_type`) with `meaning:` and `title:` on every permissible value.
   - Update `ontology/scripts/generate.py` to emit `pref_label` and `meaning` IRI metadata into `ontology/generated/`, then run `pnpm lint:ontology && pnpm generate:ontology`.
2. **Database Migration (`db/migrations/0022_task_ontology_columns_and_bpmn_taxonomy.sql`)**:
   - `ALTER TABLE omc_core.tasks RENAME COLUMN task_type TO task_functional_class;`
   - `ALTER TABLE omc_core.tasks RENAME COLUMN task_kind TO task_structural_class;`
   - Migrate `task_structural_class = 'task'` → `'abstract_task'`, set `DEFAULT 'abstract_task'`, and update `CHECK` constraint to all 8 BPMN types + `'milestone'`.
   - `ALTER TABLE omc_core.tasks ADD COLUMN service_connector_type text NULL;` with `CHECK` constraint and cross-column guard `service_connector_type IS NULL OR task_structural_class = 'service_task'`.
   - Update `omc_core.skos_concepts`: add `pref_label text NOT NULL` (backfilled from LinkML `title`), expand `scheme` to `('asset_function', 'task_function', 'task_structural', 'service_connector')`, and seed all BPMN & connector concepts with their respective `bpmn:` / `lynmio:` IRIs.
   - Recreate `api.v1_tasks` view and update all PostgreSQL RPCs (`0001_api_rpcs.sql`, `0004_task_humantask_rpcs.sql`, `0005_lens_predicate_rpcs.sql`) and triggers referencing `task_type` / `task_kind` to use `task_functional_class`, `task_structural_class`, and `service_connector_type`.
3. **Frontend Domain, Codegen & Filter Engine (`apps/web/src/domain/`)**:
   - Re-export GraphQL schema (`apps/api`) and run `pnpm --filter @realm/web codegen`.
   - Update TypeScript domain types (`TaskFunctionalClass`, `TaskStructuralClass`, `ServiceConnectorType`) and pull display labels strictly from generated `prefLabel` maps (never hardcoding duplicated string labels).
   - Update `taskFilterFields.ts`, `taskFilterEngine.ts`, `viewCodec.ts` (including graceful mapping for any persisted localStorage view configs referencing legacy `taskType` / `taskKind`), `mockClient.ts`, and `InlineTaskComposer` (default `taskStructuralClass = "abstract_task"`).

---

## 5. Frontend UI Design (Entity Detail & Outliner)

1. **Entity Detail Header Controls (`EntityDetailHeader.tsx`)**:
   - Left dropdown shows `taskStructuralClass` icon + `prefLabel` (`Abstract Task` by default, or specific BPMN icon for User / Manual / Service / Script / Business Rule / Send / Receive / Milestone).
   - When `taskStructuralClass === "service_task"`, render a compact secondary connector pill immediately next to it (e.g., `[⚙ Service Task ▾] [⚡ External Worker ▾]` or `[🤖 AI Agent ▾]`) grouped by _Integration_, _Orchestration_, _Messaging_, _Async Compute_, and _AI / LLM_.
   - Right tag displays `taskFunctionalClass` `prefLabel` (OMC discipline).
2. **Outliner Leading Marker**:
   - `abstract_task`: no extra prefix icon (keeps Outliner clean with only `StatusGlyph`).
   - Specialized BPMN structural classes (`service_task`, `script_task`, `business_rule_task`, `send_task`, `receive_task`, `manual_task`, `milestone`): subtle muted `13px` BPMN marker badge.
3. **BPMN Modeler (`bpmn-js`) Round-Trip Readiness (Spec 011)**:
   - `task_structural_class` ↔ BPMN 2.0 XML element tag (`<bpmn:task>`, `<bpmn:userTask>`, `<bpmn:serviceTask>`, `<bpmn:scriptTask>`, etc.)
   - `service_connector_type` ↔ `lynmio:serviceConnectorType`
   - `task_functional_class` ↔ `lynmio:taskFunctionalClass`

---

## 6. Phased Implementation Plan

- **Phase 1 (Ontology SSOT & DB Migration `0022`)**: Update `ontology/omc-profile.yaml` (`bpmn:` prefix, `TaskFunctionalClass`, `TaskStructuralClass`, `ServiceConnectorType`, `title` labels) → `pnpm generate:ontology` → author `db/migrations/0022_task_ontology_columns_and_bpmn_taxonomy.sql` + update `0001`/`0004`/`0005` RPCs + update `db/tests/` pgTAP suite.
- **Phase 2 (API & Frontend Domain)**: Re-export `apps/api` GraphQL schema → `pnpm --filter @realm/web codegen` → migrate frontend domain types, filter engine, `viewCodec` legacy normalizers, and `InlineTaskComposer` default (`abstract_task`).
- **Phase 3 (UI Selectors & Badges)**: Upgrade `EntityDetailHeader.tsx` `taskStructuralClass` dropdown + secondary `serviceConnectorType` pill + `taskFunctionalClass` tag and Outliner markers, driven by generated `prefLabel` metadata.
- **Phase 4 (BPMN Modeler & Engine Binding)**: Executed in Spec 011 (`lynmioModdle.json` + `SpiffWorkflow` adapter routing).
- **Mandatory Gate**: `pnpm lint:ontology && pnpm db:migrate && pnpm test:db && pnpm --filter @realm/web check:layers && pnpm verify`.
