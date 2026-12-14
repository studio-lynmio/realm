# 017 — Phase 4+ Convergence Roadmap (Post-Method B: Naming, WS-HumanTask SSOT, Actions Routing & Feature Readiness)

- **Status**: Completed (Phases 1–5 Shipped)
- **Superseded for ongoing architecture by**: [docs/architecture.md](../architecture.md)
- **Date**: 2026-12-14 (Closed 2026-12-15)
- **Baseline**: Phases 1–5 completed and pushed to `main` (HEAD `94ad8a2`).
- **Supreme SSOT Authority (takes precedence over all pre-ADR-002 specs)**:
  1. [ADR 002: Pure W3C Ontology SSOT & Whole-Row JSON-LD Validation](../adr/002-pure-w3c-ontology-ssot.md)
  2. [Cross-Layer Naming Conventions](../standards/naming-conventions.md)
  3. [013 — Naming Review Checklist](./013-naming-review-checklist.md)（以每条「最终决议（已锁定）」为准）
- **Reconciled Upstream Specs**: `012` (Terminology & Triage Filter), `013` (WS-HumanTask Transition SSOT), `014` (Windmill Connector Runtime), `015` (Outliner Actions Column Routing), `016` (OMC Task Closed-Loop Verification — GO).

## 0. Current Baseline (Phases 1–5 Completed)

| Phase       | Commit               | Delivered Scope                                                                                                                                                                                                                                                                | Status          |
| :---------- | :------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------- |
| **Phase 1** | `f85f9d5`, `0e4ad2a` | Pure W3C dual-file SSOT (`ontology/lynmio-profile.ttl` + `ontology/lynmio-shapes.shacl.ttl`), LinkML retired, host-mode Forgejo CI (`ROBOT` + `pyshacl -m` + `SHACL Play!`).                                                                                                   | Done & CI Green |
| **Phase 2** | `28e1691`            | Migrations `0024` (`omc_meta.skos_concepts`, `omc_meta.validation_schemas`, `workflow.task_transition_rules`, 94 Full-IRI SKOS concepts) & `0025` (Method B 6 entity tables, single `*_to_jsonld` assembly, whole-row `pg_jsonschema` triggers on child + parent `entities`).  | Done & CI Green |
| **Phase 3** | `911dff4`            | Method B RPC sync (`0001_api_rpcs.sql`, `0004_task_humantask_rpcs.sql` with canonical `api.task_exit` / `api.task_error`), PostGraphile v5 `23503` FK error pass-through, regenerated `schema.graphql` + `@realm/web` codegen, real GraphQL E2E tests (`methodB.e2e.test.ts`). | Done & Pushed   |
| **Phase 4** | `4585cda`, `e83a4d6`, `39d4c37` | Pure OMC v2.8 convergence (`0029`), 4-Schema physical isolation across `omc_core`, `omc_meta`, `app`, and `workflow` (`0030`), `CreativeWork` type convergence, and schema-driven dynamic `extra_properties` UI (`EntityExtraPropertiesSection`). | Done & Pushed   |
| **Phase 5** | `a13c80d`, `98cfba6`, `94ad8a2` | Windmill CE Layer-2 runtime (`0031`), `--profile windmill` compose stack, async dispatcher + Pull reconciler + Camunda 3-state semantics, Hono `/ext/workflows/connectors` + `WORKFLOW_SERVICE_TOKEN`, Modeler/Viewer UI & `connectors/windmill/` scripts. | Done & Pushed   |

## 1. Supersession Guardrails (Preventing Pre-ADR-002 Spec Drift)

Specs `012`, `013-ws-humantask-transition-ssot`, `014`, and `015` were authored before `ADR 002` locked the pure W3C Method B architecture. When implementing Phase 4+, **never copy the superseded conventions below from older specs**:

| Topic                              | Superseded Pre-ADR-002 Spec Text                                                                                                       | Canonical Target (ADR 002 + Naming Standards)                                                                                                                                                                                                                                                                                                                 |
| :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Migration Numbering**            | `013` and `014` both propose `0024_*.sql`                                                                                              | `0024` and `0025` are already taken by Phase 2; all new forward migrations start at **`0026_`**                                                                                                                                                                                                                                                               |
| **Transition Rule Table**          | `013` proposes `omc_core.task_transition_rules` with `scope`, `is_human_ui_visible`, `requires_skippable` (double-p), `protocol_error` | Extend existing **`workflow.task_transition_rules`** (`from_status_iri`, `to_status_iri`, `operation_code`, `actor_kind IN ('human','system')`, **`requires_skipable`** single-p; canonical ops `exit`, `error`, `suspend_until`, `approve_review`, `reject_review`); **forbid** `ui_placement`, `scope`, `group`, `actionScope`, `is_human_ui_visible` in DB |
| **Entity & Task Field Names**      | `012` / `014` reference `task_structural_class`, `task_functional_class`, `service_connector_type`, `taskKind`, `custom_attrs`         | Verbatim VocBench names preserving `has_`: **`has_task_type`**, **`has_task_structural_characteristic`**, **`has_task_functional_characteristic`**, **`has_service_task_implementation`**, **`has_task_status`**, **`extra_properties`**, **`custom_data`** (GraphQL/JSON-LD in `camelCase`)                                                                  |
| **`TaskAvailability` Final State** | `012` and current `taskAvailability.ts` return `"closed"` for terminal Tasks                                                           | Return **`"final"`** for Tasks (`013-naming-review-checklist #12`); reserve `"closed"` strictly for non-Task entities                                                                                                                                                                                                                                         |

## 2. Phase 4A — Code Naming Unification & Method B Adoption (Zero DB Migration)

**Objective**: Complete the remaining non-OMC code naming cleanup (`013-naming-review-checklist #1–#4, #12`) and switch `apps/web` + `apps/workflow-engine` onto Method B fields so no consumer depends on legacy columns or duplicate aliases.

### 2.1 Frontend (`apps/web`)

1. **Method B Field Adoption**:
   - Switch GraphQL queries, mutations, and domain types (`apps/web/src/domain/types.ts`, `graphqlClient.ts`, `mockClient.ts`) to consume `hasTaskType`, `hasTaskFunctionalCharacteristic`, `hasTaskStructuralCharacteristic`, `hasServiceTaskImplementation`, `hasTaskStatus`, `extraProperties`, `customData`, and `asJsonld`.
   - Load SKOS display labels (`pref_label`) from `omc_meta.skos_concepts` (or generated SKOS dictionary) while passing Full Absolute IRIs on writes.
2. **Filter & Outliner Cleanup (`#1`, `#2`)**:
   - Remove duplicate legacy fields (`taskKind`, `taskType` / `"Discipline / Type"`, `serviceConnectorType`) from `apps/web/src/domain/taskFilterFields.ts` and `TaskFilterBuilder.tsx`; retain read-only hydration normalizers solely at URL/storage boundaries.
   - Standardize Outliner columns (`outlinerTypes.ts`, `outlinerColumns.tsx`) to expose both Task Type / Structural and Functional columns using concise SHACL `sh:name` display labels (`Task Type`, `Implementation`, etc.) backed by canonical machine identifiers.
3. **Defaults, Alias Purge & Test Hygiene (`#3`, `#4`, `#12`)**:
   - Default task creation and CSV batch import (`useWorkbenchActions.ts`, `BatchImportModal.tsx`) to `hasTaskType = "abstract_task"` (eliminate `"task"` fallback and prevent writing task type into functional class).
   - Remove legacy `taskKind` / `InlineTaskKind` aliases (`InlineTaskComposer.tsx`, `stateMachine.ts`, `mockClient.ts`).
   - Update `TaskAvailability` in `apps/web/src/domain/taskAvailability.ts` from `"closed"` to **`"final"`** and align callers/tests.
   - Fix the 2 pre-existing stale hex assertions in `apps/web/test/statusGlyph.test.tsx` (`#e7ca08` / `#b7436e` palette drift).

### 2.2 BPMN Engine (`apps/workflow-engine`)

- Update `_project_workflow_state` in `apps/workflow-engine/src/workflow_engine/engine.py` and XML attribute mapping in `parser.py` to write canonical Method B columns (`has_task_type`, `has_task_functional_characteristic`, `has_task_status`, `has_service_task_implementation`) while keeping backward-compatible BPMN XML read fallbacks for existing `.bpmn` fixtures.

### 2.3 Phase 4A Verification Gate

- `pnpm --filter @realm/web check:layers`
- `pnpm --filter @realm/web test` (100% green including `statusGlyph.test.tsx`)
- `pytest apps/workflow-engine/tests`
- `pnpm verify`

## 3. Phase 4B — WS-HumanTask 1.1 Transition SSOT & Outliner Actions Routing

**Objective**: Deliver the de-glued WS-HumanTask 1.1 transition engine (`013-ws-humantask-transition-ssot`, aligned to `workflow.task_transition_rules`) and unified Outliner/Modal Actions column routing (`015-outliner-actions-column-routing`).

### 3.1 Database Transition SSOT (`db/migrations/0026_ws_humantask_ssot_engine.sql` + `db/functions/0004_task_humantask_rpcs.sql`)

1. **Extend `workflow.task_transition_rules`** (pure workflow semantics only):
   - Add `allowed_roles text[]`, `target_resolver text` (`static | nominate_pool | review_decision | same_status`), `requires_payload boolean`, `payload_schema_hint text`, `cascades_subtasks text` (`none | suspend | resume | exit | obsolete`), `emits_workflow_event boolean`, and `spec_ref text`.
   - **Strict layer boundary**: Do **not** add `ui_placement`, `scope`, `group`, `actionScope`, `is_human_ui_visible`, or `ui_sort_order` to `workflow.task_transition_rules`. Human vs. system visibility is enforced solely by `actor_kind = 'human'`.
   - Expose read-only view `api.v1_task_transition_rules` (`security_invoker = true`).
2. **Storage-Layer Guard Trigger**:
   - Add `omc_core.trg_guard_task_status_transition()` (`BEFORE UPDATE`) blocking raw SQL status mutations on Tasks unless `current_setting('realm.ht_transition_guard', true) = 'ok'` is set transaction-locally by the SSOT engine.
3. **Unified Role Resolver & RPCs**:
   - `omc_core.ht_resolve_caller_roles(p_task_id, p_actor_id) RETURNS text[]`
   - `api.task_available_operations(p_task_id uuid)` — queries `workflow.task_transition_rules` filtered strictly by `actor_kind = 'human'`, caller roles, `requires_skipable`, and review-task preconditions (guarantees `error` never leaks to human UI).
   - `api.task_execute_operation(p_task_id uuid, p_operation text, p_payload jsonb)` — single transactional write engine supporting independent canonical operations (`suspend` / `suspend_until`, `approve_review` / `reject_review`, `exit` / `error`) and canonical `#10` role payload keys (`actualOwnerId`, `potentialOwnerIds`, `reviewerId`).
   - `omc_core.ht_system_exit_task(p_task_id, p_operation, p_reason, p_workflow_instance_id)` — idempotent system entrypoint (`actor_kind = 'system'`, skips all 5 terminal states).
   - Retain existing `api.task_*` RPCs as 3–5 line thin compatibility wrappers delegating to `api.task_execute_operation`.
4. **Fix All Remaining OASIS WS-HumanTask 1.1 Compliance Defects (from `013`)**:
   - Add `omc_core.ht_cascade_resume_subtasks` and return real `integer` counts from all cascade helpers (fixing `cascadedSubtaskCount: 0`).
   - Upgrade `nominate` to accept 1..N `potentialOwnerIds` (1 → `reserved`, >1 → `ready` + `POTENTIAL_OWNER` pool).
   - Ensure `delegate` adds delegatee to `POTENTIAL_OWNER` when an explicit pool exists.
   - Fix `forward` to remove **only** the forwarding caller's `POTENTIAL_OWNER` edge (preserving other potential owners).
   - Emit `omc_core.emit_workflow_task_event` from review completion RPCs (`complete_and_request_review`, `approve_review`, `reject_review`) so bound SpiffWorkflow instances never stall.

### 3.2 SpiffWorkflow Engine Convergence (`apps/workflow-engine/src/workflow_engine/engine.py`)

- Replace both raw `UPDATE omc_core.entities SET status = 'exited'` blocks (`cancel_instance` and `_project_workflow_state`) with `SELECT omc_core.ht_system_exit_task(...)` so terminal `error`/`obsolete` tasks are never overwritten, subtasks cascade cleanly, PROV-O audit rows are recorded, and the new DB guard trigger passes.

### 3.3 Frontend Thin-Client Refactor & `015` `More Actions` Column Routing (`apps/web`) — **Completed (`a0e223a`)**

1. **Thin-Client State Machine**:
   - Replace the ~550-line duplicated transition/role matrix in `stateMachine.ts` with pure presentation metadata (`OPERATION_UI_META`: icon, i18n label, intent color, popover placement, modal form key — strictly frontend-owned).
   - Collapse the 17-case `switch` in `graphqlClient.ts` into `taskAvailableOperations` + `taskExecuteOperation`.
   - Drive `mockClient.ts` from a generated snapshot of `workflow.task_transition_rules` so tests never drift from PostgreSQL.
   - Remove `"protocol"` scope leakage from `EntityPropertyGrid.tsx`.
2. **Outliner & Modal `More Actions` Column Routing (`015`)**:
   - Rename visible column/menu label to **`More Actions`** (UI-only display label; underlying column ID remains `"actions"` for preset compatibility).
   - Add pure `apps/web/src/ui/outliner/outlinerActionRouting.ts` (`resolveOutlinerActionRouting`, `resolvePrimarySplitTrigger`) unifying column responsibility across `actions`, `status`, `owner`, `source`, and bullet fallback.
   - Rename `includeOwnerOps` → **`includeAssignmentOps`** (`#10`), wire `includeSourceOps`, and extend `hideWhenColumnVisible` auto-deduplication to cover `status`, `owner`, and `source`.
   - Extract shared `useExternalLinkActions.ts`, upgrade `ActionSplitButton.tsx`, and forward external-link + column-config props into Modal `EntitySubtasksSection.tsx` for full host parity.

### 3.4 Phase 4B Verification Gate

- `pnpm db:migrate -- --target all && pnpm db:seed:ontology -- --target all`
- `pnpm test:db` (all existing suites + new pgTAP assertions for guard trigger, `task_available_operations`, `resume` cascade, multi-user `nominate`, `delegate`, `forward`, review workflow outbox emission)
- `pytest apps/workflow-engine/tests` (verifying `ht_system_exit_task` integration)
- Regenerate `apps/api/schema.graphql` + `@realm/web` codegen
- `pnpm --filter @realm/api test && pnpm --filter @realm/web test && pnpm verify`

## 4. Phase 4C — Ontology Metadata Contract, Dynamic Schema-Driven Forms & Legacy Contract Cleanup

**Objective**: Expose `omc_meta` readonly views, unlock schema-driven `extra_properties` editing in the UI, and retire superseded legacy DB columns/wrappers once zero callers remain.

1. **Phase 4C — Completed (`39d4c37`)**:
   - **Phase 4C-1 (`db/migrations/0027_omc_meta_readonly_views.sql`)**: Exposed `api.v1_skos_concepts` / `api.v1_validation_schemas`, wired `useOntologyMetadata` and `extractDynamicExtraProperties`.
   - **Phase 4C-2 (`db/migrations/0028_drop_legacy_task_and_custom_attrs.sql`)**: Dropped retired legacy columns and compatibility wrappers.
   - **Pure OMC v2.8 Convergence & 4-Schema Isolation (`0029`, `0030`) + Dynamic `extra_properties` UI (`39d4c37`)**: Completed `CreativeWork` / `DistributionChannel` frontend type convergence, subclass `$defs` + `string[]` schema extraction, and `EntityExtraPropertiesSection` integration in `EntityDetailView`.
2. **Phase 4C-2: Database & Client Contract Cleanup (`db/migrations/0028_drop_legacy_task_and_custom_attrs.sql`) — Completed**:
   - Merged non-empty `omc_core.entities.custom_attrs` into `custom_data`, dropped legacy `custom_attrs` triggers/functions/`custom_attr_schemas`, updated `omc_core.assert_stage_gate` to validate `extra_properties || custom_data`, and dropped retired legacy columns (`task_functional_class`, `task_structural_class`, `service_connector_type`, `custom_attrs`) and legacy compatibility wrappers (`api.task_protocol_exit`, `api.task_protocol_error`).
   - Updated `db/functions/`, `apps/api`, `apps/workflow-engine`, `apps/web`, `scripts/`, and tests to eliminate all references to the 5 retired contracts.
3. **Post-4C-2 Pause & VocBench Ontology Refinement Backlog**:
   Before building Phase 4C dynamic UI forms, pause to refine the domain ontology in VocBench 3 and revisit the following explicitly deferred items:
   1. `omc_core.skos_concepts` (`0019` legacy table) — retire once VocBench models SKOS `broader` hierarchy and `compute_entity_lenses` migrates `asset_type` ancestor lookups to `omc_meta.skos_concepts`.
   2. `contexts.context_type`, `assets.asset_type`, `participants.participant_type` — drop after Asset/Context/Participant vocabularies & mappings are finalized in VocBench.
   3. Non-Task `entities.status` enumerations (`asset`, `context`, `document`, `participant`, `distribution_channel`) — evaluate whether to model in VocBench or retain as app-layer status.
   4. Early scaffold columns & tables to audit/trim after ontology refinement: `distribution_channels` (keep vs. remove), `assets` technical columns (`version_label`, `dcc_software`, `usd_path`, `r2_object_key`, `mime_type`, `byte_size`, `checksum_sha256`), `contexts` frame columns (`frame_start`, `frame_end`, `fps`), `documents` columns (`doc_type`, etc.), and `tasks.assignee_id` → `actual_owner_id`.
   5. Phase 4C UI dynamic `extra_properties` form rendering (Draft 2020-12 JSON Schemas + SHACL `sh:name` + `omc_meta.skos_concepts` dropdowns) — resume after VocBench refinement.
   - **Pure OMC v2.8 Ontology Refinement Wave — Completed** across all non-Task domains (`Context`, `Asset` + full 3D CG Assembly/Material/Rig/ColorSpace/Orientation, `Participant`, `Document`, `Creative Development / Concept`):
     - `ontology/lynmio-profile.ttl` (VocBench 3 SSOT, English-only): retired all legacy non-Task glue (`hasContextType`, `ContextTypeScheme`, `hasAssetFunctionalClass`, `hasAssetStructuralClass`, `AssetFunctionalClassScheme`, `AssetStructuralClassScheme`, `hasParticipantType`, `documents`, `references`, `deliveredTo`, `partOf`, `instanceOf`, `derivedFrom`); converged SKOS to 45 Task/BPMN/WS-HumanTask concepts.
     - `ontology/lynmio-shapes.shacl.ttl`: expanded to **61 `sh:NodeShape`s** using **201 verified native `omc:*` IRIs** (0 unknown IRIs vs. official OMC v2.8 `omc.ttl`, `omc:hasDepartment` & `omc:hasAuthor` constrained to `sh:IRI`, `DistributionChannelShape` retired until OMD modeling).
     - Next wave: unified DB convergence migration (`omc_core.skos_concepts` retirement, legacy non-Task column/FK cleanup, `tasks.assignee_id` → `actual_owner_id`, re-seeding `omc_meta`) followed by Phase 4C dynamic UI forms.

## 5. Phase 5+ — Feature Development Roadmap (Post-Foundation)

Only after **Phases 4A + 4B** are merged and green should feature expansion resume:

1. **Phase 5 — Windmill CE Layer-2 Connector Runtime (`014`) — Completed (`a13c80d`, `98cfba6`, `94ad8a2`)**:
   - Migration `0031_windmill_connector_runtime.sql` (`has_service_task_implementation`, `api.v1_workflow_async_jobs` with column-level redaction).
   - Delivered Wave 0–3 (`WindmillClient`, Camunda 3-state pull reconciliation worker + optional callback, Hono proxy & `WORKFLOW_SERVICE_TOKEN`, `BpmnPropertiesPanel` connector catalog & `WorkflowInstanceViewer` live logs, `connectors/windmill/` Layer-2 scripts).
2. **Phase 6+ — Production Deployment & One-Way AYON Integration**:
   - Deploy Windmill CE in `studio-lynmio/k8s-gitops` (separate `windmill-db`, Authentik OIDC).
   - Realm × AYON one-way integration via Windmill CE (Realm remains sole core SSOT; AYON handles multi-machine remote DCC Launcher, Pyblish QC, and publish/load; zero bidirectional master-data sync).
   - Offline RDF/JSON-LD Knowledge Graph analytics pipeline strictly following `ADR 002`: **SHACL entry validation (`inference="none"`) → OWL/RDFS reasoning → optional SHACL post-check**.

## 6. Resolved Product Decisions (Locked for Phase 4B-2)

- **Outliner/Modal Column Label**: Display label is **`More Actions`** (UI-only label in headers, column picker, and menu fallback; underlying column ID `"actions"` remains unchanged for preset/storage compatibility).
- **Outliner Deduplication UX (`015`)**: In `Workbench Default` (`owner, status, priority, dates, actions` visible) with `hideWhenColumnVisible: true`, the `Status` column **remains interactive** while `hideWhenColumnVisible` auto-deduplicates visible `Status` / `Owner` / `Source` operations out of `More Actions` (so `More Actions` surfaces `Source` ops like `Paste source` / `Open in <App>`).
