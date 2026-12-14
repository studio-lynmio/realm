# 014 — Windmill Connector Runtime & Distributed DCC Worker Integration

- **Status**: Approved (Callback Wrapper Deferred to Post-Wave-0 Spike)
- **Date**: 2026-12-10 (Decisions Locked 2026-12-15)
- **Dependencies**:
  - `docs/specs/010-bpmn-task-taxonomy-and-service-connectors.md` (`0022_task_ontology_columns_and_bpmn_taxonomy.sql`)
  - `docs/specs/011-spiffworkflow-bpmn-engine-and-modeler.md` (`0023_bpmn_workflow_engine.sql`, `0030_schema_isolation_app_and_workflow.sql`, `apps/workflow-engine/`)
  - `Windmill` Community Edition (AGPLv3, internal studio self-hosted runtime — **separate PostgreSQL database**, never sharing `realm_dev` / `omc_core`)
- **Scope**:
  - `db/migrations/0031_windmill_connector_runtime.sql` + `db/tests/` (`workflow.workflow_async_jobs` two-phase async dispatch state + safe read-only `api.v1_workflow_async_jobs` projection)
  - `apps/workflow-engine/` (`WindmillClient`, `ConnectorRegistry` Windmill dispatcher, optional `POST /internal/jobs/{job_id}/callback`, `GET /internal/connectors`, `reconcile_dispatched_jobs_once` worker)
  - `apps/api/src/routes/workflows.ts` & `apps/api/src/config.ts` (`GET /ext/workflows/connectors` proxy + optional service-token inbound channel for `/ext/workflows/instances` and `/signal`)
  - `apps/web/src/features/workflows/BpmnPropertiesPanel.tsx` & `WorkflowInstanceViewer.tsx` (dynamic connector catalog `<Select>`, JSON-Schema-assisted `PayloadTemplate` editor, external job status & log deep-links)
  - `connectors/windmill/` (Git-versioned `f/connectors/*` Python/`uv` & Bash pipeline scripts synced via `wmill sync`)
  - Upgrade acceptance workflow `apps/workflow-engine/fixtures/md_avatar_autofit.bpmn`: replace stubbed `dcc.inspect_avatar_mesh` with real headless mesh QC script reading `p4://...` assets, optionally writing web previews/QC reports to R2, and returning compact summary + `inspect_report_uri`
- **Explicitly Out of Scope**:
  - Replacing `SpiffWorkflow` BPMN orchestration or `WS-HumanTask 1.1` review loops with Windmill Flows (Realm remains the single source of truth for production state, OMC entities, and human approvals)
  - Kubernetes / Argo CD deployment manifests (belong exclusively in `studio-lynmio/k8s-gitops` per `AGENTS.md`)
  - Bundling `bpmn-js-properties-panel` or Camunda proprietary connector runtimes
  - Office/HR/OA SaaS automation (this spec targets animation & VFX filmmaking pipelines: DCC headless processing, USD/OBJ/FBX QC, AYON/Rez bridges, media transcoding, and render/farm orchestration)

---

## 1. Architecture Overview & Non-Negotiable Reliability Invariants (P0)

`lynmio-realm` separates **production orchestration & asset ontology** from **heterogeneous pipeline execution**:

1. **Modeling & Tracking (`apps/web`)**: `bpmn-js` + React 19 `BpmnPropertiesPanel` discovers available studio connectors (`GET /ext/workflows/connectors`) and renders JSON-Schema-assisted inputs into `<lynmio:PayloadTemplate>`. `WorkflowInstanceViewer` displays live `ServiceTask` job state and deep-links to Windmill run logs.
2. **Production State & Ontology (`ontology/` → `db/` → `apps/api`)**: PostgreSQL (`omc_core`, `workflow`, `app`, `api`) owns OMC entities, `WS-HumanTask 1.1` review loops, `workflow.workflow_instances`, `workflow.workflow_events_outbox`, and `workflow.workflow_async_jobs`.
3. **Headless BPMN Orchestrator (`apps/workflow-engine`)**: `SpiffWorkflow` advances deterministic BPMN graphs, enqueues `ServiceTask` jobs into `workflow.workflow_async_jobs`, dispatches them to Windmill, reconciles job outcomes (via Pull polling in Wave 1–2, with optional callback ingestion), and records Camunda 3-state results (`completed` / `failed` / `bpmn_error`).
4. **Connector Runtime (`Windmill CE`)**: Executes versioned Python (`uv`), TypeScript (`Bun`), and Bash Layer-2 connector scripts inside Linux/Docker `MODE=worker` containers against an isolated `windmill-db`, and manages encrypted pipeline credentials (P4, R2, AYON, LLM API keys) as typed Windmill Resources.

### 3-Layer Execution Scope & Windmill CE Boundaries

Windmill Community Edition (CE) supports Linux/Docker `MODE=worker` connected to its own isolated `windmill-db`, whereas `MODE=agent` (DB-less HTTP-only workers) and native Windows `windmill-ee.exe` are paid Enterprise Edition (EE) features. Phase 5 therefore locks the following 3-layer scope:

| Layer | Description | Phase 5 Status | Architectural Notes |
| :---- | :---------- | :------------- | :------------------ |
| **Layer 1** | Lightweight trigger automation | **Deferred** | Retain `workflow.webhook_outbox` standard envelope unchanged. |
| **Layer 2** | Cloud / container standard connectors | **Core Phase 5 Scope** | Runs in k3s or local Docker Windmill CE (`MODE=worker`, Linux/Docker) against isolated `windmill-db`. |
| **Layer 3** | Unattended host batch / render-farm workers | **Deferred** | Deferred for unattended multi-node render-farm / host P4 batch compute (extension slot reserved via `external_provider` / pure HTTP Camunda External Task Worker, never Windmill EE). Daily multi-machine remote DCC execution (Launcher, Pyblish QC, publish/load) is handled by **AYON**, while Realm remains the sole core SSOT with one-way Windmill CE API/event integration only (no bidirectional master-data sync). |

### P0 Invariants

1. **Zero Long I/O or Lock Contention Inside PostgreSQL Transactions**:
   - Preserves Spec 011's strict lock ordering (`workflow_instances FOR UPDATE` first; queue/job leasing in separate short Phase-A transactions).
   - Long-running `ServiceTask` jobs (headless Blender/Houdini/Marvelous Designer, `trimesh` QC, USD conversion, FFmpeg/EXR transcoding) MUST NEVER hold a 120s synchronous worker lease. They transition `pending → running (dispatching) → dispatched`, commit immediately, and release the `workflow-engine` worker slot.
2. **Push + Pull Reconciliation (Wave 1–2 Pull-First, Optional Callback)**:
   - **Pull (Wave 1–2 Primary Closure)**: `reconcile_dispatched_jobs_once()` periodically queries Windmill's job API by `external_run_id` and transitions `workflow.workflow_async_jobs` + `workflow.workflow_events_outbox` + `pg_notify('workflow_events', instance_id)` using Camunda 3-state semantics (`completed` / `failed` technical retry / `bpmn_error` business boundary event).
   - **Push (Optional Enhancement / Deferred Wrapper)**: Generic Windmill Wrapper Flow is **deferred** (avoids static `script_path` constraints). `callback_token_hash` and `POST /internal/jobs/{job_id}/callback` remain reserved for optional low-latency push callbacks.
3. **Strict Database Isolation for Windmill CE**:
   - Windmill CE MUST run against its own dedicated PostgreSQL database (`windmill-db`), completely isolated from `realm_dev` / `omc_core` / `workflow`.
   - Layer-2 connector scripts run inside Linux/Docker Windmill CE workers (`MODE=worker`) and receive credentials via encrypted Windmill Resources — **zero access to Realm's `omc_core` / `workflow` database**.
4. **Idempotent Callbacks & Variable Hygiene (`state_json` Bloat Prevention)**:
   - Duplicate callbacks for an already-terminal (`completed` / `failed` / `cancelled`) job MUST return `200 OK` (no-op) without emitting duplicate outbox events.
   - Callback/result `output_data` MUST obey a hard payload size cap (default `64 KiB`). Official 3D production assets live in **Perforce (`p4d`)** (Realm stores `p4://...` paths and Changelist numbers); R2 is used **only** for optional web previews (MP4, screenshots, QC reports), returning only compact JSON summaries + URIs to `workflow_events_outbox` / `state_json`.
5. **Zero Breaking Changes to BPMN XML & Offline Deterministic Testing**:
   - Existing `lynmio:serviceConnectorType`, `lynmio:actionKey`, `lynmio:maxAttempts`, and `<lynmio:PayloadTemplate>` XML representations remain unchanged.
   - `CONNECTOR_BACKEND=local` (default in unit/CI tests) preserves deterministic in-memory handlers (`ConnectorRegistry`) so `pytest` and `pnpm verify` run with zero external Windmill dependency.

---

## 2. Data Model (`db/migrations/0031_windmill_connector_runtime.sql`)

### 2.1 `workflow.workflow_async_jobs` Extensions

Extend `workflow.workflow_async_jobs` (introduced in `0023_bpmn_workflow_engine.sql`, isolated to `workflow` schema in `0030_schema_isolation_app_and_workflow.sql`):

- **Column alignment (Method B)**:
  Rename `service_connector_type` → `has_service_task_implementation` (preserving its `CHECK` domain).
- **Expanded `status` constraint**:
  `CHECK (status IN ('pending', 'running', 'dispatched', 'completed', 'failed', 'cancelled'))`
- **New columns**:
  - `dispatch_mode text NOT NULL DEFAULT 'async' CHECK (dispatch_mode IN ('sync', 'async'))`
  - `available_at timestamptz NOT NULL DEFAULT now()` (exponential backoff `10s → 30s → 90s` on retries)
  - `external_provider text NULL` (e.g., `'windmill'`, `'local'`)
  - `external_run_id text NULL` (Windmill Job UUID returned by `/jobs/run/p/{path}`)
  - `external_logs_url text NULL` (deep link `{WINDMILL_PUBLIC_URL}/run/{external_run_id}?workspace={ws}`)
  - `callback_token_hash text NULL` (SHA-256 hex digest of single-job random secret; reserved for optional push callback)
  - `dispatched_at timestamptz NULL`
  - `next_poll_at timestamptz NULL` (reconciliation backoff timestamp for `dispatched` jobs)
- **Indexes**:
  - Rebuild `idx_wf_async_jobs_pending ON workflow.workflow_async_jobs (available_at, created_at) WHERE status = 'pending'`
  - `idx_wf_async_jobs_dispatched ON workflow.workflow_async_jobs (next_poll_at, dispatched_at) WHERE status = 'dispatched'`
  - `idx_wf_async_jobs_instance ON workflow.workflow_async_jobs (instance_id, created_at DESC)`

### 2.2 Public Read-Only Projection (`api.v1_workflow_async_jobs`)

Expose a safe operational view for `WorkflowInstanceViewer` (following `0023`/`0030`'s `security_invoker = true` pattern and column-level grants):

- **Included columns**: `id`, `instance_id`, `spiff_task_id`, `bpmn_element_id`, `has_service_task_implementation`, `action_key`, `dispatch_mode`, `status`, `attempts`, `max_attempts`, `available_at`, `external_provider`, `external_run_id`, `external_logs_url`, `last_error`, `created_at`, `dispatched_at`, `completed_at`.
- **Explicitly excluded**: `input_payload` (may carry resolved template parameters) and `callback_token_hash` (strictly omitted from `GRANT SELECT`).
- **RLS**: Enable SELECT policy matching `wf_instances_select_policy` (`pg_has_role(omc_core.current_caller_role(), 'studio_anon', 'MEMBER')`) with column-level `GRANT SELECT (...)` on `workflow.workflow_async_jobs` and `GRANT SELECT` on `api.v1_workflow_async_jobs` to `studio_anon, studio_artist, studio_director, studio_admin`.

---

## 3. Connector Mapping, Dispatch & Callback Protocol (`apps/workflow-engine/`)

### 3.1 `action_key` → Windmill Script Path Convention

All Realm-callable connectors live under a single dedicated Windmill folder (`WINDMILL_CONNECTOR_ROOT`, default `f/connectors`):

| BPMN `has_service_task_implementation` | Example `action_key`        | Windmill Script Path                     | Default `dispatch_mode` | Typical Worker Tag           |
| :----------------------------------- | :-------------------------- | :--------------------------------------- | :---------------------- | :--------------------------- |
| `external_worker`                    | `dcc.inspect_avatar_mesh`   | `f/connectors/dcc/inspect_avatar_mesh`   | `async`                 | `dcc-blender` / `gpu-qc`     |
| `external_worker`                    | `dcc.render_usd_turntable`  | `f/connectors/dcc/render_usd_turntable`  | `async`                 | `dcc-houdini` / `gpu-render` |
| `external_worker`                    | `p4.submit_asset_changelist`| `f/connectors/p4/submit_asset_changelist`| `async`                 | `p4-bridge`                  |
| `shell`                              | `rez.lock_shot_env`         | `f/connectors/rez/lock_shot_env`         | `async`                 | `rez-linux`                  |
| `ai_agent`                           | `qc.vision_check_turntable` | `f/connectors/qc/vision_check_turntable` | `async`                 | `default`                    |
| `http`                               | `ayon.fetch_entity_meta`    | `f/connectors/ayon/fetch_entity_meta`    | `async`                 | `default`                    |
| `send_event`                         | `notify.pipeline_alert`     | `f/connectors/notify/pipeline_alert`     | `async`                 | `default`                    |

- **Path Resolution Rule**: `f"{WINDMILL_CONNECTOR_ROOT}/{action_key.replace('.', '/')}"` with strict character allowlist (`^[a-z0-9_]+(\.[a-z0-9_]+)*$`) to prevent path traversal.
- **Override Order**: Local registered handlers in `ConnectorRegistry` (when `CONNECTOR_BACKEND=local` or explicit test override) take precedence; when `CONNECTOR_BACKEND=windmill`, unmapped keys route through `WindmillDispatcher`.

### 3.2 Outbound Dispatch Mechanics

1. **Sync Dispatch (`dispatch_mode = 'sync'`)**:
   - `POST {WINDMILL_BASE_URL}/api/w/{WINDMILL_WORKSPACE}/jobs/run_wait_result/p/{script_path}`
   - Header: `Authorization: Bearer {WINDMILL_TOKEN}`
   - Timeout: `WINDMILL_SYNC_TIMEOUT_SEC` (default `30s`).
   - Result is written directly to `workflow_events_outbox` (`service_job_completed`) using existing Phase C logic in `workers.py`.
2. **Async Dispatch (`dispatch_mode = 'async'`)**:
   - Before calling Windmill, generate a 32-byte random `callback_token` (`secrets.token_urlsafe(32)`) and store `sha256(callback_token)` in `callback_token_hash`.
   - `POST {WINDMILL_BASE_URL}/api/w/{WINDMILL_WORKSPACE}/jobs/run/p/{script_path}` with body:

     ```json
     {
       "...resolved_input_payload": "...",
       "_realm_ctx": {
         "job_id": "<workflow_async_jobs.id>",
         "instance_id": "<workflow_instances.id>",
         "spiff_task_id": "<spiff_task_id>",
         "bpmn_element_id": "<bpmn_element_id>",
         "callback_url": "http://workflow-engine:8090/internal/jobs/<job_id>/callback",
         "callback_token": "<ephemeral_token>"
       }
     }
     ```
   - Windmill immediately returns the `external_run_id` (UUID string).
   - Short Phase-C transaction updates `workflow_async_jobs`:
     `status = 'dispatched'`, `external_provider = 'windmill'`, `external_run_id = <uuid>`, `external_logs_url = ...`, `dispatched_at = now()`, `next_poll_at = now() + interval '15 seconds'`, `leased_until = NULL`.

### 3.3 Callback Endpoint (`POST /internal/jobs/{job_id}/callback`)

Added to `apps/workflow-engine/src/workflow_engine/app.py`:

- **Auth**: Requires `Authorization: Bearer <callback_token>` matching `sha256(token) == workflow_async_jobs.callback_token_hash` (constant-time `hmac.compare_digest`). Rejects invalid/missing tokens with `401`.
- **Payload**:

  ```json
  {
    "status": "completed",
    "output_data": {
      "inspect_summary": { "vertex_count": 12500, "watertight": true },
      "inspect_report_uri": "r2://realm/media/qc/mesh_report_123.json"
    },
    "error": null,
    "fault_name": null
  }
  ```
- **Guardrails & Transactional Semantics**:
  1. Reject `output_data` exceeding `64 KiB` serialized JSON (`413 Payload Too Large` → forces connector author to offload large artifacts to R2).
  2. Acquire row lock on `workflow_async_jobs WHERE id = $1 FOR UPDATE` (NEVER locking `workflow_instances` in this transaction).
  3. If `status` is already in `('completed', 'failed', 'cancelled')`: return `200 {"status": "already_terminal"}`.
  4. If callback `status == 'completed'`: mark job `completed`, clear `callback_token_hash`, insert `service_job_completed` into `workflow_events_outbox`, emit `pg_notify('workflow_events', instance_id)`, commit.
  5. If callback `status == 'failed'`:
     - If `attempts < max_attempts` and failure is retryable: reset `status = 'pending'`, increment/preserve `attempts`, record `last_error`, clear `external_run_id` & `callback_token_hash` so `process_async_jobs_once` re-dispatches.
     - Else: mark job `failed`, clear `callback_token_hash`, insert `service_job_failed` (`fault_name` default `"ServiceJobError"`) into `workflow_events_outbox`, emit `pg_notify`, commit.

### 3.4 Reconciliation Worker (`reconcile_dispatched_jobs_once`)

Testable single-tick entrypoint in `apps/workflow-engine/src/workflow_engine/workers.py`:

- **Phase A**: Select up to `limit` rows from `workflow.workflow_async_jobs` where `status = 'dispatched'` and `next_poll_at <= now()` (`FOR UPDATE SKIP LOCKED`), bump `next_poll_at` with exponential backoff (`15s → 30s → 60s → 120s` cap), commit immediately.
- **Phase B (Outside DB Tx)**: Query Windmill `GET /api/w/{ws}/jobs_u/completed/get_result_maybe/{external_run_id}` (and `GET /api/w/{ws}/jobs_u/get/{external_run_id}` for failure/cancellation state).
- **Phase C**:
  - Still running & within `max_dispatched_duration` (default `4h`, configurable per job): no-op (wait for callback or next poll).
  - Windmill reports `completed` / `failed` / `cancelled`: apply the exact same terminal/retry outbox transition as `POST /internal/jobs/{job_id}/callback` (idempotent guard handles race with late callback).
  - Exceeded `max_dispatched_duration`: attempt Windmill cancel (`POST /api/w/{ws}/jobs_u/queue/cancel/{external_run_id}`) and fail/retry the job with `last_error = "external_job_timeout"`.

### 3.5 Connector Catalog Discovery (`GET /internal/connectors`)

Added to `apps/workflow-engine/src/workflow_engine/app.py`:

- Calls Windmill `GET /api/w/{ws}/scripts/list?path_start={WINDMILL_CONNECTOR_ROOT}` (and fetches script metadata/schema via `GET /api/w/{ws}/scripts/get/p/{path}` when not included in list response), cached in-memory for `60s` (with `?refresh=1` bypass).
- Strips `_realm_ctx` from the exposed JSON Schema so BPMN authors only see business/pipeline parameters.
- Returns normalized catalog:

  ```json
  {
    "provider": "windmill",
    "connectors": [
      {
        "actionKey": "dcc.inspect_avatar_mesh",
        "scriptPath": "f/connectors/dcc/inspect_avatar_mesh",
        "summary": "Inspect Avatar Mesh (trimesh / headless Blender)",
        "description": "Validates watertightness, manifold edges, unit scale (1200-2000mm), and A-Pose.",
        "workerTag": "dcc-blender",
        "dispatchMode": "async",
        "inputSchema": {
          "type": "object",
          "properties": {
            "asset_uri": { "type": "string", "description": "ayon+entity:// or r2:// URI" },
            "tolerance_mm": { "type": "number", "default": 5.0 }
          },
          "required": ["asset_uri"]
        }
      }
    ]
  }
  ```
- When `CONNECTOR_BACKEND=local` or Windmill is unreachable, returns `{ "provider": "local", "degraded": true, "connectors": [...] }` from registered local handlers so the BPMN modeler never breaks.

---

## 4. Windmill CE Worker Topology & GitOps Workflow

### 4.1 Layer-2 Container Worker Topology (Windmill CE)

Windmill CE runs Linux/Docker `MODE=worker` containers in k3s or local Docker Compose (`--profile windmill`) against its isolated `windmill-db`:

| Worker Tag | Host Environment | Typical Installed Tools | Example Layer-2 Connectors |
| :--------- | :--------------- | :---------------------- | :------------------------- |
| `default`  | k3s / Docker (`windmill-worker`) | Python (`uv`), Bun, `httpx`, `boto3` | `dcc.inspect_avatar_mesh`, `notify.pipeline_alert`, `qc.vision_check_turntable` |

> **Layer-3 Deferral Note**: Native Windows/macOS host DCC execution (Blender/Houdini/MD GUI/GPU & local Perforce `p4d` workspaces) is deferred. Because Windmill `MODE=agent` and `windmill-ee.exe` require Windmill EE, future Layer-3 host workers will use a pure HTTP Camunda External Task Worker pattern (`external_provider`), never Windmill EE.

### 4.2 Windmill Resources & Secrets

- Windmill Resources store encrypted studio credentials (`r2_credentials`, `p4_credentials`, `realm_service_token`, `llm_api_key`); connector scripts declare typed resource parameters (`wmill.get_resource("f/resources/...")`) instead of embedding secrets in BPMN XML.

### 4.3 Git-as-SSOT for Connector Scripts (`connectors/windmill/`)

- All Layer-2 connector scripts live in `connectors/windmill/f/connectors/` (Python `.py` + `.script.yaml` metadata containing `summary`, `description`, `tag`).
- Changes go through standard PR review and Forgejo CI (`wmill sync push`), preventing unversioned UI-only drift.

---

## 5. Inbound Pipeline Events (Windmill → Realm BPMN)

External studio pipeline events (AYON publish hooks, R2 upload notifications, render farm job completion) enter Windmill first for payload normalization/filtering, then drive Realm BPMN via `apps/api`:

1. **Service-Token Auth Path (`apps/api/src/routes/workflows.ts`)**:
   - Add optional `WORKFLOW_SERVICE_TOKEN` in `apps/api/src/config.ts`.
   - Allow `Authorization: Bearer <WORKFLOW_SERVICE_TOKEN>` on `POST /ext/workflows/instances` and `POST /ext/workflows/instances/:id/signal` (constant-time compare).
   - **Security Invariant Preserved**: Server-side forces `started_by = "service:windmill"` (never trusting client-supplied `started_by`).
2. **Primary Inbound Flows**:
   - **Auto-start QC workflow**: AYON publish webhook → Windmill resolves `subject_entity_id` → `POST /ext/workflows/instances` (starts `md_avatar_autofit` or `asset_qc_v1` bound to that OMC Asset).
   - **Wake waiting BPMN node**: Render farm completion webhook → Windmill → `POST /ext/workflows/instances/:id/signal` (advances a waiting `bpmn:ReceiveTask` or `IntermediateCatchEvent`).

---

## 6. Frontend Modeler & Instance Viewer (`apps/api` + `apps/web`)

Follow `apps/web` layering (`ui -> domain -> features -> pages`, verified by `pnpm --filter @realm/web check:layers`):

1. **API Proxy (`apps/api/src/routes/workflows.ts`)**:
   - Add `GET /ext/workflows/connectors` (authenticated users) proxying to `${workflowEngineUrl}/internal/connectors`.
2. **`BpmnPropertiesPanel.tsx` (`ServiceTask` Upgrade)**:
   - Fetch connector catalog via React Query / domain client hook (`useWorkflowConnectors()`).
   - Replace free-text `actionKey` `<Input>` with searchable `<Select>` (grouped by prefix, showing `workerTag` + `dispatchMode` tags), while keeping a "Custom action key" fallback when `degraded === true` or an unlisted key is already present in legacy XML.
   - When an `actionKey` has an `inputSchema`, render a **Form Mode / Raw JSON Mode** toggle for `<lynmio:PayloadTemplate>`:
     - Form Mode renders Ant Design inputs per schema property (supporting `{{ asset.usdPath }}` Jinja/template strings in string/number fields).
     - Both modes serialize identically into `<lynmio:PayloadTemplate>` JSON (zero BPMN XML schema breakage).
3. **`WorkflowInstanceViewer.tsx` (Live DCC Job Observability)**:
   - Query `api.v1_workflow_async_jobs` for the active `instanceId`.
   - Render status badge (`pending` / `dispatched` / `completed` / `failed`) on corresponding `ServiceTask` nodes and show a compact side/drawer row with `attempts/max_attempts`, `last_error`, and a clickable **"Open Windmill Logs"** link (`external_logs_url`).

---

## 7. Locked Architecture Decisions (Approved 2026-12-15)

| #   | Decision Area            | Locked Resolution                                                                                                                                                              |
| :-- | :----------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **File Storage**         | Official 3D production assets use **Perforce (`p4d`)** (Realm stores `p4://...` path & Changelist). **R2** is optional for web previews (MP4/screenshots/QC reports). P4/R2 credentials are managed as encrypted Windmill Resources. |
| 2   | **Local vs Prod Env**    | Local dev uses an optional `docker-compose` profile (`--profile windmill`) with an isolated `windmill-db` Postgres container. Production deployment & Casdoor SSO live in `k8s-gitops`. |
| 3   | **Script Directory**     | Flat by business domain under `f/connectors/` (`f/connectors/dcc/...`, `f/connectors/p4/...`, `f/connectors/qc/...`).                                                          |
| 4   | **Dispatch Mode**        | `workflow-engine` owns the state machine; Windmill dispatch defaults uniformly to **`async`** (downstream script metadata cannot override engine control).                     |
| 5   | **Result Collection**    | Uniform **Camunda 3-state semantics** (`completed` / `failed` technical retry / `bpmn_error` business non-compliance triggering error boundary events). Generic Windmill Wrapper Flow is **deferred**; Wave 1–2 close the loop via Pull reconciliation (`reconcile_dispatched_jobs_once`), with `callback_token_hash` & callback endpoint reserved as optional enhancement. |
| 6   | **Retry Backoff**        | Add `available_at timestamptz NOT NULL DEFAULT now()` on `workflow.workflow_async_jobs` to support exponential backoff (`10s → 30s → 90s`).                                     |
| 7   | **Baseline Alignment**   | Migration `0031_windmill_connector_runtime.sql`; table `workflow.workflow_async_jobs`; column `has_service_task_implementation`.                                               |

---

## 8. Phased Implementation Waves (Spike-First)

### Wave 0 — Windmill Local Spike & End-to-End Handshake

- Add optional `windmill` profile to local `docker-compose.yml` (separate `windmill-db` Postgres container; disabled by default so `pnpm verify` stays fast).
- Verify against a live local Windmill instance:
  1. `POST /api/w/{ws}/jobs/run/p/f/connectors/dcc/inspect_avatar_mesh` returns `external_run_id` and executes on a tagged worker.
  2. `GET /api/w/{ws}/scripts/list` + `get/p/{path}` returns usable JSON Schema (`schema`) for React form generation.
  3. Pull reconciliation (`reconcile_dispatched_jobs_once()`) advances `md_avatar_autofit.bpmn` from `Service_AutoInspectMesh` to `User_CheckGeometryIssues` (and optional callback remains supported).
  4. Forced worker crash (timeout/failure) is recovered cleanly by `reconcile_dispatched_jobs_once()`.

### Wave 1 — DB Migration `0031` & pgTAP Tests

- Author `db/migrations/0031_windmill_connector_runtime.sql` (rename `service_connector_type` → `has_service_task_implementation`, add `'dispatched'` status, `available_at` & dispatch/reconciliation columns, partial indexes, `api.v1_workflow_async_jobs` view + RLS/column-level grants).
- Add pgTAP assertions in `db/tests/10_workflow_outbox_and_rls.sql` (verifying `callback_token_hash` and `input_payload` are not exposed to studio roles, and `'dispatched'` + `available_at` defaults work).
- Gate: `pnpm db:migrate -- --target all && pnpm test:db`.

### Wave 2 — `apps/workflow-engine` Windmill Dispatcher, Callback & Reconciler

- Implement `windmill_client.py`, `WindmillDispatcher` in `connectors.py`, `POST /internal/jobs/{job_id}/callback`, `GET /internal/connectors`, and `reconcile_dispatched_jobs_once` in `workers.py`.
- Pytest integration suite against `realm_test` (using mocked HTTP transport + zero live Windmill dependency):
  - Async dispatch → `dispatched` state → valid callback → outbox `service_job_completed` → BPMN advances.
  - Invalid/replayed callback → `401` / idempotent `200` no-op.
  - Oversized `output_data` (> 64 KiB) → `413`.
  - Missing callback (simulated DCC crash) → `reconcile_dispatched_jobs_once()` recovers both `completed` and `failed` jobs.
  - Retry exhaustion (`attempts == max_attempts`) → `service_job_failed` outbox event.

### Wave 3 — Hono Proxy, Studio Connectors & React Modeler UI (`apps/api` + `apps/web`)

- Add `GET /ext/workflows/connectors` and optional `WORKFLOW_SERVICE_TOKEN` inbound support in `apps/api/src/routes/workflows.ts` + tests in `apps/api/test/workflows.test.ts`.
- Re-export GraphQL schema (`api.v1_workflow_async_jobs`) and run `pnpm --filter @realm/web codegen`.
- Upgrade `BpmnPropertiesPanel.tsx` (connector `<Select>` + Schema Form/JSON toggle) and `WorkflowInstanceViewer.tsx` (job status badges + Windmill log links).
- Commit real `connectors/windmill/f/connectors/dcc/inspect_avatar_mesh.py` + `f/lib/realm_callback.py`.
- Mandatory Gate: `pnpm db:migrate && pnpm test:db && pnpm --filter @realm/web check:layers && pnpm --filter @realm/web test && pnpm verify`.
