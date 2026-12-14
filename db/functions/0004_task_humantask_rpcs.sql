-- ============================================================================
-- 0004_task_humantask_rpcs.sql
-- OASIS WS-HumanTask 1.1 SSOT Transition Engine & Zero-Camunda Review Loop RPCs
-- Normative Reference: OASIS WS-HumanTask 1.1 (§4.10, §7.1.1, §8) + ADR 002
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Internal Helpers for WS-HumanTask Role, Eligibility & Cascade Resolution
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION omc_core.task_status_to_iri(p_status text)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    (
      SELECT sc.concept_iri
      FROM omc_meta.skos_concepts sc
      WHERE sc.scheme_iri = 'https://lynmio.com/ontology/TaskStatusScheme'
        AND sc.notation = p_status
      LIMIT 1
    ),
    'https://lynmio.com/ontology/task_status_' || p_status
  );
$$;

CREATE OR REPLACE FUNCTION omc_core.ht_is_excluded_owner(
  p_task_id uuid,
  p_actor_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = omc_core, public, pg_temp
AS $$
BEGIN
  IF p_actor_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM omc_core.relationships r
    WHERE r.source_id = p_task_id
      AND r.target_id = p_actor_id
      AND r.predicate_iri = 'https://lynmio.com/ontology/excludedOwner'
  );
END;
$$;

CREATE OR REPLACE FUNCTION omc_core.ht_is_potential_owner(
  p_task_id uuid,
  p_actor_id uuid,
  p_role text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = omc_core, public, pg_temp
AS $$
DECLARE
  v_has_explicit_pool boolean;
BEGIN
  IF NOT pg_has_role(p_role, 'studio_artist', 'MEMBER') THEN
    RETURN false;
  END IF;

  IF omc_core.ht_is_excluded_owner(p_task_id, p_actor_id) THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM omc_core.relationships r
    WHERE r.source_id = p_task_id
      AND r.predicate_iri = 'https://lynmio.com/ontology/potentialOwner'
  ) INTO v_has_explicit_pool;

  IF NOT v_has_explicit_pool THEN
    RETURN true;
  END IF;

  IF p_actor_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM omc_core.relationships r
    WHERE r.source_id = p_task_id
      AND r.target_id = p_actor_id
      AND r.predicate_iri = 'https://lynmio.com/ontology/potentialOwner'
  );
END;
$$;

CREATE OR REPLACE FUNCTION omc_core.ht_is_business_admin(
  p_role text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = omc_core, public, pg_temp
AS $$
BEGIN
  RETURN pg_has_role(p_role, 'studio_director', 'MEMBER');
END;
$$;

CREATE OR REPLACE FUNCTION omc_core.ht_is_pipeline_coordinator(
  p_role text,
  p_actor_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = omc_core, public, pg_temp
AS $$
BEGIN
  IF pg_has_role(p_role, 'studio_director', 'MEMBER') THEN
    RETURN true;
  END IF;

  IF p_actor_id IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1
      FROM omc_core.participants p
      WHERE p.entity_id = p_actor_id
        AND p.participant_type = 'pipeline_tool'
        AND p.is_active = true
    );
  END IF;

  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION omc_core.ht_resolve_caller_roles(
  p_task_id uuid,
  p_actor_id uuid
)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_roles text[] := ARRAY[]::text[];
BEGIN
  SELECT * INTO v_e
  FROM omc_core.entities
  WHERE id = p_task_id AND entity_kind = 'task' AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN v_roles;
  END IF;

  SELECT * INTO v_t
  FROM omc_core.tasks
  WHERE entity_id = p_task_id;

  IF current_setting('realm.ht_actor_mode', true) = 'system' THEN
    v_roles := array_append(v_roles, 'system');
  END IF;

  IF omc_core.ht_is_business_admin(v_role) THEN
    v_roles := array_append(v_roles, 'business_admin');
  END IF;

  IF p_actor_id IS NOT NULL AND v_t.actual_owner_id = p_actor_id THEN
    v_roles := array_append(v_roles, 'actual_owner');
  END IF;

  IF p_actor_id IS NOT NULL AND omc_core.ht_is_potential_owner(p_task_id, p_actor_id, v_role) THEN
    v_roles := array_append(v_roles, 'potential_owner');
  END IF;

  IF (v_sub IS NOT NULL AND v_e.created_by = v_sub) OR (
    p_actor_id IS NOT NULL AND EXISTS (
      SELECT 1
      FROM omc_core.relationships r
      WHERE r.source_id = p_task_id
        AND r.target_id = p_actor_id
        AND r.predicate_iri = 'https://lynmio.com/ontology/initiator'
    )
  ) THEN
    v_roles := array_append(v_roles, 'initiator');
  END IF;

  IF p_actor_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM omc_core.relationships r
    WHERE r.source_id = p_task_id
      AND r.target_id = p_actor_id
      AND r.predicate_iri = 'https://lynmio.com/ontology/stakeholder'
  ) THEN
    v_roles := array_append(v_roles, 'stakeholder');
  END IF;

  RETURN v_roles;
END;
$$;

-- ----------------------------------------------------------------------------
-- 0.2 Recursive Subtask Cascade Helpers (RETURN integer count)
-- ----------------------------------------------------------------------------

DROP FUNCTION IF EXISTS omc_core.ht_cascade_exit_subtasks(uuid, uuid, text, text, text);

CREATE OR REPLACE FUNCTION omc_core.ht_cascade_exit_subtasks(
  p_parent_task_id uuid,
  p_actor_id uuid,
  p_actor_sub text,
  p_parent_operation text,
  p_reason text DEFAULT ''
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = omc_core, omc_meta, public, pg_temp
AS $$
DECLARE
  v_descendant_id uuid;
  v_desc_status text;
  v_count integer := 0;
  v_prev_guard text := COALESCE(current_setting('realm.ht_transition_guard', true), '');
BEGIN
  PERFORM set_config('realm.ht_transition_guard', 'ok', true);
  BEGIN

  FOR v_descendant_id, v_desc_status IN
    WITH RECURSIVE task_tree AS (
      SELECT r.source_id AS id, ARRAY[p_parent_task_id, r.source_id] AS path
      FROM omc_core.relationships r
      JOIN omc_core.entities child ON child.id = r.source_id
      WHERE r.target_id = p_parent_task_id
        AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
        AND child.entity_kind = 'task'
        AND child.deleted_at IS NULL

      UNION ALL

      SELECT r.source_id AS id, tt.path || r.source_id
      FROM omc_core.relationships r
      JOIN task_tree tt ON tt.id = r.target_id
      JOIN omc_core.entities child ON child.id = r.source_id
      WHERE r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
        AND child.entity_kind = 'task'
        AND child.deleted_at IS NULL
        AND NOT (r.source_id = ANY(tt.path))
    )
    SELECT t.entity_id, replace(t.has_task_status, 'https://lynmio.com/ontology/task_status_', '')
    FROM omc_core.tasks t
    JOIN task_tree tt ON tt.id = t.entity_id
    WHERE replace(t.has_task_status, 'https://lynmio.com/ontology/task_status_', '') NOT IN ('completed', 'failed', 'error', 'exited', 'obsolete')
    FOR UPDATE OF t
  LOOP
    UPDATE omc_core.tasks
    SET
      completed_at = now(),
      has_task_status = omc_core.task_status_to_iri('exited')
    WHERE entity_id = v_descendant_id;

    PERFORM omc_core.emit_workflow_task_event(v_descendant_id, 'cancelled', NULL, NULL);

    INSERT INTO omc_core.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
    )
    VALUES (
      'status_transition',
      v_descendant_id,
      p_actor_id,
      p_actor_sub,
      ARRAY[v_descendant_id, p_parent_task_id],
      jsonb_build_object(
        'entity_kind', 'task',
        'operation', 'cascade_exit',
        'propagated_from', p_parent_task_id,
        'parent_operation', p_parent_operation,
        'from_status', v_desc_status,
        'to_status', 'exited',
        'reason', COALESCE(p_reason, '')
      )
    );

    v_count := v_count + 1;
  END LOOP;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('realm.ht_transition_guard', v_prev_guard, true);
    RAISE;
  END;

  PERFORM set_config('realm.ht_transition_guard', v_prev_guard, true);
  RETURN v_count;
END;
$$;

DROP FUNCTION IF EXISTS omc_core.ht_cascade_suspend_subtasks(uuid, uuid, text, timestamptz);

CREATE OR REPLACE FUNCTION omc_core.ht_cascade_suspend_subtasks(
  p_parent_task_id uuid,
  p_actor_id uuid,
  p_actor_sub text,
  p_until timestamptz DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = omc_core, omc_meta, public, pg_temp
AS $$
DECLARE
  v_descendant_id uuid;
  v_desc_status text;
  v_new_status text;
  v_count integer := 0;
  v_prev_guard text := COALESCE(current_setting('realm.ht_transition_guard', true), '');
BEGIN
  PERFORM set_config('realm.ht_transition_guard', 'ok', true);
  BEGIN
    FOR v_descendant_id, v_desc_status IN
      WITH RECURSIVE task_tree AS (
        SELECT r.source_id AS id, ARRAY[p_parent_task_id, r.source_id] AS path
        FROM omc_core.relationships r
        JOIN omc_core.entities child ON child.id = r.source_id
        WHERE r.target_id = p_parent_task_id
          AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
          AND child.entity_kind = 'task'
          AND child.deleted_at IS NULL

        UNION ALL

        SELECT r.source_id AS id, tt.path || r.source_id
        FROM omc_core.relationships r
        JOIN task_tree tt ON tt.id = r.target_id
        JOIN omc_core.entities child ON child.id = r.source_id
        WHERE r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
          AND child.entity_kind = 'task'
          AND child.deleted_at IS NULL
          AND NOT (r.source_id = ANY(tt.path))
      )
      SELECT t.entity_id, replace(t.has_task_status, 'https://lynmio.com/ontology/task_status_', '')
      FROM omc_core.tasks t
      JOIN task_tree tt ON tt.id = t.entity_id
      WHERE replace(t.has_task_status, 'https://lynmio.com/ontology/task_status_', '') IN ('ready', 'reserved', 'in_progress')
    FOR UPDATE OF t
  LOOP
    IF v_desc_status = 'ready' THEN
      v_new_status := 'suspended_ready';
    ELSIF v_desc_status = 'reserved' THEN
      v_new_status := 'suspended_reserved';
    ELSIF v_desc_status = 'in_progress' THEN
      v_new_status := 'suspended_in_progress';
    ELSE
      CONTINUE;
    END IF;

    UPDATE omc_core.tasks
    SET
      suspend_until = p_until,
      has_task_status = omc_core.task_status_to_iri(v_new_status)
    WHERE entity_id = v_descendant_id;

    INSERT INTO omc_core.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
    )
    VALUES (
      'status_transition',
      v_descendant_id,
      p_actor_id,
      p_actor_sub,
      ARRAY[v_descendant_id, p_parent_task_id],
      jsonb_build_object(
        'entity_kind', 'task',
        'operation', 'cascade_suspend',
        'propagated_from', p_parent_task_id,
        'from_status', v_desc_status,
        'to_status', v_new_status,
        'suspend_until', p_until
      )
    );

    v_count := v_count + 1;
  END LOOP;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('realm.ht_transition_guard', v_prev_guard, true);
    RAISE;
  END;

  PERFORM set_config('realm.ht_transition_guard', v_prev_guard, true);
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION omc_core.ht_cascade_resume_subtasks(
  p_parent_task_id uuid,
  p_actor_id uuid,
  p_actor_sub text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = omc_core, omc_meta, public, pg_temp
AS $$
DECLARE
  v_descendant_id uuid;
  v_desc_status text;
  v_new_status text;
  v_count integer := 0;
  v_prev_guard text := COALESCE(current_setting('realm.ht_transition_guard', true), '');
BEGIN
  PERFORM set_config('realm.ht_transition_guard', 'ok', true);
  BEGIN
    FOR v_descendant_id, v_desc_status IN
      WITH RECURSIVE task_tree AS (
        SELECT r.source_id AS id, ARRAY[p_parent_task_id, r.source_id] AS path
        FROM omc_core.relationships r
        JOIN omc_core.entities child ON child.id = r.source_id
        WHERE r.target_id = p_parent_task_id
          AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
          AND child.entity_kind = 'task'
          AND child.deleted_at IS NULL

        UNION ALL

        SELECT r.source_id AS id, tt.path || r.source_id
        FROM omc_core.relationships r
        JOIN task_tree tt ON tt.id = r.target_id
        JOIN omc_core.entities child ON child.id = r.source_id
        WHERE r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
          AND child.entity_kind = 'task'
          AND child.deleted_at IS NULL
          AND NOT (r.source_id = ANY(tt.path))
      )
      SELECT t.entity_id, replace(t.has_task_status, 'https://lynmio.com/ontology/task_status_', '')
      FROM omc_core.tasks t
      JOIN task_tree tt ON tt.id = t.entity_id
      WHERE replace(t.has_task_status, 'https://lynmio.com/ontology/task_status_', '') IN ('suspended_ready', 'suspended_reserved', 'suspended_in_progress')
    FOR UPDATE OF t
  LOOP
    IF v_desc_status = 'suspended_ready' THEN
      v_new_status := 'ready';
    ELSIF v_desc_status = 'suspended_reserved' THEN
      v_new_status := 'reserved';
    ELSIF v_desc_status = 'suspended_in_progress' THEN
      v_new_status := 'in_progress';
    ELSE
      CONTINUE;
    END IF;

    UPDATE omc_core.tasks
    SET
      suspend_until = NULL,
      has_task_status = omc_core.task_status_to_iri(v_new_status)
    WHERE entity_id = v_descendant_id;

    INSERT INTO omc_core.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
    )
    VALUES (
      'status_transition',
      v_descendant_id,
      p_actor_id,
      p_actor_sub,
      ARRAY[v_descendant_id, p_parent_task_id],
      jsonb_build_object(
        'entity_kind', 'task',
        'operation', 'cascade_resume',
        'propagated_from', p_parent_task_id,
        'from_status', v_desc_status,
        'to_status', v_new_status
      )
    );

    v_count := v_count + 1;
  END LOOP;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('realm.ht_transition_guard', v_prev_guard, true);
    RAISE;
  END;

  PERFORM set_config('realm.ht_transition_guard', v_prev_guard, true);
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION omc_core.ht_cascade_obsolete_subtasks(
  p_parent_task_id uuid,
  p_actor_id uuid,
  p_actor_sub text,
  p_parent_operation text DEFAULT 'skip',
  p_reason text DEFAULT ''
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = omc_core, omc_meta, public, pg_temp
AS $$
DECLARE
  v_descendant_id uuid;
  v_desc_status text;
  v_count integer := 0;
  v_prev_guard text := COALESCE(current_setting('realm.ht_transition_guard', true), '');
BEGIN
  PERFORM set_config('realm.ht_transition_guard', 'ok', true);
  BEGIN

  FOR v_descendant_id, v_desc_status IN
    WITH RECURSIVE task_tree AS (
      SELECT r.source_id AS id, ARRAY[p_parent_task_id, r.source_id] AS path
      FROM omc_core.relationships r
      JOIN omc_core.entities child ON child.id = r.source_id
      WHERE r.target_id = p_parent_task_id
        AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
        AND child.entity_kind = 'task'
        AND child.deleted_at IS NULL

      UNION ALL

      SELECT r.source_id AS id, tt.path || r.source_id
      FROM omc_core.relationships r
      JOIN task_tree tt ON tt.id = r.target_id
      JOIN omc_core.entities child ON child.id = r.source_id
      WHERE r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
        AND child.entity_kind = 'task'
        AND child.deleted_at IS NULL
        AND NOT (r.source_id = ANY(tt.path))
    )
    SELECT t.entity_id, replace(t.has_task_status, 'https://lynmio.com/ontology/task_status_', '')
    FROM omc_core.tasks t
    JOIN task_tree tt ON tt.id = t.entity_id
    WHERE replace(t.has_task_status, 'https://lynmio.com/ontology/task_status_', '') NOT IN ('completed', 'failed', 'error', 'exited', 'obsolete')
    FOR UPDATE OF t
  LOOP
    UPDATE omc_core.tasks
    SET
      completed_at = now(),
      has_task_status = omc_core.task_status_to_iri('obsolete')
    WHERE entity_id = v_descendant_id;

    PERFORM omc_core.emit_workflow_task_event(v_descendant_id, 'cancelled', NULL, NULL);

    INSERT INTO omc_core.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
    )
    VALUES (
      'status_transition',
      v_descendant_id,
      p_actor_id,
      p_actor_sub,
      ARRAY[v_descendant_id, p_parent_task_id],
      jsonb_build_object(
        'entity_kind', 'task',
        'operation', 'cascade_obsolete',
        'propagated_from', p_parent_task_id,
        'parent_operation', p_parent_operation,
        'from_status', v_desc_status,
        'to_status', 'obsolete',
        'reason', COALESCE(p_reason, '')
      )
    );

    v_count := v_count + 1;
  END LOOP;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('realm.ht_transition_guard', v_prev_guard, true);
    RAISE;
  END;

  PERFORM set_config('realm.ht_transition_guard', v_prev_guard, true);
  RETURN v_count;
END;
$$;

-- ----------------------------------------------------------------------------
-- 0.3 Internal Helper for BPMN Workflow Task Outbox Emission
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION omc_core.emit_workflow_task_event(
  p_realm_task_id uuid,
  p_binding_status text,
  p_event_type text DEFAULT NULL,
  p_payload jsonb DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = omc_core, public, pg_temp
AS $$
DECLARE
  v_b omc_core.workflow_task_bindings%ROWTYPE;
BEGIN
  SELECT * INTO v_b
  FROM omc_core.workflow_task_bindings
  WHERE realm_task_id = p_realm_task_id
    AND binding_status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE omc_core.workflow_task_bindings
  SET binding_status = p_binding_status
  WHERE id = v_b.id;

  IF p_event_type IS NOT NULL THEN
    INSERT INTO omc_core.workflow_events_outbox (
      instance_id,
      event_type,
      realm_task_id,
      spiff_task_id,
      payload
    )
    VALUES (
      v_b.instance_id,
      p_event_type,
      p_realm_task_id,
      v_b.spiff_task_id,
      COALESCE(p_payload, '{}'::jsonb)
    );

    PERFORM pg_notify('workflow_events', v_b.instance_id::text);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION omc_core.emit_workflow_task_event(uuid, text, text, jsonb) FROM PUBLIC;

-- ----------------------------------------------------------------------------
-- 1. Unified SSOT Query & Execution RPCs
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION api.task_available_operations(
  p_task_id uuid
)
RETURNS SETOF api.v1_task_transition_rules
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = api, omc_core, workflow, omc_meta, public, pg_temp
AS $$
DECLARE
  v_sub text := omc_core.current_caller_sub();
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_roles text[];
  v_is_review boolean := false;
  v_from_status_iri text;
BEGIN
  SELECT * INTO v_e
  FROM omc_core.entities
  WHERE id = p_task_id AND entity_kind = 'task' AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_t
  FROM omc_core.tasks
  WHERE entity_id = p_task_id;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub AND p.is_active = true
  LIMIT 1;

  v_roles := omc_core.ht_resolve_caller_roles(p_task_id, v_actor_id);
  v_is_review := (
    v_t.has_task_functional_class = 'https://lynmio.com/ontology/review'
    OR COALESCE((v_e.custom_data->>'is_review')::boolean, false)
  );
  v_from_status_iri := COALESCE(v_t.has_task_status, omc_core.task_status_to_iri('created'));

  RETURN QUERY
  SELECT r.*
  FROM api.v1_task_transition_rules r
  WHERE r.actor_kind = 'human'
    AND r.from_status_iri = v_from_status_iri
    AND (NOT r.requires_skipable OR v_t.is_skipable)
    AND r.allowed_roles && v_roles
    AND (
      (v_is_review AND r.operation_code NOT IN ('complete', 'complete_and_request_review'))
      OR (NOT v_is_review AND r.operation_code NOT IN ('approve_review', 'reject_review'))
    )
  ORDER BY r.operation_code;
END;
$$;

CREATE OR REPLACE FUNCTION api.task_execute_operation(
  p_task_id uuid,
  p_operation text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, workflow, omc_meta, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_actor_kind text;
  v_payload jsonb := COALESCE(p_payload, '{}'::jsonb);
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_from_status text;
  v_from_status_iri text;
  v_to_status text;
  v_to_status_iri text;
  v_rule workflow.task_transition_rules%ROWTYPE;
  v_roles text[];
  v_is_review boolean := false;
  v_cascaded integer := 0;
  v_row api.v1_tasks;

  -- Payload / assignment vars
  v_target_id uuid;
  v_target_ids uuid[];
  v_pid uuid;
  v_has_explicit_pool boolean;
  v_until timestamptz;
  v_output_data jsonb;
  v_fault_name text;
  v_fault_data jsonb;
  v_reason text;

  -- Review / rework loop vars
  v_reviewer_id uuid;
  v_exclude_maker boolean;
  v_maker_id uuid;
  v_round int;
  v_next_round int;
  v_parent_task_id uuid;
  v_root_code text;
  v_root_name text;
  v_rev_task_id uuid;
  v_rev_code text;
  v_rev_name text;
  v_rev_status text;
  v_rev_attrs jsonb;
  v_decision text;
  v_comment text;
  v_source_task_id uuid;
  v_src_e omc_core.entities%ROWTYPE;
  v_src_t omc_core.tasks%ROWTYPE;
  v_rework_id uuid;
  v_rework_code text;
  v_rework_name text;
  v_rework_status text;
  v_rework_attrs jsonb;
  v_wf_event_type text;
  v_wf_payload jsonb;
  v_webhook_event text;
BEGIN
  IF p_operation IS NULL OR trim(p_operation) = '' THEN
    RAISE EXCEPTION 'Operation cannot be empty' USING ERRCODE = '22023';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub AND p.is_active = true
  LIMIT 1;

  v_actor_kind := CASE
    WHEN current_setting('realm.ht_actor_mode', true) = 'system' THEN 'system'
    ELSE 'human'
  END;

  SELECT * INTO v_e
  FROM omc_core.entities
  WHERE id = p_task_id AND entity_kind = 'task' AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task % not found', p_task_id USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_t
  FROM omc_core.tasks
  WHERE entity_id = p_task_id
  FOR UPDATE;

  v_from_status_iri := COALESCE(v_t.has_task_status, omc_core.task_status_to_iri('created'));
  v_from_status := replace(v_from_status_iri, 'https://lynmio.com/ontology/task_status_', '');

  SELECT * INTO v_rule
  FROM workflow.task_transition_rules r
  WHERE r.from_status_iri = v_from_status_iri
    AND r.operation_code = p_operation
    AND r.actor_kind = v_actor_kind;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Illegal state transition: operation % is not allowed for task % in % status (actor_kind=%)',
      p_operation, p_task_id, v_from_status, v_actor_kind
      USING ERRCODE = '22023';
  END IF;

  IF v_rule.requires_skipable AND NOT v_t.is_skipable THEN
    RAISE EXCEPTION 'Task % is not skipable (is_skipable = false)', p_task_id
      USING ERRCODE = '22023';
  END IF;

  v_roles := omc_core.ht_resolve_caller_roles(p_task_id, v_actor_id);
  IF NOT (v_rule.allowed_roles && v_roles) THEN
    IF v_actor_id IS NULL AND v_actor_kind = 'human' AND NOT omc_core.ht_is_business_admin(v_role) THEN
      RAISE EXCEPTION 'Current caller does not resolve to an active participant'
        USING ERRCODE = '42501';
    END IF;
    IF v_rule.allowed_roles = ARRAY['actual_owner']::text[] AND p_operation IN ('start', 'stop', 'complete', 'fail') THEN
      RAISE EXCEPTION '%',
        CASE p_operation
          WHEN 'start' THEN 'Permission denied: only Actual Owner can start reserved task (Business Administrators must delegate or release first)'
          WHEN 'stop' THEN 'Permission denied: only Actual Owner can stop in_progress task (Business Administrators must delegate or release first)'
          WHEN 'complete' THEN 'Permission denied: only Actual Owner can complete task (Business Administrators must delegate or release first)'
          WHEN 'fail' THEN 'Permission denied: only Actual Owner can fail task (Business Administrators must delegate or release first)'
        END
        USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'Permission denied: caller roles % lack required roles % for operation % on task %',
      v_roles, v_rule.allowed_roles, p_operation, p_task_id
      USING ERRCODE = '42501';
  END IF;

  v_is_review := (
    v_t.has_task_functional_class = 'https://lynmio.com/ontology/review'
    OR COALESCE((v_e.custom_data->>'is_review')::boolean, false)
  );
  IF v_is_review AND p_operation IN ('complete', 'complete_and_request_review') THEN
    RAISE EXCEPTION 'Review task % cannot use %; use approve_review or reject_review', p_task_id, p_operation
      USING ERRCODE = '22023';
  ELSIF NOT v_is_review AND p_operation IN ('approve_review', 'reject_review') THEN
    RAISE EXCEPTION 'Non-review task % cannot use %', p_task_id, p_operation
      USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('realm.ht_transition_guard', 'ok', true);
  BEGIN

  -- Resolve target status & execute operation-specific side effects
  IF p_operation = 'activate' THEN
    v_to_status := 'ready';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks SET has_task_status = v_to_status_iri WHERE entity_id = p_task_id;

  ELSIF p_operation = 'nominate' THEN
    IF jsonb_typeof(v_payload->'potentialOwnerIds') = 'array' THEN
      SELECT ARRAY(SELECT jsonb_array_elements_text(v_payload->'potentialOwnerIds')::uuid)
      INTO v_target_ids;
    ELSIF v_payload ? 'potentialOwnerId' AND NULLIF(v_payload->>'potentialOwnerId', '') IS NOT NULL THEN
      v_target_ids := ARRAY[(v_payload->>'potentialOwnerId')::uuid];
    ELSIF v_payload ? 'assigneeId' AND NULLIF(v_payload->>'assigneeId', '') IS NOT NULL THEN
      v_target_ids := ARRAY[(v_payload->>'assigneeId')::uuid];
    ELSE
      v_target_ids := ARRAY[]::uuid[];
    END IF;

    IF v_target_ids IS NULL OR array_length(v_target_ids, 1) IS NULL THEN
      RAISE EXCEPTION 'Nominate requires at least one potentialOwnerId' USING ERRCODE = '22023';
    END IF;

    FOREACH v_pid IN ARRAY v_target_ids LOOP
      PERFORM 1 FROM omc_core.participants p
      WHERE p.entity_id = v_pid AND p.is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Participant % not found or inactive', v_pid USING ERRCODE = 'P0002';
      END IF;
      IF omc_core.ht_is_excluded_owner(p_task_id, v_pid) THEN
        RAISE EXCEPTION 'Participant % is an Excluded Owner for task %', v_pid, p_task_id
          USING ERRCODE = '42501';
      END IF;
    END LOOP;

    IF array_length(v_target_ids, 1) = 1 THEN
      v_target_id := v_target_ids[1];
      v_to_status := 'reserved';
      v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
      -- task status is stored solely on omc_core.tasks.has_task_status
      UPDATE omc_core.tasks
      SET actual_owner_id = v_target_id, has_task_status = v_to_status_iri
      WHERE entity_id = p_task_id;
    ELSE
      v_to_status := 'ready';
      v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
      -- task status is stored solely on omc_core.tasks.has_task_status
      UPDATE omc_core.tasks
      SET actual_owner_id = NULL, has_task_status = v_to_status_iri
      WHERE entity_id = p_task_id;

      FOREACH v_pid IN ARRAY v_target_ids LOOP
        INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
        SELECT p_task_id, v_pid, 'https://lynmio.com/ontology/potentialOwner', '{}'::jsonb, v_actor_sub
        WHERE NOT EXISTS (
          SELECT 1 FROM omc_core.relationships r
          WHERE r.source_id = p_task_id AND r.target_id = v_pid AND r.predicate_iri = 'https://lynmio.com/ontology/potentialOwner'
        );
      END LOOP;
    END IF;

  ELSIF p_operation = 'claim' THEN
    v_to_status := 'reserved';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET actual_owner_id = v_actor_id, has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;

  ELSIF p_operation = 'start' THEN
    v_target_id := CASE WHEN v_from_status = 'ready' THEN v_actor_id ELSE v_t.actual_owner_id END;
    v_to_status := 'in_progress';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET
      actual_owner_id = v_target_id,
      start_at = COALESCE(start_at, now()),
      has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;

  ELSIF p_operation = 'stop' THEN
    v_to_status := 'reserved';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks SET has_task_status = v_to_status_iri WHERE entity_id = p_task_id;

  ELSIF p_operation = 'release' THEN
    v_to_status := 'ready';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET actual_owner_id = NULL, has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;

  ELSIF p_operation = 'delegate' THEN
    v_target_id := COALESCE(
      NULLIF(v_payload->>'actualOwnerId', '')::uuid,
      NULLIF(v_payload->>'targetParticipantId', '')::uuid,
      NULLIF(v_payload->>'assigneeId', '')::uuid
    );
    IF v_target_id IS NULL THEN
      RAISE EXCEPTION 'Delegate requires actualOwnerId' USING ERRCODE = '22023';
    END IF;
    PERFORM 1 FROM omc_core.participants p
    WHERE p.entity_id = v_target_id AND p.is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Delegate target participant % not found or inactive', v_target_id USING ERRCODE = 'P0002';
    END IF;
    IF omc_core.ht_is_excluded_owner(p_task_id, v_target_id) THEN
      RAISE EXCEPTION 'Delegate target % is an Excluded Owner for task %', v_target_id, p_task_id
        USING ERRCODE = '42501';
    END IF;

    v_to_status := 'reserved';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET actual_owner_id = v_target_id, has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;

    -- OASIS WS-HT §4.10.3: if task has an explicit POTENTIAL_OWNER pool, add delegatee to pool
    SELECT EXISTS (
      SELECT 1 FROM omc_core.relationships r
      WHERE r.source_id = p_task_id AND r.predicate_iri = 'https://lynmio.com/ontology/potentialOwner'
    ) INTO v_has_explicit_pool;
    IF v_has_explicit_pool THEN
      INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
      SELECT p_task_id, v_target_id, 'https://lynmio.com/ontology/potentialOwner', '{}'::jsonb, v_actor_sub
      WHERE NOT EXISTS (
        SELECT 1 FROM omc_core.relationships r
        WHERE r.source_id = p_task_id AND r.target_id = v_target_id AND r.predicate_iri = 'https://lynmio.com/ontology/potentialOwner'
      );
    END IF;

  ELSIF p_operation = 'forward' THEN
    IF jsonb_typeof(v_payload->'potentialOwnerIds') = 'array' THEN
      SELECT ARRAY(SELECT jsonb_array_elements_text(v_payload->'potentialOwnerIds')::uuid)
      INTO v_target_ids;
    ELSIF jsonb_typeof(v_payload->'targetParticipantIds') = 'array' THEN
      SELECT ARRAY(SELECT jsonb_array_elements_text(v_payload->'targetParticipantIds')::uuid)
      INTO v_target_ids;
    ELSE
      v_target_ids := ARRAY[]::uuid[];
    END IF;

    IF v_target_ids IS NULL OR array_length(v_target_ids, 1) IS NULL THEN
      RAISE EXCEPTION 'Forward target potentialOwnerIds cannot be empty' USING ERRCODE = '22023';
    END IF;

    FOREACH v_pid IN ARRAY v_target_ids LOOP
      PERFORM 1 FROM omc_core.participants p
      WHERE p.entity_id = v_pid AND p.is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Forward target participant % not found or inactive', v_pid USING ERRCODE = 'P0002';
      END IF;
      IF omc_core.ht_is_excluded_owner(p_task_id, v_pid) THEN
        RAISE EXCEPTION 'Forward target % is an Excluded Owner for task %', v_pid, p_task_id
          USING ERRCODE = '42501';
      END IF;
    END LOOP;

    v_to_status := 'ready';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET actual_owner_id = NULL, has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;

    -- OASIS WS-HT §4.10.3: remove ONLY the forwarding caller's POTENTIAL_OWNER edge, preserving others
    IF v_actor_id IS NOT NULL THEN
      DELETE FROM omc_core.relationships
      WHERE source_id = p_task_id
        AND predicate_iri = 'https://lynmio.com/ontology/potentialOwner'
        AND target_id = v_actor_id;
    END IF;

    FOREACH v_pid IN ARRAY v_target_ids LOOP
      INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
      SELECT p_task_id, v_pid, 'https://lynmio.com/ontology/potentialOwner', '{}'::jsonb, v_actor_sub
      WHERE NOT EXISTS (
        SELECT 1 FROM omc_core.relationships r
        WHERE r.source_id = p_task_id AND r.target_id = v_pid AND r.predicate_iri = 'https://lynmio.com/ontology/potentialOwner'
      );
    END LOOP;

  ELSIF p_operation IN ('suspend', 'suspend_until') THEN
    v_until := NULLIF(v_payload->>'until', '')::timestamptz;
    IF p_operation = 'suspend_until' AND v_until IS NULL THEN
      RAISE EXCEPTION 'suspend_until requires non-null until timestamp' USING ERRCODE = '22023';
    END IF;
    v_to_status_iri := v_rule.to_status_iri;
    v_to_status := replace(v_to_status_iri, 'https://lynmio.com/ontology/task_status_', '');
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET suspend_until = v_until, has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;

  ELSIF p_operation = 'resume' THEN
    v_to_status_iri := v_rule.to_status_iri;
    v_to_status := replace(v_to_status_iri, 'https://lynmio.com/ontology/task_status_', '');
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET suspend_until = NULL, has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;

  ELSIF p_operation = 'complete' THEN
    v_output_data := COALESCE(v_payload->'outputData', v_payload->'output_data');
    -- Validation handled by whole-row pg_jsonschema triggers
    v_to_status := 'completed';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET
      completed_at = now(),
      output_data = COALESCE(v_output_data, output_data),
      has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;
    v_wf_event_type := 'human_task_completed';
    v_wf_payload := jsonb_build_object(
      'output_data', COALESCE(v_output_data, v_t.output_data, '{}'::jsonb),
      'completed_by', v_actor_sub
    );
    v_webhook_event := 'task.completed';

  ELSIF p_operation = 'fail' THEN
    v_fault_name := COALESCE(NULLIF(v_payload->>'faultName', ''), NULLIF(v_payload->>'fault_name', ''));
    IF v_fault_name IS NULL THEN
      RAISE EXCEPTION 'Fault name cannot be empty' USING ERRCODE = '22023';
    END IF;
    v_fault_data := COALESCE(v_payload->'faultData', v_payload->'fault_data');
    v_to_status := 'failed';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET
      completed_at = now(),
      fault_name = v_fault_name,
      fault_data = v_fault_data,
      has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;
    v_wf_event_type := 'human_task_failed';
    v_wf_payload := jsonb_build_object(
      'fault_name', v_fault_name,
      'fault_data', v_fault_data,
      'failed_by', v_actor_sub
    );
    v_webhook_event := 'task.failed';

  ELSIF p_operation = 'skip' THEN
    v_reason := COALESCE(v_payload->>'reason', '');
    v_to_status := 'obsolete';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET completed_at = now(), has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;
    v_wf_event_type := 'human_task_skipped';
    v_wf_payload := jsonb_build_object('reason', v_reason, 'skipped_by', v_actor_sub);
    v_webhook_event := 'task.skipped';

  ELSIF p_operation = 'exit' THEN
    v_reason := COALESCE(v_payload->>'reason', '');
    v_to_status := 'exited';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET completed_at = now(), has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;
    PERFORM omc_core.emit_workflow_task_event(p_task_id, 'cancelled', NULL, NULL);
    v_webhook_event := 'task.exited';

  ELSIF p_operation = 'error' THEN
    v_fault_name := COALESCE(NULLIF(v_payload->>'faultName', ''), NULLIF(v_payload->>'fault_name', ''));
    IF v_fault_name IS NULL THEN
      RAISE EXCEPTION 'Fault name cannot be empty' USING ERRCODE = '22023';
    END IF;
    v_fault_data := COALESCE(v_payload->'faultData', v_payload->'fault_data');
    v_to_status := 'error';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET
      completed_at = now(),
      fault_name = v_fault_name,
      fault_data = v_fault_data,
      has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;
    PERFORM omc_core.emit_workflow_task_event(p_task_id, 'cancelled', NULL, NULL);
    v_webhook_event := 'task.protocol_error';

  ELSIF p_operation = 'complete_and_request_review' THEN
    v_output_data := COALESCE(v_payload->'outputData', v_payload->'output_data');
    v_reviewer_id := COALESCE(
      NULLIF(v_payload->>'reviewerId', '')::uuid,
      NULLIF(v_payload->>'reviewer_id', '')::uuid
    );
    v_exclude_maker := COALESCE(
      (v_payload->>'excludeMaker')::boolean,
      (v_payload->>'exclude_maker')::boolean,
      true
    );
    v_maker_id := COALESCE(v_t.actual_owner_id, v_actor_id);

    IF v_reviewer_id IS NOT NULL THEN
      PERFORM 1 FROM omc_core.participants p
      WHERE p.entity_id = v_reviewer_id AND p.is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Reviewer participant % not found or inactive', v_reviewer_id USING ERRCODE = 'P0002';
      END IF;
      IF v_exclude_maker AND v_maker_id IS NOT NULL AND v_reviewer_id = v_maker_id THEN
        RAISE EXCEPTION 'Separation of duties violation: reviewer cannot be the maker (%)', v_maker_id
          USING ERRCODE = '42501';
      END IF;
    END IF;

    -- Validation handled by whole-row pg_jsonschema triggers

    v_to_status := 'completed';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);
    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET
      completed_at = now(),
      output_data = COALESCE(v_output_data, output_data),
      has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;

    v_round := COALESCE((v_e.custom_data->>'review_round')::int, 1);
    SELECT r.target_id INTO v_parent_task_id
    FROM omc_core.relationships r
    WHERE r.source_id = p_task_id AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
    LIMIT 1;

    v_root_code := COALESCE(NULLIF(v_e.custom_data->>'root_code', ''), v_e.code);
    v_root_name := COALESCE(NULLIF(v_e.custom_data->>'root_name', ''), v_e.name);
    v_rev_code := v_root_code || '-REV-' || v_round || '-' || substr(md5(random()::text), 1, 4);
    v_rev_name := v_root_name || ' [Review #' || v_round || ']';
    v_rev_status := CASE WHEN v_reviewer_id IS NOT NULL THEN 'reserved' ELSE 'ready' END;
    v_rev_attrs := jsonb_build_object(
      'is_review', true,
      'review_round', v_round,
      'source_task_id', p_task_id,
      'maker_id', v_maker_id,
      'root_code', v_root_code,
      'root_name', v_root_name
    );

    INSERT INTO omc_core.entities (
      entity_kind, code, name, description, custom_data, created_by
    )
    VALUES (
      'task', v_rev_code, v_rev_name, 'Review of task ' || v_e.code,
      v_rev_attrs, v_actor_sub
    )
    RETURNING id INTO v_rev_task_id;

    INSERT INTO omc_core.tasks (
      entity_id, entity_kind, priority, actual_owner_id,
      is_skipable, has_task_type, has_task_status
    )
    VALUES (
      v_rev_task_id, 'task', v_t.priority, v_reviewer_id,
      false,
      'https://lynmio.com/ontology/user_task',
      omc_core.task_status_to_iri(v_rev_status)
    );

    INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
    SELECT v_rev_task_id, r.target_id, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext', '{}'::jsonb, v_actor_sub
    FROM omc_core.relationships r
    WHERE r.source_id = p_task_id
      AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext'
    ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;

    INSERT INTO omc_core.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, used_entity_ids, payload
    )
    VALUES (
      'create', v_rev_task_id, v_actor_id, v_actor_sub,
      ARRAY[v_rev_task_id], ARRAY[p_task_id],
      jsonb_build_object(
        'entity_kind', 'task', 'has_task_functional_class', 'https://lynmio.com/ontology/review',
        'has_task_type', 'https://lynmio.com/ontology/user_task', 'code', v_rev_code,
        'initial_status', v_rev_status, 'source_task_id', p_task_id, 'review_round', v_round
      )
    );

    INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
    VALUES (v_rev_task_id, p_task_id, 'https://movielabs.com/omc/rdf/schema/v2.8#isDerivationOf', '{}'::jsonb, v_actor_sub);

    IF v_parent_task_id IS NOT NULL THEN
      INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
      VALUES (v_rev_task_id, v_parent_task_id, 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf', '{}'::jsonb, v_actor_sub);
    END IF;

    IF v_exclude_maker AND v_maker_id IS NOT NULL THEN
      INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
      VALUES (v_rev_task_id, v_maker_id, 'https://lynmio.com/ontology/excludedOwner', '{}'::jsonb, v_actor_sub);
    END IF;

    v_wf_event_type := 'human_task_completed';
    v_wf_payload := jsonb_build_object(
      'output_data', COALESCE(v_output_data, v_t.output_data, '{}'::jsonb),
      'review_task_id', v_rev_task_id,
      'review_round', v_round,
      'completed_by', v_actor_sub
    );
    v_webhook_event := 'task.review_requested';

  ELSIF p_operation IN ('approve_review', 'reject_review') THEN
    v_decision := CASE WHEN p_operation = 'approve_review' THEN 'approved' ELSE 'rejected' END;
    v_comment := COALESCE(v_payload->>'comment', '');
    v_to_status := 'completed';
    v_to_status_iri := omc_core.task_status_to_iri(v_to_status);

    -- task status is stored solely on omc_core.tasks.has_task_status
    UPDATE omc_core.tasks
    SET
      completed_at = now(),
      output_data = jsonb_build_object('review_result', v_decision, 'review_comment', v_comment),
      has_task_status = v_to_status_iri
    WHERE entity_id = p_task_id;

    v_wf_event_type := 'human_task_completed';
    v_wf_payload := jsonb_build_object(
      'output_data', jsonb_build_object('review_result', v_decision, 'review_comment', v_comment),
      'completed_by', v_actor_sub
    );
    v_webhook_event := 'task.completed';

    IF v_decision = 'rejected' THEN
      SELECT r.target_id INTO v_source_task_id
      FROM omc_core.relationships r
      WHERE r.source_id = p_task_id AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isDerivationOf'
      LIMIT 1;
      IF v_source_task_id IS NULL THEN
        v_source_task_id := (v_e.custom_data->>'source_task_id')::uuid;
      END IF;
      IF v_source_task_id IS NOT NULL THEN
        SELECT * INTO v_src_e FROM omc_core.entities WHERE id = v_source_task_id;
        SELECT * INTO v_src_t FROM omc_core.tasks WHERE entity_id = v_source_task_id;
      END IF;

      v_round := COALESCE((v_e.custom_data->>'review_round')::int, 1);
      v_next_round := v_round + 1;
      v_maker_id := COALESCE((v_e.custom_data->>'maker_id')::uuid, v_src_t.actual_owner_id);

      SELECT r.target_id INTO v_parent_task_id
      FROM omc_core.relationships r
      WHERE r.source_id = p_task_id AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
      LIMIT 1;
      IF v_parent_task_id IS NULL AND v_source_task_id IS NOT NULL THEN
        SELECT r.target_id INTO v_parent_task_id
        FROM omc_core.relationships r
        WHERE r.source_id = v_source_task_id AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
        LIMIT 1;
      END IF;

      v_rework_status := CASE WHEN v_maker_id IS NOT NULL THEN 'reserved' ELSE 'ready' END;
      v_root_code := COALESCE(NULLIF(v_e.custom_data->>'root_code', ''), v_src_e.code, v_e.code);
      v_root_name := COALESCE(NULLIF(v_e.custom_data->>'root_name', ''), v_src_e.name, v_e.name);
      v_rework_code := v_root_code || '-RWK-' || v_next_round || '-' || substr(md5(random()::text), 1, 4);
      v_rework_name := v_root_name || ' [Rework #' || v_next_round || ']';
      v_rework_attrs := jsonb_build_object(
        'review_round', v_next_round,
        'source_review_id', p_task_id,
        'source_task_id', v_source_task_id,
        'maker_id', v_maker_id,
        'root_code', v_root_code,
        'root_name', v_root_name
      );

      INSERT INTO omc_core.entities (
        entity_kind, code, name, description, custom_data, created_by
      )
      VALUES (
        'task', v_rework_code, v_rework_name, v_comment,
        v_rework_attrs, v_actor_sub
      )
      RETURNING id INTO v_rework_id;

      INSERT INTO omc_core.tasks (
        entity_id, entity_kind, priority, actual_owner_id,
        is_skipable,
        has_task_type, has_task_status, has_task_functional_class, has_service_task_implementation
      )
      VALUES (
        v_rework_id, 'task',
        COALESCE(v_src_t.priority, v_t.priority),
        v_maker_id,
        COALESCE(v_src_t.is_skipable, false),
        COALESCE(v_src_t.has_task_type, 'https://lynmio.com/ontology/abstract_task'),
        omc_core.task_status_to_iri(v_rework_status),
        v_src_t.has_task_functional_class,
        v_src_t.has_service_task_implementation
      );

      INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
      SELECT v_rework_id, r.target_id, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext', '{}'::jsonb, v_actor_sub
      FROM omc_core.relationships r
      WHERE r.source_id = COALESCE(v_source_task_id, p_task_id)
        AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext'
      ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;

      INSERT INTO omc_core.prov_activities (
        activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, used_entity_ids, payload
      )
      VALUES (
        'create', v_rework_id, v_actor_id, v_actor_sub,
        ARRAY[v_rework_id], ARRAY[p_task_id],
        jsonb_build_object(
          'entity_kind', 'task', 'operation', 'spawn_rework',
          'code', v_rework_code, 'initial_status', v_rework_status,
          'review_task_id', p_task_id, 'review_round', v_next_round, 'actual_owner_id', v_maker_id
        )
      );

      INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
      VALUES (v_rework_id, p_task_id, 'https://movielabs.com/omc/rdf/schema/v2.8#isDerivationOf', '{}'::jsonb, v_actor_sub);

      IF v_parent_task_id IS NOT NULL THEN
        INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
        VALUES (v_rework_id, v_parent_task_id, 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf', '{}'::jsonb, v_actor_sub);
      END IF;
    END IF;
  END IF;

  -- Execute subtask cascade per rule
  IF v_rule.cascades_subtasks = 'exit' THEN
    v_cascaded := omc_core.ht_cascade_exit_subtasks(
      p_task_id, v_actor_id, v_actor_sub, p_operation, COALESCE(v_reason, v_fault_name, '')
    );
  ELSIF v_rule.cascades_subtasks = 'suspend' THEN
    v_cascaded := omc_core.ht_cascade_suspend_subtasks(p_task_id, v_actor_id, v_actor_sub, v_until);
  ELSIF v_rule.cascades_subtasks = 'resume' THEN
    v_cascaded := omc_core.ht_cascade_resume_subtasks(p_task_id, v_actor_id, v_actor_sub);
  ELSIF v_rule.cascades_subtasks = 'obsolete' THEN
    v_cascaded := omc_core.ht_cascade_obsolete_subtasks(
      p_task_id, v_actor_id, v_actor_sub, p_operation, COALESCE(v_reason, '')
    );
  END IF;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('realm.ht_transition_guard', '', true);
    RAISE;
  END;

  PERFORM set_config('realm.ht_transition_guard', '', true);

  -- Emit workflow outbox event if rule specifies
  IF v_rule.emits_workflow_event AND v_wf_event_type IS NOT NULL THEN
    PERFORM omc_core.emit_workflow_task_event(p_task_id, 'completed', v_wf_event_type, v_wf_payload);
  END IF;

  -- Record PROV-O status_transition
  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_strip_nulls(
      jsonb_build_object(
        'entity_kind', 'task',
        'operation', p_operation,
        'actor_kind', v_actor_kind,
        'from_status', v_from_status,
        'to_status', v_to_status,
        'reason', v_reason,
        'fault_name', v_fault_name,
        'fault_data', v_fault_data,
        'decision', v_decision,
        'comment', v_comment,
        'cascaded_subtask_count', v_cascaded
      )
    )
  );

  -- Enqueue webhook outbox event for terminal/review transitions
  IF v_webhook_event IS NOT NULL THEN
    SELECT * INTO v_t FROM omc_core.tasks WHERE entity_id = p_task_id;
    PERFORM omc_core.enqueue_webhook_event(
      v_webhook_event,
      p_task_id,
      jsonb_build_object(
        'taskId', p_task_id,
        'code', v_e.code,
        'name', v_e.name,
        'operation', p_operation,
        'fromStatus', v_from_status,
        'toStatus', v_to_status,
        'actorSub', v_actor_sub,
        'assigneeId', v_t.actual_owner_id,
        'reason', v_reason,
        'faultName', v_fault_name,
        'reviewTaskId', v_rev_task_id,
        'reviewRound', v_round,
        'decision', v_decision,
        'cascadedSubtaskCount', v_cascaded
      )
    );
  END IF;

  IF p_operation = 'complete_and_request_review' THEN
    SELECT * INTO v_row FROM api.v1_tasks WHERE id = v_rev_task_id;
  ELSIF p_operation = 'reject_review' AND v_rework_id IS NOT NULL THEN
    SELECT * INTO v_row FROM api.v1_tasks WHERE id = v_rework_id;
  ELSE
    SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  END IF;

  RETURN v_row;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. System Internal Exit Entrypoint (called by SpiffWorkflow engine.py)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION omc_core.ht_system_exit_task(
  p_task_id uuid,
  p_operation text DEFAULT 'exit',
  p_reason text DEFAULT NULL,
  p_workflow_instance_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, workflow, omc_meta, public, pg_temp
AS $$
DECLARE
  v_status text;
BEGIN
  SELECT replace(t.has_task_status, 'https://lynmio.com/ontology/task_status_', '') INTO v_status
  FROM omc_core.entities e
  JOIN omc_core.tasks t ON t.entity_id = e.id
  WHERE e.id = p_task_id
    AND e.entity_kind = 'task'
    AND e.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_status IN ('completed', 'failed', 'error', 'exited', 'obsolete') THEN
    RETURN false;
  END IF;

  PERFORM set_config('realm.ht_actor_mode', 'system', true);
  BEGIN
    PERFORM api.task_execute_operation(
      p_task_id,
      p_operation,
      jsonb_strip_nulls(
        jsonb_build_object(
          'reason', COALESCE(p_reason, ''),
          'faultName', COALESCE(NULLIF(p_reason, ''), 'SYSTEM_ERROR'),
          'workflowInstanceId', p_workflow_instance_id
        )
      )
    );
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('realm.ht_actor_mode', '', true);
    RAISE;
  END;
  PERFORM set_config('realm.ht_actor_mode', '', true);

  RETURN true;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Backward-Compatible Thin Wrapper RPCs (§7.1.1 & Review Loop)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION api.task_activate(p_task_id uuid)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(p_task_id, 'activate', '{}'::jsonb);
END;
$$;

DROP FUNCTION IF EXISTS api.task_nominate(uuid, uuid);
CREATE OR REPLACE FUNCTION api.task_nominate(p_task_id uuid, p_actual_owner_id uuid)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(
    p_task_id,
    'nominate',
    jsonb_build_object('potentialOwnerIds', jsonb_build_array(p_actual_owner_id))
  );
END;
$$;

CREATE OR REPLACE FUNCTION api.task_claim(p_task_id uuid)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(p_task_id, 'claim', '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION api.task_start(p_task_id uuid)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(p_task_id, 'start', '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION api.task_stop(p_task_id uuid)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(p_task_id, 'stop', '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION api.task_release(p_task_id uuid)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(p_task_id, 'release', '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION api.task_suspend(p_task_id uuid, p_until timestamptz DEFAULT NULL)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  IF p_until IS NOT NULL THEN
    RETURN api.task_execute_operation(
      p_task_id,
      'suspend_until',
      jsonb_build_object('until', p_until)
    );
  END IF;
  RETURN api.task_execute_operation(p_task_id, 'suspend', '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION api.task_resume(p_task_id uuid)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(p_task_id, 'resume', '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION api.task_complete(p_task_id uuid, p_output_data jsonb DEFAULT NULL)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(
    p_task_id,
    'complete',
    jsonb_build_object('outputData', p_output_data)
  );
END;
$$;

CREATE OR REPLACE FUNCTION api.task_fail(p_task_id uuid, p_fault_name text, p_fault_data jsonb DEFAULT NULL)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(
    p_task_id,
    'fail',
    jsonb_build_object('faultName', p_fault_name, 'faultData', p_fault_data)
  );
END;
$$;

CREATE OR REPLACE FUNCTION api.task_skip(p_task_id uuid, p_reason text DEFAULT '')
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(
    p_task_id,
    'skip',
    jsonb_build_object('reason', COALESCE(p_reason, ''))
  );
END;
$$;

CREATE OR REPLACE FUNCTION api.task_delegate(p_task_id uuid, p_target_participant_id uuid)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(
    p_task_id,
    'delegate',
    jsonb_build_object('actualOwnerId', p_target_participant_id)
  );
END;
$$;

CREATE OR REPLACE FUNCTION api.task_forward(p_task_id uuid, p_target_participant_ids uuid[])
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(
    p_task_id,
    'forward',
    jsonb_build_object('potentialOwnerIds', to_jsonb(p_target_participant_ids))
  );
END;
$$;

CREATE OR REPLACE FUNCTION api.task_exit(p_task_id uuid, p_reason text DEFAULT '')
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_id uuid;
  v_row api.v1_tasks;
BEGIN
  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub AND p.is_active = true
  LIMIT 1;

  IF NOT omc_core.ht_is_business_admin(v_role) AND omc_core.ht_is_pipeline_coordinator(v_role, v_actor_id) THEN
    PERFORM set_config('realm.ht_actor_mode', 'system', true);
    BEGIN
      v_row := api.task_execute_operation(p_task_id, 'exit', jsonb_build_object('reason', COALESCE(p_reason, '')));
    EXCEPTION WHEN OTHERS THEN
      PERFORM set_config('realm.ht_actor_mode', '', true);
      RAISE;
    END;
    PERFORM set_config('realm.ht_actor_mode', '', true);
    RETURN v_row;
  END IF;

  RETURN api.task_execute_operation(p_task_id, 'exit', jsonb_build_object('reason', COALESCE(p_reason, '')));
END;
$$;

CREATE OR REPLACE FUNCTION api.task_error(p_task_id uuid, p_fault_name text, p_fault_data jsonb DEFAULT NULL)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_id uuid;
  v_row api.v1_tasks;
BEGIN
  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub AND p.is_active = true
  LIMIT 1;

  IF NOT omc_core.ht_is_pipeline_coordinator(v_role, v_actor_id) THEN
    RAISE EXCEPTION 'Permission denied: Business Admin or pipeline_tool required for protocol error'
      USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('realm.ht_actor_mode', 'system', true);
  BEGIN
    v_row := api.task_execute_operation(
      p_task_id,
      'error',
      jsonb_build_object('faultName', p_fault_name, 'faultData', p_fault_data)
    );
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('realm.ht_actor_mode', '', true);
    RAISE;
  END;
  PERFORM set_config('realm.ht_actor_mode', '', true);
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.task_complete_and_request_review(
  p_task_id uuid,
  p_output_data jsonb DEFAULT NULL,
  p_reviewer_id uuid DEFAULT NULL,
  p_exclude_maker boolean DEFAULT true
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_execute_operation(
    p_task_id,
    'complete_and_request_review',
    jsonb_build_object(
      'outputData', p_output_data,
      'reviewerId', p_reviewer_id,
      'excludeMaker', p_exclude_maker
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION api.task_complete_review(
  p_review_task_id uuid,
  p_decision text,
  p_comment text DEFAULT ''
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  IF p_decision = 'approved' THEN
    RETURN api.task_execute_operation(
      p_review_task_id,
      'approve_review',
      jsonb_build_object('comment', COALESCE(p_comment, ''))
    );
  ELSIF p_decision = 'rejected' THEN
    RETURN api.task_execute_operation(
      p_review_task_id,
      'reject_review',
      jsonb_build_object('comment', COALESCE(p_comment, ''))
    );
  ELSE
    RAISE EXCEPTION 'Invalid review decision %; expected approved or rejected', p_decision
      USING ERRCODE = '22023';
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Grants & Revocations
-- ----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION api.task_available_operations(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_available_operations(uuid) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_execute_operation(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_execute_operation(uuid, text, jsonb) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION omc_core.ht_system_exit_task(uuid, text, text, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION api.task_activate(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_activate(uuid) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_nominate(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_nominate(uuid, uuid) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_claim(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_claim(uuid) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_start(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_start(uuid) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_stop(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_stop(uuid) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_release(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_release(uuid) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_suspend(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_suspend(uuid, timestamptz) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_resume(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_resume(uuid) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_complete(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_complete(uuid, jsonb) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_fail(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_fail(uuid, text, jsonb) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_skip(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_skip(uuid, text) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_delegate(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_delegate(uuid, uuid) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_forward(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_forward(uuid, uuid[]) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_exit(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_exit(uuid, text) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_error(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_error(uuid, text, jsonb) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_complete_and_request_review(uuid, jsonb, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_complete_and_request_review(uuid, jsonb, uuid, boolean) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_complete_review(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_complete_review(uuid, text, text) TO studio_artist, studio_director, studio_admin;
