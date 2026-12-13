-- migrate:up
-- Phase 4B-1: WS-HumanTask 1.1 SSOT Transition Rules Engine, Read-Only API View,
-- and Storage-Layer Bypass Guard Trigger.
-- Strictly extends workflow.task_transition_rules (zero UI/placement columns).

-- ============================================================================
-- 1. Extend workflow.task_transition_rules with pure workflow semantics
-- ============================================================================
ALTER TABLE workflow.task_transition_rules
  ALTER COLUMN to_status_iri DROP NOT NULL;

ALTER TABLE workflow.task_transition_rules
  ADD COLUMN IF NOT EXISTS allowed_roles text[] NOT NULL DEFAULT ARRAY['business_admin']::text[],
  ADD COLUMN IF NOT EXISTS target_resolver text NOT NULL DEFAULT 'static',
  ADD COLUMN IF NOT EXISTS requires_payload boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payload_schema_hint text,
  ADD COLUMN IF NOT EXISTS cascades_subtasks text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS emits_workflow_event boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS spec_ref text NOT NULL DEFAULT 'WS-HT 1.1';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ttr_target_resolver') THEN
    ALTER TABLE workflow.task_transition_rules
      ADD CONSTRAINT chk_ttr_target_resolver
        CHECK (target_resolver IN ('static', 'nominate_pool', 'review_decision', 'same_status'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ttr_static_to_status') THEN
    ALTER TABLE workflow.task_transition_rules
      ADD CONSTRAINT chk_ttr_static_to_status
        CHECK (target_resolver <> 'static' OR to_status_iri IS NOT NULL);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ttr_cascades_subtasks') THEN
    ALTER TABLE workflow.task_transition_rules
      ADD CONSTRAINT chk_ttr_cascades_subtasks
        CHECK (cascades_subtasks IN ('none', 'suspend', 'resume', 'exit', 'obsolete'));
  END IF;
END $$;

-- ============================================================================
-- 2. Seed / Upsert complete 12-state WS-HumanTask 1.1 transition rules
--    5 terminal states (completed, failed, error, exited, obsolete) have ZERO outgoing edges.
--    error is strictly actor_kind = 'system' (never exposed to human UI).
-- ============================================================================
INSERT INTO workflow.task_transition_rules (
  from_status_iri, to_status_iri, operation_code, actor_kind, requires_skipable,
  allowed_roles, target_resolver, requires_payload, payload_schema_hint,
  cascades_subtasks, emits_workflow_event, spec_ref
)
VALUES
  -- Created (Initial)
  ('https://lynmio.com/ontology/task_status_created', 'https://lynmio.com/ontology/task_status_ready', 'activate', 'human', false,
    ARRAY['business_admin'], 'static', false, NULL, 'none', false, 'WS-HT 1.1 §4.10.2'),
  ('https://lynmio.com/ontology/task_status_created', 'https://lynmio.com/ontology/task_status_ready', 'activate', 'system', false,
    ARRAY['system'], 'static', false, NULL, 'none', false, 'WS-HT 1.1 §4.10.2'),
  ('https://lynmio.com/ontology/task_status_created', NULL, 'nominate', 'human', false,
    ARRAY['business_admin'], 'nominate_pool', true, '{"potentialOwnerIds":"uuid[]"}', 'none', false, 'WS-HT 1.1 §4.10.2'),
  ('https://lynmio.com/ontology/task_status_created', 'https://lynmio.com/ontology/task_status_obsolete', 'skip', 'human', true,
    ARRAY['initiator', 'stakeholder', 'business_admin'], 'static', false, '{"reason":"string?"}', 'obsolete', true, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_created', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'human', false,
    ARRAY['business_admin'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_created', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false,
    ARRAY['system'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §8'),
  ('https://lynmio.com/ontology/task_status_created', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false,
    ARRAY['system'], 'static', true, '{"faultName":"string","faultData":"object?"}', 'exit', false, 'WS-HT 1.1 §8'),

  -- Ready
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_reserved', 'claim', 'human', false,
    ARRAY['potential_owner'], 'static', false, NULL, 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_in_progress', 'start', 'human', false,
    ARRAY['potential_owner'], 'static', false, NULL, 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_reserved', 'delegate', 'human', false,
    ARRAY['potential_owner', 'business_admin'], 'static', true, '{"actualOwnerId":"uuid"}', 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_ready', 'forward', 'human', false,
    ARRAY['potential_owner', 'business_admin'], 'same_status', true, '{"potentialOwnerIds":"uuid[]"}', 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_suspended_ready', 'suspend', 'human', false,
    ARRAY['potential_owner', 'business_admin'], 'static', false, NULL, 'suspend', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_suspended_ready', 'suspend_until', 'human', false,
    ARRAY['potential_owner', 'business_admin'], 'static', true, '{"until":"timestamptz"}', 'suspend', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_obsolete', 'skip', 'human', true,
    ARRAY['initiator', 'stakeholder', 'business_admin'], 'static', false, '{"reason":"string?"}', 'obsolete', true, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'human', false,
    ARRAY['business_admin'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false,
    ARRAY['system'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §8'),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false,
    ARRAY['system'], 'static', true, '{"faultName":"string","faultData":"object?"}', 'exit', false, 'WS-HT 1.1 §8'),

  -- Reserved
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_in_progress', 'start', 'human', false,
    ARRAY['actual_owner'], 'static', false, NULL, 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_ready', 'release', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'static', false, NULL, 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_reserved', 'delegate', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'same_status', true, '{"actualOwnerId":"uuid"}', 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_ready', 'forward', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'static', true, '{"potentialOwnerIds":"uuid[]"}', 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_suspended_reserved', 'suspend', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'static', false, NULL, 'suspend', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_suspended_reserved', 'suspend_until', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'static', true, '{"until":"timestamptz"}', 'suspend', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_obsolete', 'skip', 'human', true,
    ARRAY['initiator', 'stakeholder', 'business_admin'], 'static', false, '{"reason":"string?"}', 'obsolete', true, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'human', false,
    ARRAY['business_admin'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false,
    ARRAY['system'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §8'),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false,
    ARRAY['system'], 'static', true, '{"faultName":"string","faultData":"object?"}', 'exit', false, 'WS-HT 1.1 §8'),

  -- In Progress
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_reserved', 'stop', 'human', false,
    ARRAY['actual_owner'], 'static', false, NULL, 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_ready', 'release', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'static', false, NULL, 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_reserved', 'delegate', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'static', true, '{"actualOwnerId":"uuid"}', 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_ready', 'forward', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'static', true, '{"potentialOwnerIds":"uuid[]"}', 'none', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_suspended_in_progress', 'suspend', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'static', false, NULL, 'suspend', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_suspended_in_progress', 'suspend_until', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'static', true, '{"until":"timestamptz"}', 'suspend', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_completed', 'complete', 'human', false,
    ARRAY['actual_owner'], 'static', false, '{"outputData":"object?"}', 'exit', true, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_completed', 'complete_and_request_review', 'human', false,
    ARRAY['actual_owner'], 'static', false, '{"outputData":"object?","reviewerId":"uuid?","excludeMaker":"boolean?"}', 'exit', true, 'Lynmio Review Loop'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_completed', 'approve_review', 'human', false,
    ARRAY['actual_owner'], 'static', false, '{"comment":"string?"}', 'exit', true, 'Lynmio Review Loop'),
  ('https://lynmio.com/ontology/task_status_in_progress', NULL, 'reject_review', 'human', false,
    ARRAY['actual_owner'], 'review_decision', true, '{"comment":"string"}', 'exit', true, 'Lynmio Review Loop'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_failed', 'fail', 'human', false,
    ARRAY['actual_owner'], 'static', true, '{"faultName":"string","faultData":"object?"}', 'exit', true, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_obsolete', 'skip', 'human', true,
    ARRAY['initiator', 'stakeholder', 'business_admin'], 'static', false, '{"reason":"string?"}', 'obsolete', true, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'human', false,
    ARRAY['business_admin'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false,
    ARRAY['system'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §8'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false,
    ARRAY['system'], 'static', true, '{"faultName":"string","faultData":"object?"}', 'exit', false, 'WS-HT 1.1 §8'),

  -- Suspended -> Active
  ('https://lynmio.com/ontology/task_status_suspended_ready', 'https://lynmio.com/ontology/task_status_ready', 'resume', 'human', false,
    ARRAY['potential_owner', 'business_admin'], 'static', false, NULL, 'resume', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_suspended_ready', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'human', false,
    ARRAY['business_admin'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_suspended_ready', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false,
    ARRAY['system'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §8'),
  ('https://lynmio.com/ontology/task_status_suspended_ready', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false,
    ARRAY['system'], 'static', true, '{"faultName":"string","faultData":"object?"}', 'exit', false, 'WS-HT 1.1 §8'),

  ('https://lynmio.com/ontology/task_status_suspended_reserved', 'https://lynmio.com/ontology/task_status_reserved', 'resume', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'static', false, NULL, 'resume', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_suspended_reserved', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'human', false,
    ARRAY['business_admin'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_suspended_reserved', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false,
    ARRAY['system'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §8'),
  ('https://lynmio.com/ontology/task_status_suspended_reserved', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false,
    ARRAY['system'], 'static', true, '{"faultName":"string","faultData":"object?"}', 'exit', false, 'WS-HT 1.1 §8'),

  ('https://lynmio.com/ontology/task_status_suspended_in_progress', 'https://lynmio.com/ontology/task_status_in_progress', 'resume', 'human', false,
    ARRAY['actual_owner', 'business_admin'], 'static', false, NULL, 'resume', false, 'WS-HT 1.1 §4.10.3'),
  ('https://lynmio.com/ontology/task_status_suspended_in_progress', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'human', false,
    ARRAY['business_admin'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §4.10.4'),
  ('https://lynmio.com/ontology/task_status_suspended_in_progress', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false,
    ARRAY['system'], 'static', false, '{"reason":"string?"}', 'exit', false, 'WS-HT 1.1 §8'),
  ('https://lynmio.com/ontology/task_status_suspended_in_progress', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false,
    ARRAY['system'], 'static', true, '{"faultName":"string","faultData":"object?"}', 'exit', false, 'WS-HT 1.1 §8')
ON CONFLICT (from_status_iri, operation_code, actor_kind) DO UPDATE SET
  to_status_iri = EXCLUDED.to_status_iri,
  requires_skipable = EXCLUDED.requires_skipable,
  allowed_roles = EXCLUDED.allowed_roles,
  target_resolver = EXCLUDED.target_resolver,
  requires_payload = EXCLUDED.requires_payload,
  payload_schema_hint = EXCLUDED.payload_schema_hint,
  cascades_subtasks = EXCLUDED.cascades_subtasks,
  emits_workflow_event = EXCLUDED.emits_workflow_event,
  spec_ref = EXCLUDED.spec_ref;

-- ============================================================================
-- 3. Expose read-only view api.v1_task_transition_rules
-- ============================================================================
CREATE OR REPLACE VIEW api.v1_task_transition_rules
WITH (security_invoker = true) AS
SELECT
  r.from_status_iri,
  COALESCE(fs.notation, replace(r.from_status_iri, 'https://lynmio.com/ontology/task_status_', '')) AS from_status,
  r.to_status_iri,
  CASE
    WHEN r.to_status_iri IS NULL THEN NULL
    ELSE COALESCE(ts.notation, replace(r.to_status_iri, 'https://lynmio.com/ontology/task_status_', ''))
  END AS to_status,
  r.operation_code,
  r.actor_kind,
  r.requires_skipable,
  r.allowed_roles,
  r.target_resolver,
  r.requires_payload,
  r.payload_schema_hint,
  r.cascades_subtasks,
  r.emits_workflow_event,
  r.spec_ref
FROM workflow.task_transition_rules r
LEFT JOIN omc_meta.skos_concepts fs ON fs.concept_iri = r.from_status_iri
LEFT JOIN omc_meta.skos_concepts ts ON ts.concept_iri = r.to_status_iri;

GRANT SELECT ON api.v1_task_transition_rules
  TO studio_artist, studio_director, studio_admin;

-- ============================================================================
-- 4. Storage-layer bypass guard trigger
--    Blocks direct SQL status / has_task_status mutations on tasks unless
--    realm.ht_transition_guard = 'ok' is set transaction-locally by SSOT engine.
-- ============================================================================
CREATE OR REPLACE FUNCTION omc_core.trg_guard_task_status_transition()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_TABLE_NAME = 'entities' THEN
    IF NEW.entity_kind = 'task' AND NEW.status IS DISTINCT FROM OLD.status THEN
      IF current_setting('realm.ht_transition_guard', true) IS DISTINCT FROM 'ok' THEN
        RAISE EXCEPTION 'Direct SQL update of task status is prohibited; use WS-HumanTask SSOT transition RPCs or ht_system_exit_task'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'tasks' THEN
    IF NEW.has_task_status IS DISTINCT FROM OLD.has_task_status THEN
      IF current_setting('realm.ht_transition_guard', true) IS DISTINCT FROM 'ok' THEN
        RAISE EXCEPTION 'Direct SQL update of tasks.has_task_status is prohibited; use WS-HumanTask SSOT transition RPCs or ht_system_exit_task'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_entities_guard_task_status ON omc_core.entities;
CREATE TRIGGER trg_entities_guard_task_status
  BEFORE UPDATE OF status ON omc_core.entities
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_guard_task_status_transition();

DROP TRIGGER IF EXISTS trg_tasks_guard_has_task_status ON omc_core.tasks;
CREATE TRIGGER trg_tasks_guard_has_task_status
  BEFORE UPDATE OF has_task_status ON omc_core.tasks
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_guard_task_status_transition();

-- migrate:down
DROP TRIGGER IF EXISTS trg_tasks_guard_has_task_status ON omc_core.tasks;
DROP TRIGGER IF EXISTS trg_entities_guard_task_status ON omc_core.entities;
DROP FUNCTION IF EXISTS omc_core.trg_guard_task_status_transition();
DROP VIEW IF EXISTS api.v1_task_transition_rules;
