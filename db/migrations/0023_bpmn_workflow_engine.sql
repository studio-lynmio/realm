-- migrate:up

-- ============================================================================
-- Spec 011 Wave 1: BPMN 2.0 Workflow Engine Schema & Transactional Outbox
-- ============================================================================

-- 1. Workflow Definitions
CREATE TABLE omc_core.workflow_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL,
  version integer NOT NULL,
  name text NOT NULL,
  description text NULL,
  bpmn_xml text NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_workflow_definitions_key_version UNIQUE (key, version)
);

CREATE INDEX idx_wf_definitions_key_status ON omc_core.workflow_definitions (key, status);

-- 2. Workflow Instances
CREATE TABLE omc_core.workflow_instances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL REFERENCES omc_core.workflow_definitions(id),
  context_id uuid NULL REFERENCES omc_core.entities(id),
  subject_entity_id uuid NULL REFERENCES omc_core.entities(id),
  status text NOT NULL CHECK (status IN ('running', 'waiting', 'completed', 'failed', 'cancelled')),
  state_json jsonb NOT NULL,
  execution_summary jsonb NOT NULL DEFAULT '{"completedElementIds":[],"activeElementIds":[],"waitingElementIds":[],"erroredElementIds":[],"loopCounts":{"geometry":0,"pose":0}}'::jsonb,
  error_detail jsonb NULL,
  lock_version bigint NOT NULL DEFAULT 1,
  started_by text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL
);

CREATE INDEX idx_wf_instances_context ON omc_core.workflow_instances (context_id);
CREATE INDEX idx_wf_instances_subject ON omc_core.workflow_instances (subject_entity_id);
CREATE INDEX idx_wf_instances_status ON omc_core.workflow_instances (status);

-- 3. Workflow Task Bindings
CREATE TABLE omc_core.workflow_task_bindings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id uuid NOT NULL REFERENCES omc_core.workflow_instances(id) ON DELETE CASCADE,
  spiff_task_id uuid NOT NULL,
  bpmn_element_id text NOT NULL,
  realm_task_id uuid NOT NULL REFERENCES omc_core.tasks(entity_id) ON DELETE CASCADE,
  form_schema jsonb NULL,
  binding_status text NOT NULL DEFAULT 'active' CHECK (binding_status IN ('active', 'completed', 'failed', 'skipped', 'cancelled')),
  CONSTRAINT uq_wf_task_bindings_instance_spiff UNIQUE (instance_id, spiff_task_id),
  CONSTRAINT uq_wf_task_bindings_realm_task UNIQUE (realm_task_id)
);

CREATE INDEX idx_wf_task_bindings_instance ON omc_core.workflow_task_bindings (instance_id);

-- 4. Workflow Timers
CREATE TABLE omc_core.workflow_timers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id uuid NOT NULL REFERENCES omc_core.workflow_instances(id) ON DELETE CASCADE,
  spiff_task_id uuid NOT NULL,
  bpmn_element_id text NOT NULL,
  fire_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'fired', 'cancelled')),
  leased_until timestamptz NULL,
  CONSTRAINT uq_wf_timers_instance_spiff UNIQUE (instance_id, spiff_task_id)
);

CREATE INDEX idx_wf_timers_due ON omc_core.workflow_timers (fire_at) WHERE status = 'pending';

-- 5. Workflow Events Outbox
CREATE TABLE omc_core.workflow_events_outbox (
  id bigserial PRIMARY KEY,
  instance_id uuid NOT NULL REFERENCES omc_core.workflow_instances(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('human_task_completed', 'human_task_failed', 'human_task_skipped', 'service_job_completed', 'service_job_failed', 'signal_received')),
  realm_task_id uuid NULL,
  spiff_task_id uuid NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'dead_letter')),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  leased_until timestamptz NULL,
  last_error text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz NULL
);

CREATE INDEX idx_wf_outbox_pending ON omc_core.workflow_events_outbox (available_at, id) WHERE status = 'pending';

-- 6. Workflow Async Jobs
CREATE TABLE omc_core.workflow_async_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id uuid NOT NULL REFERENCES omc_core.workflow_instances(id) ON DELETE CASCADE,
  spiff_task_id uuid NOT NULL,
  bpmn_element_id text NOT NULL,
  service_connector_type text NOT NULL CHECK (service_connector_type IN ('mail', 'http', 'shell', 'dmn_decision', 'case', 'send_event', 'external_worker', 'ai_agent', 'rag_vector', 'a2a_agent')),
  action_key text NOT NULL,
  input_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  leased_until timestamptz NULL,
  last_error text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL,
  CONSTRAINT uq_wf_async_jobs_instance_spiff UNIQUE (instance_id, spiff_task_id)
);

CREATE INDEX idx_wf_async_jobs_pending ON omc_core.workflow_async_jobs (created_at) WHERE status = 'pending';

-- ============================================================================
-- Row Level Security (RLS) & Grants
-- ============================================================================

-- Enable RLS on all 6 tables
ALTER TABLE omc_core.workflow_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.workflow_definitions FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.workflow_instances ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.workflow_instances FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.workflow_task_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.workflow_task_bindings FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.workflow_timers ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.workflow_timers FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.workflow_events_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.workflow_events_outbox FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.workflow_async_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.workflow_async_jobs FORCE ROW LEVEL SECURITY;

-- Read policies for public-facing workflow tables
CREATE POLICY wf_definitions_select_policy ON omc_core.workflow_definitions
  FOR SELECT USING (pg_has_role(omc_core.current_caller_role(), 'studio_anon', 'MEMBER'));

CREATE POLICY wf_instances_select_policy ON omc_core.workflow_instances
  FOR SELECT USING (pg_has_role(omc_core.current_caller_role(), 'studio_anon', 'MEMBER'));

CREATE POLICY wf_task_bindings_select_policy ON omc_core.workflow_task_bindings
  FOR SELECT USING (pg_has_role(omc_core.current_caller_role(), 'studio_anon', 'MEMBER'));

-- Table & column grants
GRANT SELECT ON omc_core.workflow_definitions TO studio_anon, studio_artist, studio_director, studio_admin;

-- Column-level GRANT SELECT on workflow_instances (Zero state_json leakage to studio roles)
GRANT SELECT (
  id, definition_id, context_id, subject_entity_id, status,
  execution_summary, error_detail, lock_version, started_by, started_at, completed_at
) ON omc_core.workflow_instances TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT ON omc_core.workflow_task_bindings TO studio_anon, studio_artist, studio_director, studio_admin;

-- Engine-private tables (workflow_timers, workflow_events_outbox, workflow_async_jobs)
-- have NO grants to studio roles (only db owner realm & SECURITY DEFINER RPCs have access).

-- ============================================================================
-- Public API Views (api)
-- ============================================================================

CREATE OR REPLACE VIEW api.v1_workflow_definitions
WITH (security_invoker = true)
AS
SELECT
  id,
  key,
  version,
  name,
  description,
  bpmn_xml,
  status,
  created_by,
  created_at,
  updated_at
FROM omc_core.workflow_definitions;

GRANT SELECT ON api.v1_workflow_definitions TO studio_anon, studio_artist, studio_director, studio_admin;

-- v1_workflow_instances explicitly omits state_json
CREATE OR REPLACE VIEW api.v1_workflow_instances
WITH (security_invoker = true)
AS
SELECT
  id,
  definition_id,
  context_id,
  subject_entity_id,
  status,
  execution_summary,
  error_detail,
  lock_version,
  started_by,
  started_at,
  completed_at
FROM omc_core.workflow_instances;

GRANT SELECT ON api.v1_workflow_instances TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_workflow_task_bindings
WITH (security_invoker = true)
AS
SELECT
  id,
  instance_id,
  spiff_task_id,
  bpmn_element_id,
  realm_task_id,
  form_schema,
  binding_status
FROM omc_core.workflow_task_bindings;

GRANT SELECT ON api.v1_workflow_task_bindings TO studio_anon, studio_artist, studio_director, studio_admin;

-- migrate:down

DROP VIEW IF EXISTS api.v1_workflow_task_bindings CASCADE;
DROP VIEW IF EXISTS api.v1_workflow_instances CASCADE;
DROP VIEW IF EXISTS api.v1_workflow_definitions CASCADE;

DROP TABLE IF EXISTS omc_core.workflow_async_jobs CASCADE;
DROP TABLE IF EXISTS omc_core.workflow_events_outbox CASCADE;
DROP TABLE IF EXISTS omc_core.workflow_timers CASCADE;
DROP TABLE IF EXISTS omc_core.workflow_task_bindings CASCADE;
DROP TABLE IF EXISTS omc_core.workflow_instances CASCADE;
DROP TABLE IF EXISTS omc_core.workflow_definitions CASCADE;
