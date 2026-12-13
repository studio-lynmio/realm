-- ============================================================================
-- 0004_task_humantask_rpcs.sql
-- OASIS WS-HumanTask 1.1 Task Lifecycle & Zero-Camunda Review Loop RPCs
-- Normative Reference: OASIS WS-HumanTask 1.1 Specification (§4.10, §7.1.1, §8)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Internal Helpers for WS-HumanTask Role & Eligibility Resolution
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
      AND r.relationship_type = 'EXCLUDED_OWNER'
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
  -- Caller must be at least studio_artist
  IF NOT pg_has_role(p_role, 'studio_artist', 'MEMBER') THEN
    RETURN false;
  END IF;

  -- Excluded owners can never be potential owners
  IF omc_core.ht_is_excluded_owner(p_task_id, p_actor_id) THEN
    RETURN false;
  END IF;

  -- Check if explicit POTENTIAL_OWNER edges exist for this task
  SELECT EXISTS (
    SELECT 1
    FROM omc_core.relationships r
    WHERE r.source_id = p_task_id
      AND r.relationship_type = 'POTENTIAL_OWNER'
  ) INTO v_has_explicit_pool;

  IF NOT v_has_explicit_pool THEN
    -- Open pool: any studio_artist+ who is not excluded is a Potential Owner
    RETURN true;
  END IF;

  -- Explicit pool: actor must have a direct POTENTIAL_OWNER edge
  IF p_actor_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM omc_core.relationships r
    WHERE r.source_id = p_task_id
      AND r.target_id = p_actor_id
      AND r.relationship_type = 'POTENTIAL_OWNER'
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

-- ----------------------------------------------------------------------------
-- 0.1 Internal Subtask Cascade Helpers (WS-HumanTask 1.1 §4.10.4)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION omc_core.ht_cascade_exit_subtasks(
  p_parent_task_id uuid,
  p_actor_id uuid,
  p_actor_sub text,
  p_parent_operation text,
  p_reason text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = omc_core, public, pg_temp
AS $$
DECLARE
  v_descendant_id uuid;
  v_desc_status text;
BEGIN
  FOR v_descendant_id, v_desc_status IN
    WITH RECURSIVE task_tree AS (
      SELECT r.source_id AS id, ARRAY[p_parent_task_id, r.source_id] AS path
      FROM omc_core.relationships r
      JOIN omc_core.entities child ON child.id = r.source_id
      WHERE r.target_id = p_parent_task_id
        AND r.relationship_type = 'PART_OF'
        AND child.entity_kind = 'task'
        AND child.deleted_at IS NULL

      UNION ALL

      SELECT r.source_id AS id, tt.path || r.source_id
      FROM omc_core.relationships r
      JOIN task_tree tt ON tt.id = r.target_id
      JOIN omc_core.entities child ON child.id = r.source_id
      WHERE r.relationship_type = 'PART_OF'
        AND child.entity_kind = 'task'
        AND child.deleted_at IS NULL
        AND NOT (r.source_id = ANY(tt.path))
    )
    SELECT e.id, e.status
    FROM omc_core.entities e
    JOIN task_tree tt ON tt.id = e.id
    WHERE e.status NOT IN ('completed', 'failed', 'error', 'exited', 'obsolete')
    FOR UPDATE OF e
  LOOP
    UPDATE omc_core.entities
    SET status = 'exited'
    WHERE id = v_descendant_id;

    UPDATE omc_core.tasks
    SET
      completed_at = now(),
      has_task_status = omc_core.task_status_to_iri('exited')
    WHERE entity_id = v_descendant_id;

    -- Cancel workflow task binding if subtask was bound (zero outbox emission)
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
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION omc_core.ht_cascade_suspend_subtasks(
  p_parent_task_id uuid,
  p_actor_id uuid,
  p_actor_sub text,
  p_until timestamptz DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = omc_core, public, pg_temp
AS $$
DECLARE
  v_descendant_id uuid;
  v_desc_status text;
  v_new_status text;
BEGIN
  FOR v_descendant_id, v_desc_status IN
    WITH RECURSIVE task_tree AS (
      SELECT r.source_id AS id, ARRAY[p_parent_task_id, r.source_id] AS path
      FROM omc_core.relationships r
      JOIN omc_core.entities child ON child.id = r.source_id
      WHERE r.target_id = p_parent_task_id
        AND r.relationship_type = 'PART_OF'
        AND child.entity_kind = 'task'
        AND child.deleted_at IS NULL

      UNION ALL

      SELECT r.source_id AS id, tt.path || r.source_id
      FROM omc_core.relationships r
      JOIN task_tree tt ON tt.id = r.target_id
      JOIN omc_core.entities child ON child.id = r.source_id
      WHERE r.relationship_type = 'PART_OF'
        AND child.entity_kind = 'task'
        AND child.deleted_at IS NULL
        AND NOT (r.source_id = ANY(tt.path))
    )
    SELECT e.id, e.status
    FROM omc_core.entities e
    JOIN task_tree tt ON tt.id = e.id
    WHERE e.status IN ('ready', 'reserved', 'in_progress')
    FOR UPDATE OF e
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

    UPDATE omc_core.entities
    SET status = v_new_status
    WHERE id = v_descendant_id;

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
  END LOOP;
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
  -- Lock and fetch active binding if one exists for this realm task
  SELECT * INTO v_b
  FROM omc_core.workflow_task_bindings
  WHERE realm_task_id = p_realm_task_id
    AND binding_status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Update binding status
  UPDATE omc_core.workflow_task_bindings
  SET binding_status = p_binding_status
  WHERE id = v_b.id;

  -- Only emit outbox event and notify if an event type is provided
  -- (e.g. Protocol exit cancels binding with p_event_type IS NULL to prevent feedback loops)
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
-- 1. Participant Operations (§7.1.1)
-- ----------------------------------------------------------------------------

-- 1.1 api.task_activate
-- created -> ready (Business Admin)
CREATE OR REPLACE FUNCTION api.task_activate(
  p_task_id uuid
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_row api.v1_tasks;
BEGIN
  IF NOT omc_core.ht_is_business_admin(v_role) THEN
    RAISE EXCEPTION 'Permission denied: Business Administrator (studio_director+) required to activate task'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  IF v_e.status <> 'created' THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, expected created', p_task_id, v_e.status
      USING ERRCODE = '22023';
  END IF;

  UPDATE omc_core.entities
  SET status = 'ready'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET has_task_status = omc_core.task_status_to_iri('ready')
  WHERE entity_id = p_task_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'activate',
      'from_status', 'created',
      'to_status', 'ready'
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.2 api.task_nominate
-- created -> reserved (Business Admin, sets assignee_id, rejects Excluded Owner)
CREATE OR REPLACE FUNCTION api.task_nominate(
  p_task_id uuid,
  p_assignee_id uuid
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_row api.v1_tasks;
BEGIN
  IF NOT omc_core.ht_is_business_admin(v_role) THEN
    RAISE EXCEPTION 'Permission denied: Business Administrator (studio_director+) required to nominate task'
      USING ERRCODE = '42501';
  END IF;

  IF p_assignee_id IS NULL THEN
    RAISE EXCEPTION 'Assignee ID is required for task nomination'
      USING ERRCODE = '22023';
  END IF;

  PERFORM 1
  FROM omc_core.participants p
  WHERE p.entity_id = p_assignee_id AND p.is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participant % not found or inactive', p_assignee_id
      USING ERRCODE = 'P0002';
  END IF;

  IF omc_core.ht_is_excluded_owner(p_task_id, p_assignee_id) THEN
    RAISE EXCEPTION 'Cannot nominate participant %: participant is an EXCLUDED_OWNER for task %', p_assignee_id, p_task_id
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  IF v_e.status <> 'created' THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, expected created', p_task_id, v_e.status
      USING ERRCODE = '22023';
  END IF;

  UPDATE omc_core.entities
  SET status = 'reserved'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET has_task_status = omc_core.task_status_to_iri('reserved')
  WHERE entity_id = p_task_id;

  UPDATE omc_core.tasks
  SET
    assignee_id = p_assignee_id,
    has_task_status = omc_core.task_status_to_iri('reserved')
  WHERE entity_id = p_task_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id, p_assignee_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'nominate',
      'from_status', 'created',
      'to_status', 'reserved',
      'assignee_id', p_assignee_id
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.3 api.task_claim
-- ready -> reserved (Potential Owner, sets assignee_id = caller_actor_id)
CREATE OR REPLACE FUNCTION api.task_claim(
  p_task_id uuid
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to claim task'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Current caller does not resolve to an active participant'
      USING ERRCODE = '42501';
  END IF;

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

  IF v_e.status <> 'ready' THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, expected ready', p_task_id, v_e.status
      USING ERRCODE = '22023';
  END IF;

  IF NOT omc_core.ht_is_potential_owner(p_task_id, v_actor_id, v_role) THEN
    RAISE EXCEPTION 'Permission denied: caller % is not a Potential Owner for task %', v_actor_id, p_task_id
      USING ERRCODE = '42501';
  END IF;

  UPDATE omc_core.entities
  SET status = 'reserved'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET has_task_status = omc_core.task_status_to_iri('reserved')
  WHERE entity_id = p_task_id;

  UPDATE omc_core.tasks
  SET
    assignee_id = v_actor_id,
    has_task_status = omc_core.task_status_to_iri('reserved')
  WHERE entity_id = p_task_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id, v_actor_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'claim',
      'from_status', 'ready',
      'to_status', 'reserved',
      'assignee_id', v_actor_id
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.4 api.task_start
-- ready|reserved -> in_progress (if ready: Potential Owner auto-claims; if reserved: Actual Owner)
CREATE OR REPLACE FUNCTION api.task_start(
  p_task_id uuid
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_from_status text;
  v_new_assignee_id uuid;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to start task'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  v_from_status := v_e.status;

  IF v_from_status NOT IN ('ready', 'reserved') THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, expected ready or reserved', p_task_id, v_from_status
      USING ERRCODE = '22023';
  END IF;

  IF v_from_status = 'ready' THEN
    IF v_actor_id IS NULL THEN
      RAISE EXCEPTION 'Current caller does not resolve to an active participant'
        USING ERRCODE = '42501';
    END IF;
    IF NOT omc_core.ht_is_potential_owner(p_task_id, v_actor_id, v_role) THEN
      RAISE EXCEPTION 'Permission denied: caller % is not a Potential Owner for task %', v_actor_id, p_task_id
        USING ERRCODE = '42501';
    END IF;
    v_new_assignee_id := v_actor_id;
  ELSE
    -- reserved: must be actual owner only (Business Admin must delegate or release first per WS-HumanTask 1.1 §7.1.1)
    IF NOT (v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id) THEN
      RAISE EXCEPTION 'Permission denied: only Actual Owner can start reserved task (Business Administrators must delegate or release first)'
        USING ERRCODE = '42501';
    END IF;
    v_new_assignee_id := v_t.assignee_id;
  END IF;

  UPDATE omc_core.entities
  SET status = 'in_progress'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET
    assignee_id = v_new_assignee_id,
    start_at = COALESCE(start_at, now()),
    has_task_status = omc_core.task_status_to_iri('in_progress')
  WHERE entity_id = p_task_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id, v_new_assignee_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'start',
      'from_status', v_from_status,
      'to_status', 'in_progress',
      'assignee_id', v_new_assignee_id
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.5 api.task_stop
-- in_progress -> reserved (Actual Owner / Business Admin, keeps assignee_id)
CREATE OR REPLACE FUNCTION api.task_stop(
  p_task_id uuid
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to stop task'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  IF v_e.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, expected in_progress', p_task_id, v_e.status
      USING ERRCODE = '22023';
  END IF;

  IF NOT (v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id) THEN
    RAISE EXCEPTION 'Permission denied: only Actual Owner can stop in_progress task (Business Administrators must delegate or release first)'
      USING ERRCODE = '42501';
  END IF;

  UPDATE omc_core.entities
  SET status = 'reserved'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET has_task_status = omc_core.task_status_to_iri('reserved')
  WHERE entity_id = p_task_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'stop',
      'from_status', 'in_progress',
      'to_status', 'reserved',
      'assignee_id', v_t.assignee_id
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.6 api.task_release
-- reserved|in_progress -> ready (Actual Owner / Business Admin, clears assignee_id = NULL)
CREATE OR REPLACE FUNCTION api.task_release(
  p_task_id uuid
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_from_status text;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to release task'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  v_from_status := v_e.status;

  IF v_from_status NOT IN ('reserved', 'in_progress') THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, expected reserved or in_progress', p_task_id, v_from_status
      USING ERRCODE = '22023';
  END IF;

  IF NOT (
    (v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id)
    OR omc_core.ht_is_business_admin(v_role)
  ) THEN
    RAISE EXCEPTION 'Permission denied: only actual owner or Business Admin can release task'
      USING ERRCODE = '42501';
  END IF;

  UPDATE omc_core.entities
  SET status = 'ready'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET has_task_status = omc_core.task_status_to_iri('ready')
  WHERE entity_id = p_task_id;

  UPDATE omc_core.tasks
  SET
    assignee_id = NULL,
    has_task_status = omc_core.task_status_to_iri('ready')
  WHERE entity_id = p_task_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'release',
      'from_status', v_from_status,
      'to_status', 'ready',
      'released_by', v_actor_id
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.7 api.task_suspend
-- ready|reserved|in_progress -> suspended_* (sets suspend_until)
CREATE OR REPLACE FUNCTION api.task_suspend(
  p_task_id uuid,
  p_until timestamptz DEFAULT NULL
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_from_status text;
  v_to_status text;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to suspend task'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  v_from_status := v_e.status;

  IF v_from_status = 'ready' THEN
    IF NOT (omc_core.ht_is_potential_owner(p_task_id, v_actor_id, v_role) OR omc_core.ht_is_business_admin(v_role)) THEN
      RAISE EXCEPTION 'Permission denied: Potential Owner or Business Admin required to suspend ready task'
        USING ERRCODE = '42501';
    END IF;
    v_to_status := 'suspended_ready';
  ELSIF v_from_status = 'reserved' THEN
    IF NOT ((v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id) OR omc_core.ht_is_business_admin(v_role)) THEN
      RAISE EXCEPTION 'Permission denied: Actual Owner or Business Admin required to suspend reserved task'
        USING ERRCODE = '42501';
    END IF;
    v_to_status := 'suspended_reserved';
  ELSIF v_from_status = 'in_progress' THEN
    IF NOT ((v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id) OR omc_core.ht_is_business_admin(v_role)) THEN
      RAISE EXCEPTION 'Permission denied: Actual Owner or Business Admin required to suspend in_progress task'
        USING ERRCODE = '42501';
    END IF;
    v_to_status := 'suspended_in_progress';
  ELSE
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, cannot suspend', p_task_id, v_from_status
      USING ERRCODE = '22023';
  END IF;

  UPDATE omc_core.entities
  SET status = v_to_status
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET
    suspend_until = p_until,
    has_task_status = omc_core.task_status_to_iri(v_to_status)
  WHERE entity_id = p_task_id;

  -- Recursively cascade suspend to all non-final, non-suspended PART_OF descendants (§4.10.4)
  PERFORM omc_core.ht_cascade_suspend_subtasks(p_task_id, v_actor_id, v_actor_sub, p_until);

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'suspend',
      'from_status', v_from_status,
      'to_status', v_to_status,
      'suspend_until', p_until
    )
  );

  PERFORM omc_core.enqueue_webhook_event(
    'task.suspended',
    p_task_id,
    jsonb_build_object(
      'taskId', p_task_id,
      'code', v_e.code,
      'name', v_e.name,
      'operation', 'suspend',
      'fromStatus', v_from_status,
      'toStatus', v_to_status,
      'actorSub', v_actor_sub,
      'assigneeId', v_t.assignee_id,
      'reason', NULL,
      'faultName', NULL,
      'cascadedSubtaskCount', 0
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.8 api.task_resume
-- suspended_* -> ready|reserved|in_progress (clears suspend_until = NULL)
CREATE OR REPLACE FUNCTION api.task_resume(
  p_task_id uuid
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_from_status text;
  v_to_status text;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to resume task'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  v_from_status := v_e.status;

  IF v_from_status = 'suspended_ready' THEN
    IF NOT (omc_core.ht_is_potential_owner(p_task_id, v_actor_id, v_role) OR omc_core.ht_is_business_admin(v_role)) THEN
      RAISE EXCEPTION 'Permission denied: Potential Owner or Business Admin required to resume suspended_ready task'
        USING ERRCODE = '42501';
    END IF;
    v_to_status := 'ready';
  ELSIF v_from_status = 'suspended_reserved' THEN
    IF NOT ((v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id) OR omc_core.ht_is_business_admin(v_role)) THEN
      RAISE EXCEPTION 'Permission denied: Actual Owner or Business Admin required to resume suspended_reserved task'
        USING ERRCODE = '42501';
    END IF;
    v_to_status := 'reserved';
  ELSIF v_from_status = 'suspended_in_progress' THEN
    IF NOT ((v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id) OR omc_core.ht_is_business_admin(v_role)) THEN
      RAISE EXCEPTION 'Permission denied: Actual Owner or Business Admin required to resume suspended_in_progress task'
        USING ERRCODE = '42501';
    END IF;
    v_to_status := 'in_progress';
  ELSE
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, cannot resume', p_task_id, v_from_status
      USING ERRCODE = '22023';
  END IF;

  UPDATE omc_core.entities
  SET status = v_to_status
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET
    suspend_until = NULL,
    has_task_status = omc_core.task_status_to_iri(v_to_status)
  WHERE entity_id = p_task_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'resume',
      'from_status', v_from_status,
      'to_status', v_to_status
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.9 api.task_complete
-- in_progress -> completed (Actual Owner / Business Admin, sets completed_at = now(), output_data)
CREATE OR REPLACE FUNCTION api.task_complete(
  p_task_id uuid,
  p_output_data jsonb DEFAULT NULL
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to complete task'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  IF v_e.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, expected in_progress', p_task_id, v_e.status
      USING ERRCODE = '22023';
  END IF;

  IF NOT (v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id) THEN
    RAISE EXCEPTION 'Permission denied: only Actual Owner can complete task (Business Administrators must delegate or release first)'
      USING ERRCODE = '42501';
  END IF;

  -- Validate stage gate if configured
  PERFORM omc_core.assert_stage_gate(p_task_id, 'completed');

  UPDATE omc_core.entities
  SET status = 'completed'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET
    completed_at = now(),
    output_data = COALESCE(p_output_data, output_data),
    has_task_status = omc_core.task_status_to_iri('completed')
  WHERE entity_id = p_task_id;

  -- Recursively cascade exit to all non-final PART_OF descendants (§4.10.4)
  PERFORM omc_core.ht_cascade_exit_subtasks(p_task_id, v_actor_id, v_actor_sub, 'complete');

  -- Emit workflow outbox event if task is bound to an active BPMN workflow instance
  PERFORM omc_core.emit_workflow_task_event(
    p_task_id,
    'completed',
    'human_task_completed',
    jsonb_build_object('output_data', COALESCE(p_output_data, '{}'::jsonb))
  );

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'complete',
      'from_status', 'in_progress',
      'to_status', 'completed',
      'output_data', p_output_data
    )
  );

  PERFORM omc_core.enqueue_webhook_event(
    'task.completed',
    p_task_id,
    jsonb_build_object(
      'taskId', p_task_id,
      'code', v_e.code,
      'name', v_e.name,
      'operation', 'complete',
      'fromStatus', 'in_progress',
      'toStatus', 'completed',
      'actorSub', v_actor_sub,
      'assigneeId', v_t.assignee_id,
      'reason', NULL,
      'faultName', NULL,
      'cascadedSubtaskCount', 0
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.10 api.task_fail
-- in_progress -> failed (Actual Owner / Business Admin, sets completed_at = now(), fault_name, fault_data)
CREATE OR REPLACE FUNCTION api.task_fail(
  p_task_id uuid,
  p_fault_name text,
  p_fault_data jsonb DEFAULT NULL
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to fail task'
      USING ERRCODE = '42501';
  END IF;

  IF p_fault_name IS NULL OR trim(p_fault_name) = '' THEN
    RAISE EXCEPTION 'Fault name cannot be empty' USING ERRCODE = '22023';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  IF v_e.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, expected in_progress', p_task_id, v_e.status
      USING ERRCODE = '22023';
  END IF;

  IF NOT (v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id) THEN
    RAISE EXCEPTION 'Permission denied: only Actual Owner can fail task (Business Administrators must delegate or release first)'
      USING ERRCODE = '42501';
  END IF;

  UPDATE omc_core.entities
  SET status = 'failed'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET
    completed_at = now(),
    fault_name = p_fault_name,
    fault_data = p_fault_data,
    has_task_status = omc_core.task_status_to_iri('failed')
  WHERE entity_id = p_task_id;

  -- Recursively cascade exit to all non-final PART_OF descendants (§4.10.4)
  PERFORM omc_core.ht_cascade_exit_subtasks(p_task_id, v_actor_id, v_actor_sub, 'fail', p_fault_name);

  -- Emit workflow outbox event if task is bound to an active BPMN workflow instance
  PERFORM omc_core.emit_workflow_task_event(
    p_task_id,
    'failed',
    'human_task_failed',
    jsonb_build_object('fault_name', p_fault_name, 'fault_data', COALESCE(p_fault_data, '{}'::jsonb))
  );

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'fail',
      'from_status', 'in_progress',
      'to_status', 'failed',
      'fault_name', p_fault_name,
      'fault_data', p_fault_data
    )
  );

  PERFORM omc_core.enqueue_webhook_event(
    'task.failed',
    p_task_id,
    jsonb_build_object(
      'taskId', p_task_id,
      'code', v_e.code,
      'name', v_e.name,
      'operation', 'fail',
      'fromStatus', 'in_progress',
      'toStatus', 'failed',
      'actorSub', v_actor_sub,
      'assigneeId', v_t.assignee_id,
      'reason', NULL,
      'faultName', p_fault_name,
      'cascadedSubtaskCount', 0
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.11 api.task_skip
-- created|ready|reserved|in_progress -> obsolete (requires is_skipable = true; Initiator / Actual Owner / Business Admin)
CREATE OR REPLACE FUNCTION api.task_skip(
  p_task_id uuid,
  p_reason text DEFAULT ''
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_from_status text;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to skip task'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  v_from_status := v_e.status;

  IF v_from_status NOT IN ('created', 'ready', 'reserved', 'in_progress') THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, cannot skip', p_task_id, v_from_status
      USING ERRCODE = '22023';
  END IF;

  IF NOT v_t.is_skipable THEN
    RAISE EXCEPTION 'Task % is not skipable (is_skipable is false)', p_task_id
      USING ERRCODE = '22023';
  END IF;

  -- Authorized: Initiator (created_by = v_sub), Actual Owner (assignee_id = v_actor_id), or Business Admin
  IF NOT (
    (v_sub IS NOT NULL AND v_e.created_by = v_sub)
    OR (v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id)
    OR omc_core.ht_is_business_admin(v_role)
  ) THEN
    RAISE EXCEPTION 'Permission denied: only Task Initiator, Actual Owner, or Business Admin can skip task'
      USING ERRCODE = '42501';
  END IF;

  UPDATE omc_core.entities
  SET status = 'obsolete'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET
    completed_at = now(),
    has_task_status = omc_core.task_status_to_iri('obsolete')
  WHERE entity_id = p_task_id;

  -- Recursively cascade exit to all non-final PART_OF descendants (§4.10.4)
  PERFORM omc_core.ht_cascade_exit_subtasks(p_task_id, v_actor_id, v_actor_sub, 'skip', p_reason);

  -- Emit workflow outbox event if task is bound to an active BPMN workflow instance
  PERFORM omc_core.emit_workflow_task_event(
    p_task_id,
    'skipped',
    'human_task_skipped',
    jsonb_build_object('skip_reason', COALESCE(p_reason, ''))
  );

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'skip',
      'from_status', v_from_status,
      'to_status', 'obsolete',
      'reason', COALESCE(p_reason, '')
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.12 api.task_delegate
-- ready|reserved|in_progress -> reserved (rejects Excluded Owner; sets assignee_id)
CREATE OR REPLACE FUNCTION api.task_delegate(
  p_task_id uuid,
  p_target_participant_id uuid
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_from_status text;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to delegate task'
      USING ERRCODE = '42501';
  END IF;

  IF p_target_participant_id IS NULL THEN
    RAISE EXCEPTION 'Target participant ID is required for delegation'
      USING ERRCODE = '22023';
  END IF;

  PERFORM 1
  FROM omc_core.participants p
  WHERE p.entity_id = p_target_participant_id AND p.is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participant % not found or inactive', p_target_participant_id
      USING ERRCODE = 'P0002';
  END IF;

  IF omc_core.ht_is_excluded_owner(p_task_id, p_target_participant_id) THEN
    RAISE EXCEPTION 'Cannot delegate to participant %: participant is an EXCLUDED_OWNER for task %', p_target_participant_id, p_task_id
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  v_from_status := v_e.status;

  IF v_from_status NOT IN ('ready', 'reserved', 'in_progress') THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, cannot delegate', p_task_id, v_from_status
      USING ERRCODE = '22023';
  END IF;

  -- Caller authority:
  -- if ready: Potential Owner or Business Admin
  -- if reserved / in_progress: Actual Owner or Business Admin
  IF v_from_status = 'ready' THEN
    IF NOT (omc_core.ht_is_potential_owner(p_task_id, v_actor_id, v_role) OR omc_core.ht_is_business_admin(v_role)) THEN
      RAISE EXCEPTION 'Permission denied: Potential Owner or Business Admin required to delegate ready task'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NOT ((v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id) OR omc_core.ht_is_business_admin(v_role)) THEN
      RAISE EXCEPTION 'Permission denied: only Actual Owner or Business Admin can delegate task'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE omc_core.entities
  SET status = 'reserved'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET has_task_status = omc_core.task_status_to_iri('reserved')
  WHERE entity_id = p_task_id;

  UPDATE omc_core.tasks
  SET
    assignee_id = p_target_participant_id,
    has_task_status = omc_core.task_status_to_iri('reserved')
  WHERE entity_id = p_task_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id, p_target_participant_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'delegate',
      'from_status', v_from_status,
      'to_status', 'reserved',
      'assignee_id', p_target_participant_id,
      'delegated_by', v_actor_id
    )
  );

  PERFORM omc_core.enqueue_webhook_event(
    'task.delegated',
    p_task_id,
    jsonb_build_object(
      'taskId', p_task_id,
      'code', v_e.code,
      'name', v_e.name,
      'operation', 'delegate',
      'fromStatus', v_from_status,
      'toStatus', 'reserved',
      'actorSub', v_actor_sub,
      'assigneeId', p_target_participant_id,
      'reason', NULL,
      'faultName', NULL,
      'cascadedSubtaskCount', 0
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- 1.13 api.task_forward
-- ready|reserved|in_progress -> ready (clears assignee_id = NULL, replaces POTENTIAL_OWNER edges)
CREATE OR REPLACE FUNCTION api.task_forward(
  p_task_id uuid,
  p_target_participant_ids uuid[]
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_from_status text;
  v_pid uuid;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to forward task'
      USING ERRCODE = '42501';
  END IF;

  IF p_target_participant_ids IS NULL OR array_length(p_target_participant_ids, 1) = 0 THEN
    RAISE EXCEPTION 'At least one target participant ID is required for forward'
      USING ERRCODE = '22023';
  END IF;

  -- Validate targets exist and are active and not excluded
  FOREACH v_pid IN ARRAY p_target_participant_ids LOOP
    PERFORM 1 FROM omc_core.participants WHERE entity_id = v_pid AND is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Participant % not found or inactive', v_pid USING ERRCODE = 'P0002';
    END IF;
    IF omc_core.ht_is_excluded_owner(p_task_id, v_pid) THEN
      RAISE EXCEPTION 'Cannot forward to participant %: participant is an EXCLUDED_OWNER for task %', v_pid, p_task_id
        USING ERRCODE = '42501';
    END IF;
  END LOOP;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  v_from_status := v_e.status;

  IF v_from_status NOT IN ('ready', 'reserved', 'in_progress') THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, cannot forward', p_task_id, v_from_status
      USING ERRCODE = '22023';
  END IF;

  IF v_from_status = 'ready' THEN
    IF NOT (omc_core.ht_is_potential_owner(p_task_id, v_actor_id, v_role) OR omc_core.ht_is_business_admin(v_role)) THEN
      RAISE EXCEPTION 'Permission denied: Potential Owner or Business Admin required to forward ready task'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NOT ((v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id) OR omc_core.ht_is_business_admin(v_role)) THEN
      RAISE EXCEPTION 'Permission denied: only Actual Owner or Business Admin can forward task'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE omc_core.entities
  SET status = 'ready'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET has_task_status = omc_core.task_status_to_iri('ready')
  WHERE entity_id = p_task_id;

  UPDATE omc_core.tasks
  SET
    assignee_id = NULL,
    has_task_status = omc_core.task_status_to_iri('ready')
  WHERE entity_id = p_task_id;

  -- Replace existing POTENTIAL_OWNER edges with new ones
  DELETE FROM omc_core.relationships
  WHERE source_id = p_task_id AND relationship_type = 'POTENTIAL_OWNER';

  FOREACH v_pid IN ARRAY p_target_participant_ids LOOP
    INSERT INTO omc_core.relationships (
      source_id, target_id, relationship_type, metadata, created_by
    )
    VALUES (
      p_task_id, v_pid, 'POTENTIAL_OWNER', '{}'::jsonb, v_actor_sub
    );
  END LOOP;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'forward',
      'from_status', v_from_status,
      'to_status', 'ready',
      'new_potential_owners', p_target_participant_ids
    )
  );

  PERFORM omc_core.enqueue_webhook_event(
    'task.forwarded',
    p_task_id,
    jsonb_build_object(
      'taskId', p_task_id,
      'code', v_e.code,
      'name', v_e.name,
      'operation', 'forward',
      'fromStatus', v_from_status,
      'toStatus', 'ready',
      'actorSub', v_actor_sub,
      'assigneeId', NULL,
      'reason', NULL,
      'faultName', NULL,
      'cascadedSubtaskCount', 0
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;


-- ----------------------------------------------------------------------------
-- 2. Local Coordination Protocol (§8)
-- ----------------------------------------------------------------------------

-- 2.1 api.task_exit (canonical) & api.task_protocol_exit (backward-compatible wrapper)
-- Any non-final state -> exited (Business Admin or pipeline_tool; recursively cascades to non-final descendants linked via PART_OF)
CREATE OR REPLACE FUNCTION api.task_exit(
  p_task_id uuid,
  p_reason text DEFAULT ''
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_descendant_id uuid;
  v_desc_status text;
  v_row api.v1_tasks;
BEGIN
  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  IF NOT omc_core.ht_is_pipeline_coordinator(v_role, v_actor_id) THEN
    RAISE EXCEPTION 'Permission denied: Business Admin or pipeline_tool required for protocol exit'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_e
  FROM omc_core.entities
  WHERE id = p_task_id AND entity_kind = 'task' AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task % not found', p_task_id USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_t
  FROM omc_core.tasks
  WHERE entity_id = p_task_id;

  IF v_e.status IN ('completed', 'failed', 'error', 'exited', 'obsolete') THEN
    RAISE EXCEPTION 'Task % is already in terminal state %; cannot exit', p_task_id, v_e.status
      USING ERRCODE = '22023';
  END IF;

  -- 1. Exit root task
  UPDATE omc_core.entities
  SET status = 'exited'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET
    completed_at = now(),
    has_task_status = omc_core.task_status_to_iri('exited')
  WHERE entity_id = p_task_id;

  -- 2. Recursively cascade to all non-final descendant tasks linked via PART_OF (§4.10.4)
  PERFORM omc_core.ht_cascade_exit_subtasks(p_task_id, v_actor_id, v_actor_sub, 'exit', p_reason);

  -- Cancel workflow task binding with ZERO outbox emission to prevent loop
  PERFORM omc_core.emit_workflow_task_event(
    p_task_id,
    'cancelled',
    NULL,
    NULL
  );

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'exit',
      'from_status', v_e.status,
      'to_status', 'exited',
      'reason', COALESCE(p_reason, '')
    )
  );

  SELECT * INTO v_t
  FROM omc_core.tasks
  WHERE entity_id = p_task_id;

  PERFORM omc_core.enqueue_webhook_event(
    'task.exited',
    p_task_id,
    jsonb_build_object(
      'taskId', p_task_id,
      'code', v_e.code,
      'name', v_e.name,
      'operation', 'exit',
      'fromStatus', v_e.status,
      'toStatus', 'exited',
      'actorSub', v_actor_sub,
      'assigneeId', v_t.assignee_id,
      'reason', p_reason,
      'faultName', NULL,
      'cascadedSubtaskCount', 0
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.task_protocol_exit(
  p_task_id uuid,
  p_reason text DEFAULT ''
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_exit(p_task_id, p_reason);
END;
$$;

-- 2.2 api.task_error (canonical) & api.task_protocol_error (backward-compatible wrapper)
-- Any non-final state -> error (Business Admin or pipeline_tool; sets completed_at = now(), fault_name, fault_data)
CREATE OR REPLACE FUNCTION api.task_error(
  p_task_id uuid,
  p_fault_name text,
  p_fault_data jsonb DEFAULT NULL
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_row api.v1_tasks;
BEGIN
  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  IF NOT omc_core.ht_is_pipeline_coordinator(v_role, v_actor_id) THEN
    RAISE EXCEPTION 'Permission denied: Business Admin or pipeline_tool required for protocol error'
      USING ERRCODE = '42501';
  END IF;

  IF p_fault_name IS NULL OR trim(p_fault_name) = '' THEN
    RAISE EXCEPTION 'Fault name cannot be empty' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_e
  FROM omc_core.entities
  WHERE id = p_task_id AND entity_kind = 'task' AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task % not found', p_task_id USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_t
  FROM omc_core.tasks
  WHERE entity_id = p_task_id;

  IF v_e.status IN ('completed', 'failed', 'error', 'exited', 'obsolete') THEN
    RAISE EXCEPTION 'Task % is already in terminal state %; cannot error', p_task_id, v_e.status
      USING ERRCODE = '22023';
  END IF;

  UPDATE omc_core.entities
  SET status = 'error'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET
    completed_at = now(),
    fault_name = p_fault_name,
    fault_data = p_fault_data,
    has_task_status = omc_core.task_status_to_iri('error')
  WHERE entity_id = p_task_id;

  -- Recursively cascade exit to all non-final PART_OF descendants (§4.10.4)
  PERFORM omc_core.ht_cascade_exit_subtasks(p_task_id, v_actor_id, v_actor_sub, 'error', p_fault_name);

  -- Cancel workflow task binding with ZERO outbox emission to prevent loop
  PERFORM omc_core.emit_workflow_task_event(
    p_task_id,
    'cancelled',
    NULL,
    NULL
  );

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'error',
      'from_status', v_e.status,
      'to_status', 'error',
      'fault_name', p_fault_name,
      'fault_data', p_fault_data
    )
  );

  SELECT * INTO v_t
  FROM omc_core.tasks
  WHERE entity_id = p_task_id;

  PERFORM omc_core.enqueue_webhook_event(
    'task.protocol_error',
    p_task_id,
    jsonb_build_object(
      'taskId', p_task_id,
      'code', v_e.code,
      'name', v_e.name,
      'operation', 'error',
      'fromStatus', v_e.status,
      'toStatus', 'error',
      'actorSub', v_actor_sub,
      'assigneeId', v_t.assignee_id,
      'reason', NULL,
      'faultName', p_fault_name,
      'cascadedSubtaskCount', 0
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.task_protocol_error(
  p_task_id uuid,
  p_fault_name text,
  p_fault_data jsonb DEFAULT NULL
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
BEGIN
  RETURN api.task_error(p_task_id, p_fault_name, p_fault_data);
END;
$$;


-- ----------------------------------------------------------------------------
-- 3. Zero-Camunda Review Loop Macro RPCs
-- ----------------------------------------------------------------------------

-- 3.1 api.task_complete_and_request_review
-- Completes p_task_id and spawns a new review task linked via DERIVED_FROM
CREATE OR REPLACE FUNCTION api.task_complete_and_request_review(
  p_task_id uuid,
  p_output_data jsonb DEFAULT NULL,
  p_reviewer_id uuid DEFAULT NULL,
  p_exclude_maker boolean DEFAULT false
)
RETURNS api.v1_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_e omc_core.entities%ROWTYPE;
  v_t omc_core.tasks%ROWTYPE;
  v_parent_task_id uuid;
  v_round int;
  v_maker_id uuid;
  v_rev_task_id uuid;
  v_rev_code text;
  v_rev_name text;
  v_rev_status text;
  v_rev_attrs jsonb;
  v_root_code text;
  v_root_name text;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to request review'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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

  IF v_e.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Illegal state transition: task % is in % status, expected in_progress', p_task_id, v_e.status
      USING ERRCODE = '22023';
  END IF;

  IF NOT (v_actor_id IS NOT NULL AND v_t.assignee_id = v_actor_id) THEN
    RAISE EXCEPTION 'Permission denied: only Actual Owner can complete task (Business Administrators must delegate or release first)'
      USING ERRCODE = '42501';
  END IF;

  IF p_reviewer_id IS NOT NULL THEN
    PERFORM 1
    FROM omc_core.participants p
    WHERE p.entity_id = p_reviewer_id AND p.is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Reviewer % not found or inactive', p_reviewer_id
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  v_maker_id := v_t.assignee_id;

  IF COALESCE(p_exclude_maker, false)
     AND p_reviewer_id IS NOT NULL
     AND p_reviewer_id = v_maker_id THEN
    RAISE EXCEPTION 'Cannot assign maker % as reviewer when p_exclude_maker is true', p_reviewer_id
      USING ERRCODE = '42501';
  END IF;

  v_round := COALESCE((v_e.custom_attrs->>'review_round')::int, 1);

  -- 1. Complete original task
  -- Validate stage gate if configured
  PERFORM omc_core.assert_stage_gate(p_task_id, 'completed');

  UPDATE omc_core.entities
  SET status = 'completed'
  WHERE id = p_task_id;

  UPDATE omc_core.tasks
  SET
    completed_at = now(),
    output_data = COALESCE(p_output_data, output_data),
    has_task_status = omc_core.task_status_to_iri('completed')
  WHERE entity_id = p_task_id;

  -- Recursively cascade exit to all non-final PART_OF descendants (§4.10.4)
  PERFORM omc_core.ht_cascade_exit_subtasks(p_task_id, v_actor_id, v_actor_sub, 'complete_and_request_review');

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'complete_for_review',
      'from_status', 'in_progress',
      'to_status', 'completed',
      'output_data', p_output_data
    )
  );

  -- 2. Lookup existing PART_OF parent task if any
  SELECT r.target_id INTO v_parent_task_id
  FROM omc_core.relationships r
  WHERE r.source_id = p_task_id
    AND r.relationship_type = 'PART_OF'
  LIMIT 1;

  -- 3. Determine Review task code, name, status, attrs
  v_root_code := COALESCE(NULLIF(v_e.custom_attrs->>'root_code', ''), v_e.code);
  v_root_name := COALESCE(NULLIF(v_e.custom_attrs->>'root_name', ''), v_e.name);

  v_rev_code := v_root_code || '-REV-' || v_round || '-' || substr(md5(random()::text), 1, 4);
  v_rev_name := v_root_name || ' [Review #' || v_round || ']';

  IF p_reviewer_id IS NOT NULL THEN
    v_rev_status := 'reserved';
  ELSE
    v_rev_status := 'ready';
  END IF;

  v_rev_attrs := jsonb_build_object(
    'review_round', v_round,
    'source_task_id', p_task_id,
    'maker_id', v_maker_id,
    'root_code', v_root_code,
    'root_name', v_root_name
  );

  -- 4. Insert Review entity & task
  INSERT INTO omc_core.entities (
    entity_kind, code, name, description, status, custom_attrs, created_by
  )
  VALUES (
    'task', v_rev_code, v_rev_name, 'Review of task ' || v_e.code,
    v_rev_status, v_rev_attrs, v_actor_sub
  )
  RETURNING id INTO v_rev_task_id;

  INSERT INTO omc_core.tasks (
    entity_id, entity_kind, task_functional_class, priority, assignee_id, context_id,
    task_structural_class, is_skipable, has_task_type, has_task_status
  )
  VALUES (
    v_rev_task_id, 'task', 'review', v_t.priority, p_reviewer_id, v_t.context_id,
    'user_task', false,
    'https://lynmio.com/ontology/user_task',
    omc_core.task_status_to_iri(v_rev_status)
  );

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, used_entity_ids, payload
  )
  VALUES (
    'create',
    v_rev_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[v_rev_task_id],
    ARRAY[p_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'task_functional_class', 'review',
      'task_structural_class', 'user_task',
      'code', v_rev_code,
      'initial_status', v_rev_status,
      'source_task_id', p_task_id,
      'review_round', v_round
    )
  );

  PERFORM omc_core.enqueue_webhook_event(
    'task.review_requested',
    p_task_id,
    jsonb_build_object(
      'taskId', p_task_id,
      'code', v_e.code,
      'name', v_e.name,
      'operation', 'complete_and_request_review',
      'fromStatus', 'in_progress',
      'toStatus', 'completed',
      'actorSub', v_actor_sub,
      'assigneeId', v_t.assignee_id,
      'reason', NULL,
      'faultName', NULL,
      'reviewTaskId', v_rev_task_id,
      'reviewRound', v_round,
      'cascadedSubtaskCount', 0
    )
  );

  -- 5. Link (new_review_task) --[DERIVED_FROM]--> (p_task_id)
  INSERT INTO omc_core.relationships (
    source_id, target_id, relationship_type, metadata, created_by
  )
  VALUES (
    v_rev_task_id, p_task_id, 'DERIVED_FROM', '{}'::jsonb, v_actor_sub
  );

  -- 6. Inherit PART_OF parent task if present
  IF v_parent_task_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (
      source_id, target_id, relationship_type, metadata, created_by
    )
    VALUES (
      v_rev_task_id, v_parent_task_id, 'PART_OF', '{}'::jsonb, v_actor_sub
    );
  END IF;

  -- 7. If p_exclude_maker = true and maker_id IS NOT NULL, insert EXCLUDED_OWNER edge
  IF COALESCE(p_exclude_maker, false) AND v_maker_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (
      source_id, target_id, relationship_type, metadata, created_by
    )
    VALUES (
      v_rev_task_id, v_maker_id, 'EXCLUDED_OWNER', '{}'::jsonb, v_actor_sub
    );
  END IF;

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = v_rev_task_id;
  RETURN v_row;
END;
$$;

-- 3.2 api.task_complete_review
-- Completes review task; XOR branch: 'approved' returns review task; 'rejected' spawns rework task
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
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_rev_e omc_core.entities%ROWTYPE;
  v_rev_t omc_core.tasks%ROWTYPE;
  v_source_task_id uuid;
  v_src_e omc_core.entities%ROWTYPE;
  v_src_t omc_core.tasks%ROWTYPE;
  v_parent_task_id uuid;
  v_round int;
  v_next_round int;
  v_maker_id uuid;
  v_rework_id uuid;
  v_rework_code text;
  v_rework_name text;
  v_rework_status text;
  v_rework_attrs jsonb;
  v_root_code text;
  v_root_name text;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to complete review'
      USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid review decision: % (must be "approved" or "rejected")', p_decision
      USING ERRCODE = '22023';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  SELECT * INTO v_rev_e
  FROM omc_core.entities
  WHERE id = p_review_task_id AND entity_kind = 'task' AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Review task % not found', p_review_task_id USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_rev_t
  FROM omc_core.tasks
  WHERE entity_id = p_review_task_id
  FOR UPDATE;

  IF v_rev_t.task_functional_class <> 'review' THEN
    RAISE EXCEPTION 'Task % is not a review task (task_functional_class is %)', p_review_task_id, v_rev_t.task_functional_class
      USING ERRCODE = '22023';
  END IF;

  IF v_rev_e.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Illegal state transition: review task % is in % status, expected in_progress', p_review_task_id, v_rev_e.status
      USING ERRCODE = '22023';
  END IF;

  IF NOT (v_actor_id IS NOT NULL AND v_rev_t.assignee_id = v_actor_id) THEN
    RAISE EXCEPTION 'Permission denied: only Actual Owner can complete review (Business Administrators must delegate or release first)'
      USING ERRCODE = '42501';
  END IF;

  -- 1. Complete review task
  UPDATE omc_core.entities
  SET status = 'completed'
  WHERE id = p_review_task_id;

  UPDATE omc_core.tasks
  SET
    completed_at = now(),
    output_data = jsonb_build_object('review_result', p_decision, 'review_comment', COALESCE(p_comment, '')),
    has_task_status = omc_core.task_status_to_iri('completed')
  WHERE entity_id = p_review_task_id;

  -- Recursively cascade exit to all non-final PART_OF descendants (§4.10.4)
  PERFORM omc_core.ht_cascade_exit_subtasks(p_review_task_id, v_actor_id, v_actor_sub, 'complete_review');

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_review_task_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_review_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'complete_review',
      'from_status', 'in_progress',
      'to_status', 'completed',
      'decision', p_decision,
      'comment', COALESCE(p_comment, '')
    )
  );

  PERFORM omc_core.enqueue_webhook_event(
    'task.completed',
    p_review_task_id,
    jsonb_build_object(
      'taskId', p_review_task_id,
      'code', v_rev_e.code,
      'name', v_rev_e.name,
      'operation', 'complete_review',
      'fromStatus', 'in_progress',
      'toStatus', 'completed',
      'actorSub', v_actor_sub,
      'assigneeId', v_rev_t.assignee_id,
      'reason', NULL,
      'faultName', NULL,
      'decision', p_decision,
      'cascadedSubtaskCount', 0
    )
  );

  -- 2. XOR branch
  IF p_decision = 'approved' THEN
    SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_review_task_id;
    RETURN v_row;
  END IF;

  -- Rejected: resolve upstream execution task via DERIVED_FROM edge or custom_attrs
  SELECT r.target_id INTO v_source_task_id
  FROM omc_core.relationships r
  WHERE r.source_id = p_review_task_id
    AND r.relationship_type = 'DERIVED_FROM'
  LIMIT 1;

  IF v_source_task_id IS NULL THEN
    v_source_task_id := (v_rev_e.custom_attrs->>'source_task_id')::uuid;
  END IF;

  IF v_source_task_id IS NOT NULL THEN
    SELECT * INTO v_src_e FROM omc_core.entities WHERE id = v_source_task_id;
    SELECT * INTO v_src_t FROM omc_core.tasks WHERE entity_id = v_source_task_id;
  END IF;

  v_round := COALESCE((v_rev_e.custom_attrs->>'review_round')::int, 1);
  v_next_round := v_round + 1;

  v_maker_id := COALESCE(
    (v_rev_e.custom_attrs->>'maker_id')::uuid,
    v_src_t.assignee_id
  );

  -- Lookup parent task from review task or source task
  SELECT r.target_id INTO v_parent_task_id
  FROM omc_core.relationships r
  WHERE r.source_id = p_review_task_id
    AND r.relationship_type = 'PART_OF'
  LIMIT 1;

  IF v_parent_task_id IS NULL AND v_source_task_id IS NOT NULL THEN
    SELECT r.target_id INTO v_parent_task_id
    FROM omc_core.relationships r
    WHERE r.source_id = v_source_task_id
      AND r.relationship_type = 'PART_OF'
    LIMIT 1;
  END IF;

  -- Initial status for rework task
  IF v_maker_id IS NOT NULL THEN
    v_rework_status := 'reserved';
  ELSE
    v_rework_status := 'ready';
  END IF;

  v_root_code := COALESCE(NULLIF(v_rev_e.custom_attrs->>'root_code', ''), v_src_e.code, v_rev_e.code);
  v_root_name := COALESCE(NULLIF(v_rev_e.custom_attrs->>'root_name', ''), v_src_e.name, v_rev_e.name);

  v_rework_code := v_root_code || '-RWK-' || v_next_round || '-' || substr(md5(random()::text), 1, 4);
  v_rework_name := v_root_name || ' [Rework #' || v_next_round || ']';

  v_rework_attrs := jsonb_build_object(
    'review_round', v_next_round,
    'source_review_id', p_review_task_id,
    'source_task_id', v_source_task_id,
    'maker_id', v_maker_id,
    'root_code', v_root_code,
    'root_name', v_root_name
  );

  INSERT INTO omc_core.entities (
    entity_kind, code, name, description, status, custom_attrs, created_by
  )
  VALUES (
    'task', v_rework_code, v_rework_name, COALESCE(p_comment, ''),
    v_rework_status, v_rework_attrs, v_actor_sub
  )
  RETURNING id INTO v_rework_id;

  INSERT INTO omc_core.tasks (
    entity_id, entity_kind, task_functional_class, priority, assignee_id, context_id,
    task_structural_class, is_skipable,
    has_task_type, has_task_status, has_task_functional_class, has_service_task_implementation
  )
  VALUES (
    v_rework_id, 'task',
    COALESCE(v_src_t.task_functional_class, 'modeling'),
    COALESCE(v_src_t.priority, v_rev_t.priority),
    v_maker_id,
    COALESCE(v_src_t.context_id, v_rev_t.context_id),
    COALESCE(v_src_t.task_structural_class, 'abstract_task'),
    COALESCE(v_src_t.is_skipable, false),
    COALESCE(v_src_t.has_task_type, 'https://lynmio.com/ontology/abstract_task'),
    omc_core.task_status_to_iri(v_rework_status),
    v_src_t.has_task_functional_class,
    v_src_t.has_service_task_implementation
  );

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, used_entity_ids, payload
  )
  VALUES (
    'create',
    v_rework_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[v_rework_id],
    ARRAY[p_review_task_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'operation', 'spawn_rework',
      'code', v_rework_code,
      'initial_status', v_rework_status,
      'review_task_id', p_review_task_id,
      'review_round', v_next_round,
      'assignee_id', v_maker_id
    )
  );

  -- Link (new_rework_task) --[DERIVED_FROM]--> (p_review_task_id)
  INSERT INTO omc_core.relationships (
    source_id, target_id, relationship_type, metadata, created_by
  )
  VALUES (
    v_rework_id, p_review_task_id, 'DERIVED_FROM', '{}'::jsonb, v_actor_sub
  );

  -- Inherit PART_OF parent task if present
  IF v_parent_task_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (
      source_id, target_id, relationship_type, metadata, created_by
    )
    VALUES (
      v_rework_id, v_parent_task_id, 'PART_OF', '{}'::jsonb, v_actor_sub
    );
  END IF;

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = v_rework_id;
  RETURN v_row;
END;
$$;


-- ----------------------------------------------------------------------------
-- 4. Grants & Revocations
-- ----------------------------------------------------------------------------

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

REVOKE ALL ON FUNCTION api.task_protocol_exit(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_protocol_exit(uuid, text) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_protocol_error(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_protocol_error(uuid, text, jsonb) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_complete_and_request_review(uuid, jsonb, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_complete_and_request_review(uuid, jsonb, uuid, boolean) TO studio_artist, studio_director, studio_admin;

REVOKE ALL ON FUNCTION api.task_complete_review(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.task_complete_review(uuid, text, text) TO studio_artist, studio_director, studio_admin;
