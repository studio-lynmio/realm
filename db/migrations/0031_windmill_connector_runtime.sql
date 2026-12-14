-- migrate:up

-- 1. Align workflow.workflow_async_jobs with Method B ontology column naming
ALTER TABLE workflow.workflow_async_jobs
  RENAME COLUMN service_connector_type TO has_service_task_implementation;

-- 2. Expand status CHECK constraint to include 'dispatched'
DO $$
DECLARE
  v_conname text;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'workflow'
      AND t.relname = 'workflow_async_jobs'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE workflow.workflow_async_jobs DROP CONSTRAINT %I', v_conname);
  END LOOP;
END;
$$;

ALTER TABLE workflow.workflow_async_jobs
  ADD CONSTRAINT chk_wf_async_jobs_status
  CHECK (status IN ('pending', 'running', 'dispatched', 'completed', 'failed', 'cancelled'));

-- 3. Add Windmill async dispatch, retry backoff, and reconciliation columns
ALTER TABLE workflow.workflow_async_jobs
  ADD COLUMN dispatch_mode text NOT NULL DEFAULT 'async'
    CHECK (dispatch_mode IN ('sync', 'async')),
  ADD COLUMN available_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN external_provider text NULL,
  ADD COLUMN external_run_id text NULL,
  ADD COLUMN external_logs_url text NULL,
  ADD COLUMN callback_token_hash text NULL,
  ADD COLUMN dispatched_at timestamptz NULL,
  ADD COLUMN next_poll_at timestamptz NULL;

-- 4. Upgrade indexes for backoff-aware pending pickup, dispatched polling, and instance lookup
DROP INDEX IF EXISTS workflow.idx_wf_async_jobs_pending;

CREATE INDEX idx_wf_async_jobs_pending
  ON workflow.workflow_async_jobs (available_at, created_at)
  WHERE status = 'pending';

CREATE INDEX idx_wf_async_jobs_dispatched
  ON workflow.workflow_async_jobs (next_poll_at, dispatched_at)
  WHERE status = 'dispatched';

CREATE INDEX idx_wf_async_jobs_instance
  ON workflow.workflow_async_jobs (instance_id, created_at DESC);

-- 5. Safe read-only projection & column-level RLS/grants (excluding input_payload & callback_token_hash)
DROP POLICY IF EXISTS wf_async_jobs_select_policy ON workflow.workflow_async_jobs;

CREATE POLICY wf_async_jobs_select_policy
  ON workflow.workflow_async_jobs
  FOR SELECT
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_anon', 'MEMBER'));

REVOKE ALL ON workflow.workflow_async_jobs
  FROM PUBLIC, studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  id,
  instance_id,
  spiff_task_id,
  bpmn_element_id,
  has_service_task_implementation,
  action_key,
  dispatch_mode,
  status,
  attempts,
  max_attempts,
  available_at,
  external_provider,
  external_run_id,
  external_logs_url,
  last_error,
  created_at,
  dispatched_at,
  completed_at
) ON workflow.workflow_async_jobs
  TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_workflow_async_jobs
WITH (security_invoker = true) AS
SELECT
  id,
  instance_id,
  spiff_task_id,
  bpmn_element_id,
  has_service_task_implementation,
  action_key,
  dispatch_mode,
  status,
  attempts,
  max_attempts,
  available_at,
  external_provider,
  external_run_id,
  external_logs_url,
  last_error,
  created_at,
  dispatched_at,
  completed_at
FROM workflow.workflow_async_jobs;

COMMENT ON VIEW api.v1_workflow_async_jobs
  IS E'@primaryKey id\n@behavior -insert -update -delete';

GRANT SELECT ON api.v1_workflow_async_jobs
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- migrate:down

DROP VIEW IF EXISTS api.v1_workflow_async_jobs;

REVOKE ALL ON workflow.workflow_async_jobs
  FROM studio_anon, studio_artist, studio_director, studio_admin;

DROP POLICY IF EXISTS wf_async_jobs_select_policy ON workflow.workflow_async_jobs;

DROP INDEX IF EXISTS workflow.idx_wf_async_jobs_instance;
DROP INDEX IF EXISTS workflow.idx_wf_async_jobs_dispatched;
DROP INDEX IF EXISTS workflow.idx_wf_async_jobs_pending;

CREATE INDEX idx_wf_async_jobs_pending
  ON workflow.workflow_async_jobs (created_at)
  WHERE status = 'pending';

ALTER TABLE workflow.workflow_async_jobs
  DROP COLUMN IF EXISTS next_poll_at,
  DROP COLUMN IF EXISTS dispatched_at,
  DROP COLUMN IF EXISTS callback_token_hash,
  DROP COLUMN IF EXISTS external_logs_url,
  DROP COLUMN IF EXISTS external_run_id,
  DROP COLUMN IF EXISTS external_provider,
  DROP COLUMN IF EXISTS available_at,
  DROP COLUMN IF EXISTS dispatch_mode;

ALTER TABLE workflow.workflow_async_jobs
  DROP CONSTRAINT IF EXISTS chk_wf_async_jobs_status;

ALTER TABLE workflow.workflow_async_jobs
  ADD CONSTRAINT workflow_async_jobs_status_check
  CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled'));

ALTER TABLE workflow.workflow_async_jobs
  RENAME COLUMN has_service_task_implementation TO service_connector_type;
