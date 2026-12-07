-- migrate:up
-- Detailed field-level PROV-O activity diffs for update_asset, update_task,
-- update_context, and set_entity_external_links.

CREATE OR REPLACE FUNCTION api.update_asset(
  p_id uuid,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_dcc_software text DEFAULT NULL,
  p_usd_path text DEFAULT NULL,
  p_context_id uuid DEFAULT NULL,
  p_custom_attrs jsonb DEFAULT NULL,
  p_clear_context_id boolean DEFAULT false
)
RETURNS api.v1_assets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_old_e omc_core.entities%ROWTYPE;
  v_old_a omc_core.assets%ROWTYPE;
  v_new_e omc_core.entities%ROWTYPE;
  v_new_a omc_core.assets%ROWTYPE;
  v_next_attrs jsonb;
  v_allowed boolean := false;
  v_changes jsonb := '{}'::jsonb;
  v_old_ctx_name text;
  v_new_ctx_name text;
  v_row api.v1_assets;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to update asset'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old_e
  FROM omc_core.entities
  WHERE id = p_id AND entity_kind = 'asset' AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asset % not found', p_id USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_old_a
  FROM omc_core.assets
  WHERE entity_id = p_id;

  v_next_attrs := COALESCE(p_custom_attrs, v_old_e.custom_attrs);

  IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    v_allowed := true;
  ELSIF v_sub IS NOT NULL AND (
    v_old_e.created_by = v_sub
    OR EXISTS (
      SELECT 1
      FROM omc_core.relationships r
      JOIN omc_core.participants p ON p.entity_id = r.target_id
      WHERE r.source_id = p_id
        AND r.relationship_type = 'ASSIGNED_TO'
        AND p.oidc_sub = v_sub
    )
  ) THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot update asset %', p_id
      USING ERRCODE = '42501';
  END IF;

  IF p_custom_attrs IS NOT NULL THEN
    PERFORM omc_core.assert_valid_custom_attrs('asset', v_old_a.asset_type, v_next_attrs);
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  UPDATE omc_core.entities
  SET
    name = COALESCE(p_name, name),
    description = COALESCE(p_description, description),
    custom_attrs = COALESCE(p_custom_attrs, custom_attrs)
  WHERE id = p_id
  RETURNING * INTO v_new_e;

  UPDATE omc_core.assets
  SET
    dcc_software = COALESCE(p_dcc_software, dcc_software),
    usd_path = COALESCE(p_usd_path, usd_path),
    context_id = CASE WHEN p_clear_context_id THEN NULL ELSE COALESCE(p_context_id, context_id) END
  WHERE entity_id = p_id
  RETURNING * INTO v_new_a;

  IF v_new_e.name IS DISTINCT FROM v_old_e.name THEN
    v_changes := v_changes || jsonb_build_object('name', jsonb_build_object('from', v_old_e.name, 'to', v_new_e.name));
  END IF;
  IF v_new_e.description IS DISTINCT FROM v_old_e.description THEN
    v_changes := v_changes || jsonb_build_object('description', jsonb_build_object('from', v_old_e.description, 'to', v_new_e.description));
  END IF;
  IF v_new_a.dcc_software IS DISTINCT FROM v_old_a.dcc_software THEN
    v_changes := v_changes || jsonb_build_object('dcc_software', jsonb_build_object('from', v_old_a.dcc_software, 'to', v_new_a.dcc_software));
  END IF;
  IF v_new_a.usd_path IS DISTINCT FROM v_old_a.usd_path THEN
    v_changes := v_changes || jsonb_build_object('usd_path', jsonb_build_object('from', v_old_a.usd_path, 'to', v_new_a.usd_path));
  END IF;
  IF v_new_a.context_id IS DISTINCT FROM v_old_a.context_id THEN
    SELECT name INTO v_old_ctx_name FROM omc_core.entities WHERE id = v_old_a.context_id;
    SELECT name INTO v_new_ctx_name FROM omc_core.entities WHERE id = v_new_a.context_id;
    v_changes := v_changes || jsonb_build_object(
      'context_id',
      jsonb_build_object('from', v_old_a.context_id, 'to', v_new_a.context_id, 'from_name', v_old_ctx_name, 'to_name', v_new_ctx_name)
    );
  END IF;

  IF v_changes <> '{}'::jsonb THEN
    INSERT INTO omc_core.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
    )
    VALUES (
      'update',
      p_id,
      v_actor_id,
      v_actor_sub,
      ARRAY[p_id],
      jsonb_build_object('entity_kind', 'asset', 'changes', v_changes)
    );
  END IF;

  SELECT * INTO v_row FROM api.v1_assets WHERE id = p_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.update_task(
  p_id uuid,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_priority text DEFAULT NULL,
  p_assignee_id uuid DEFAULT NULL,
  p_start_at timestamptz DEFAULT NULL,
  p_due_at timestamptz DEFAULT NULL,
  p_estimated_hours numeric DEFAULT NULL,
  p_actual_hours numeric DEFAULT NULL,
  p_frame_range text DEFAULT NULL,
  p_custom_attrs jsonb DEFAULT NULL,
  p_defer_until timestamptz DEFAULT NULL,
  p_planned_at timestamptz DEFAULT NULL,
  p_task_kind text DEFAULT NULL,
  p_task_type text DEFAULT NULL,
  p_clear_defer_until boolean DEFAULT false,
  p_clear_planned_at boolean DEFAULT false,
  p_clear_due_at boolean DEFAULT false,
  p_clear_estimated_hours boolean DEFAULT false,
  p_context_id uuid DEFAULT NULL,
  p_clear_context_id boolean DEFAULT false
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
  v_old_e omc_core.entities%ROWTYPE;
  v_old_t omc_core.tasks%ROWTYPE;
  v_new_e omc_core.entities%ROWTYPE;
  v_new_t omc_core.tasks%ROWTYPE;
  v_next_attrs jsonb;
  v_allowed boolean := false;
  v_changes jsonb := '{}'::jsonb;
  v_old_ctx_name text;
  v_new_ctx_name text;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to update task'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old_e
  FROM omc_core.entities
  WHERE id = p_id AND entity_kind = 'task' AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task % not found', p_id USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_old_t
  FROM omc_core.tasks
  WHERE entity_id = p_id;

  v_next_attrs := COALESCE(p_custom_attrs, v_old_e.custom_attrs);

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    v_allowed := true;
  ELSIF v_sub IS NOT NULL AND (
    v_old_e.created_by = v_sub
    OR (v_actor_id IS NOT NULL AND v_old_t.assignee_id = v_actor_id)
    OR EXISTS (
      SELECT 1
      FROM omc_core.relationships r
      JOIN omc_core.participants p ON p.entity_id = r.target_id
      WHERE r.source_id = p_id
        AND r.relationship_type = 'ASSIGNED_TO'
        AND p.oidc_sub = v_sub
    )
  ) THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot update task %', p_id
      USING ERRCODE = '42501';
  END IF;

  IF p_custom_attrs IS NOT NULL OR p_task_type IS NOT NULL THEN
    PERFORM omc_core.assert_valid_custom_attrs(
      'task',
      COALESCE(p_task_type, v_old_t.task_type),
      v_next_attrs
    );
  END IF;

  UPDATE omc_core.entities
  SET
    name = COALESCE(p_name, name),
    description = COALESCE(p_description, description),
    custom_attrs = COALESCE(p_custom_attrs, custom_attrs)
  WHERE id = p_id
  RETURNING * INTO v_new_e;

  UPDATE omc_core.tasks
  SET
    priority = COALESCE(p_priority, priority),
    assignee_id = COALESCE(p_assignee_id, assignee_id),
    context_id = CASE WHEN p_clear_context_id THEN NULL ELSE COALESCE(p_context_id, context_id) END,
    start_at = COALESCE(p_start_at, start_at),
    due_at = CASE WHEN p_clear_due_at THEN NULL ELSE COALESCE(p_due_at, due_at) END,
    estimated_hours = CASE WHEN p_clear_estimated_hours THEN NULL ELSE COALESCE(p_estimated_hours, estimated_hours) END,
    actual_hours = COALESCE(p_actual_hours, actual_hours),
    frame_range = COALESCE(p_frame_range, frame_range),
    defer_until = CASE WHEN p_clear_defer_until THEN NULL ELSE COALESCE(p_defer_until, defer_until) END,
    planned_at = CASE WHEN p_clear_planned_at THEN NULL ELSE COALESCE(p_planned_at, planned_at) END,
    task_kind = COALESCE(p_task_kind, task_kind),
    task_type = COALESCE(p_task_type, task_type)
  WHERE entity_id = p_id
  RETURNING * INTO v_new_t;

  IF v_new_e.name IS DISTINCT FROM v_old_e.name THEN
    v_changes := v_changes || jsonb_build_object('name', jsonb_build_object('from', v_old_e.name, 'to', v_new_e.name));
  END IF;
  IF v_new_e.description IS DISTINCT FROM v_old_e.description THEN
    v_changes := v_changes || jsonb_build_object('description', jsonb_build_object('from', v_old_e.description, 'to', v_new_e.description));
  END IF;
  IF v_new_t.priority IS DISTINCT FROM v_old_t.priority THEN
    v_changes := v_changes || jsonb_build_object('priority', jsonb_build_object('from', v_old_t.priority, 'to', v_new_t.priority));
  END IF;
  IF v_new_t.task_type IS DISTINCT FROM v_old_t.task_type THEN
    v_changes := v_changes || jsonb_build_object('task_type', jsonb_build_object('from', v_old_t.task_type, 'to', v_new_t.task_type));
  END IF;
  IF v_new_t.task_kind IS DISTINCT FROM v_old_t.task_kind THEN
    v_changes := v_changes || jsonb_build_object('task_kind', jsonb_build_object('from', v_old_t.task_kind, 'to', v_new_t.task_kind));
  END IF;
  IF v_new_t.defer_until IS DISTINCT FROM v_old_t.defer_until THEN
    v_changes := v_changes || jsonb_build_object('defer_until', jsonb_build_object('from', v_old_t.defer_until, 'to', v_new_t.defer_until));
  END IF;
  IF v_new_t.planned_at IS DISTINCT FROM v_old_t.planned_at THEN
    v_changes := v_changes || jsonb_build_object('planned_at', jsonb_build_object('from', v_old_t.planned_at, 'to', v_new_t.planned_at));
  END IF;
  IF v_new_t.due_at IS DISTINCT FROM v_old_t.due_at THEN
    v_changes := v_changes || jsonb_build_object('due_at', jsonb_build_object('from', v_old_t.due_at, 'to', v_new_t.due_at));
  END IF;
  IF v_new_t.estimated_hours IS DISTINCT FROM v_old_t.estimated_hours THEN
    v_changes := v_changes || jsonb_build_object('estimated_hours', jsonb_build_object('from', v_old_t.estimated_hours, 'to', v_new_t.estimated_hours));
  END IF;
  IF v_new_t.context_id IS DISTINCT FROM v_old_t.context_id THEN
    SELECT name INTO v_old_ctx_name FROM omc_core.entities WHERE id = v_old_t.context_id;
    SELECT name INTO v_new_ctx_name FROM omc_core.entities WHERE id = v_new_t.context_id;
    v_changes := v_changes || jsonb_build_object(
      'context_id',
      jsonb_build_object('from', v_old_t.context_id, 'to', v_new_t.context_id, 'from_name', v_old_ctx_name, 'to_name', v_new_ctx_name)
    );
  END IF;

  IF v_changes <> '{}'::jsonb THEN
    INSERT INTO omc_core.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
    )
    VALUES (
      'update',
      p_id,
      v_actor_id,
      v_actor_sub,
      ARRAY[p_id],
      jsonb_build_object('entity_kind', 'task', 'changes', v_changes)
    );
  END IF;

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.update_context(
  p_id uuid,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_parent_context_id uuid DEFAULT NULL,
  p_frame_start int DEFAULT NULL,
  p_frame_end int DEFAULT NULL,
  p_fps numeric DEFAULT NULL,
  p_custom_attrs jsonb DEFAULT NULL
)
RETURNS api.v1_contexts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_old_e omc_core.entities%ROWTYPE;
  v_old_c omc_core.contexts%ROWTYPE;
  v_new_e omc_core.entities%ROWTYPE;
  v_new_c omc_core.contexts%ROWTYPE;
  v_next_attrs jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_old_ctx_name text;
  v_new_ctx_name text;
  v_row api.v1_contexts;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_director or higher required to update context'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old_e
  FROM omc_core.entities
  WHERE id = p_id AND entity_kind = 'context' AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Context % not found', p_id USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_old_c
  FROM omc_core.contexts
  WHERE entity_id = p_id;

  v_next_attrs := COALESCE(p_custom_attrs, v_old_e.custom_attrs);

  IF p_custom_attrs IS NOT NULL THEN
    PERFORM omc_core.assert_valid_custom_attrs('context', v_old_c.context_type, v_next_attrs);
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  UPDATE omc_core.entities
  SET
    name = COALESCE(p_name, name),
    description = COALESCE(p_description, description),
    custom_attrs = COALESCE(p_custom_attrs, custom_attrs)
  WHERE id = p_id
  RETURNING * INTO v_new_e;

  UPDATE omc_core.contexts
  SET
    parent_context_id = COALESCE(p_parent_context_id, parent_context_id),
    frame_start = COALESCE(p_frame_start, frame_start),
    frame_end = COALESCE(p_frame_end, frame_end),
    fps = COALESCE(p_fps, fps)
  WHERE entity_id = p_id
  RETURNING * INTO v_new_c;

  IF v_new_e.name IS DISTINCT FROM v_old_e.name THEN
    v_changes := v_changes || jsonb_build_object('name', jsonb_build_object('from', v_old_e.name, 'to', v_new_e.name));
  END IF;
  IF v_new_e.description IS DISTINCT FROM v_old_e.description THEN
    v_changes := v_changes || jsonb_build_object('description', jsonb_build_object('from', v_old_e.description, 'to', v_new_e.description));
  END IF;
  IF v_new_c.parent_context_id IS DISTINCT FROM v_old_c.parent_context_id THEN
    SELECT name INTO v_old_ctx_name FROM omc_core.entities WHERE id = v_old_c.parent_context_id;
    SELECT name INTO v_new_ctx_name FROM omc_core.entities WHERE id = v_new_c.parent_context_id;
    v_changes := v_changes || jsonb_build_object(
      'parent_context_id',
      jsonb_build_object('from', v_old_c.parent_context_id, 'to', v_new_c.parent_context_id, 'from_name', v_old_ctx_name, 'to_name', v_new_ctx_name)
    );
  END IF;
  IF v_new_c.frame_start IS DISTINCT FROM v_old_c.frame_start THEN
    v_changes := v_changes || jsonb_build_object('frame_start', jsonb_build_object('from', v_old_c.frame_start, 'to', v_new_c.frame_start));
  END IF;
  IF v_new_c.frame_end IS DISTINCT FROM v_old_c.frame_end THEN
    v_changes := v_changes || jsonb_build_object('frame_end', jsonb_build_object('from', v_old_c.frame_end, 'to', v_new_c.frame_end));
  END IF;
  IF v_new_c.fps IS DISTINCT FROM v_old_c.fps THEN
    v_changes := v_changes || jsonb_build_object('fps', jsonb_build_object('from', v_old_c.fps, 'to', v_new_c.fps));
  END IF;

  IF v_changes <> '{}'::jsonb THEN
    INSERT INTO omc_core.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
    )
    VALUES (
      'update',
      p_id,
      v_actor_id,
      v_actor_sub,
      ARRAY[p_id],
      jsonb_build_object('entity_kind', 'context', 'changes', v_changes)
    );
  END IF;

  SELECT * INTO v_row FROM api.v1_contexts WHERE id = p_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.set_entity_external_links(
  p_entity_id uuid,
  p_links jsonb
)
RETURNS api.v1_entities
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_kind text;
  v_created_by text;
  v_old_links jsonb;
  v_allowed boolean := false;
  v_links jsonb := COALESCE(p_links, '[]'::jsonb);
  v_added_urls jsonb := '[]'::jsonb;
  v_removed_urls jsonb := '[]'::jsonb;
  v_row api.v1_entities;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_anon cannot update external links'
      USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(v_links) <> 'array' THEN
    RAISE EXCEPTION 'p_links must be a JSON array'
      USING ERRCODE = '22023';
  END IF;

  SELECT e.entity_kind, e.created_by, COALESCE(e.external_links, '[]'::jsonb)
    INTO v_kind, v_created_by, v_old_links
  FROM omc_core.entities e
  WHERE e.id = p_entity_id AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entity % not found', p_entity_id USING ERRCODE = 'P0002';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  IF v_kind = 'participant' THEN
    v_allowed := pg_has_role(v_role, 'studio_admin', 'MEMBER');
  ELSIF v_kind IN ('context', 'distribution_channel') THEN
    v_allowed := pg_has_role(v_role, 'studio_director', 'MEMBER');
  ELSE
    IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
      v_allowed := true;
    ELSIF v_sub IS NOT NULL AND (
      v_created_by = v_sub
      OR EXISTS (
        SELECT 1 FROM omc_core.tasks t
        WHERE t.entity_id = p_entity_id AND v_actor_id IS NOT NULL AND t.assignee_id = v_actor_id
      )
      OR EXISTS (
        SELECT 1
        FROM omc_core.relationships r
        JOIN omc_core.participants p ON p.entity_id = r.target_id
        WHERE r.source_id = p_entity_id
          AND r.relationship_type = 'ASSIGNED_TO'
          AND p.oidc_sub = v_sub
      )
    ) THEN
      v_allowed := true;
    END IF;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot update external links for % %', v_kind, p_entity_id
      USING ERRCODE = '42501';
  END IF;

  UPDATE omc_core.entities
  SET external_links = v_links
  WHERE id = p_entity_id;

  SELECT COALESCE(jsonb_agg(new_item->>'url'), '[]'::jsonb)
    INTO v_added_urls
  FROM jsonb_array_elements(v_links) AS new_item
  WHERE NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_old_links) AS old_item
    WHERE old_item->>'url' = new_item->>'url'
  );

  SELECT COALESCE(jsonb_agg(old_item->>'url'), '[]'::jsonb)
    INTO v_removed_urls
  FROM jsonb_array_elements(v_old_links) AS old_item
  WHERE NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_links) AS new_item
    WHERE new_item->>'url' = old_item->>'url'
  );

  IF jsonb_array_length(v_added_urls) > 0 OR jsonb_array_length(v_removed_urls) > 0 THEN
    INSERT INTO omc_core.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
    )
    VALUES (
      'update',
      p_entity_id,
      v_actor_id,
      v_actor_sub,
      ARRAY[p_entity_id],
      jsonb_build_object(
        'entity_kind', v_kind,
        'action', 'external_links',
        'external_links_count', jsonb_array_length(v_links),
        'added_urls', v_added_urls,
        'removed_urls', v_removed_urls
      )
    );
  END IF;

  SELECT * INTO v_row FROM api.v1_entities WHERE id = p_entity_id;
  RETURN v_row;
END;
$$;

-- migrate:down
-- Functions remain managed by db/functions/0001_api_rpcs.sql.
