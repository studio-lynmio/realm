-- Minimal closed-loop PL/pgSQL RPCs exposed in api schema for PostGraphile v5.
-- All mutating RPCs enforce role/RLS-equivalent authorization, validate extra_properties/custom_data,
-- and record W3C PROV-O provenance in omc_core.prov_activities.

-- ---------------------------------------------------------------------------
-- 0. Method B Legacy-to-Full-IRI Mapping Helpers (Single Source of Truth)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION omc_core.task_type_to_iri(p_structural_class text)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    (
      SELECT sc.concept_iri
      FROM omc_meta.skos_concepts sc
      WHERE sc.scheme_iri = 'https://lynmio.com/ontology/TaskTypeScheme'
        AND sc.notation = COALESCE(p_structural_class, 'abstract_task')
      LIMIT 1
    ),
    'https://lynmio.com/ontology/abstract_task'
  );
$$;

CREATE OR REPLACE FUNCTION omc_core.task_functional_class_to_iri(p_functional_class text)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT sc.concept_iri
  FROM omc_meta.skos_concepts sc
  WHERE sc.scheme_iri = 'https://lynmio.com/ontology/TaskFunctionalClassScheme'
    AND sc.notation = p_functional_class
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION omc_core.service_task_impl_to_iri(p_connector_type text)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT sc.concept_iri
  FROM omc_meta.skos_concepts sc
  WHERE sc.scheme_iri = 'https://lynmio.com/ontology/ServiceTaskImplementationScheme'
    AND sc.notation = p_connector_type
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION omc_core.asset_functional_class_to_iri(p_asset_type text)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT CASE p_asset_type
    WHEN 'character' THEN 'https://lynmio.com/ontology/fc_production_character'
    WHEN 'prop' THEN 'https://lynmio.com/ontology/fc_production_prop'
    WHEN 'environment' THEN 'https://lynmio.com/ontology/fc_production_set_dressing'
    WHEN 'rig' THEN 'https://lynmio.com/ontology/fc_cg_rig'
    WHEN 'model' THEN 'https://lynmio.com/ontology/fc_cg_model'
    WHEN 'shader' THEN 'https://lynmio.com/ontology/fc_shader'
    WHEN 'material' THEN 'https://lynmio.com/ontology/fc_material'
    WHEN 'shot' THEN 'https://lynmio.com/ontology/fc_shot'
    WHEN 'audio' THEN 'https://lynmio.com/ontology/fc_audio_track'
    ELSE (
      SELECT sc.concept_iri
      FROM omc_meta.skos_concepts sc
      WHERE sc.scheme_iri = 'https://lynmio.com/ontology/AssetFunctionalClassScheme'
        AND sc.notation = p_asset_type
      LIMIT 1
    )
  END;
$$;

CREATE OR REPLACE FUNCTION omc_core.context_type_to_iri(p_context_type text)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT CASE p_context_type
    WHEN 'concept' THEN 'https://lynmio.com/ontology/concept_context'
    WHEN 'narrative' THEN 'https://lynmio.com/ontology/narrative_context'
    WHEN 'episode' THEN 'https://lynmio.com/ontology/narrative_context'
    WHEN 'shot' THEN 'https://lynmio.com/ontology/narrative_scene_context'
    WHEN 'sequence' THEN 'https://lynmio.com/ontology/editorial_sequence_context'
    WHEN 'shoot_day' THEN 'https://lynmio.com/ontology/shoot_day_context'
    ELSE COALESCE(
      (
        SELECT sc.concept_iri
        FROM omc_meta.skos_concepts sc
        WHERE sc.scheme_iri = 'https://lynmio.com/ontology/ContextTypeScheme'
          AND sc.notation = p_context_type
        LIMIT 1
      ),
      'https://lynmio.com/ontology/production_context'
    )
  END;
$$;

-- ---------------------------------------------------------------------------
-- 1. api.create_asset
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS api.create_asset(
  text, text, text, text, text, text, uuid, jsonb
);
DROP FUNCTION IF EXISTS api.create_asset(
  text, text, text, text, text, text, uuid, jsonb, text, text, jsonb, jsonb
);

CREATE OR REPLACE FUNCTION api.create_asset(
  p_code text,
  p_name text,
  p_asset_type text,
  p_description text DEFAULT '',
  p_dcc_software text DEFAULT NULL,
  p_usd_path text DEFAULT NULL,
  p_context_id uuid DEFAULT NULL,
  p_has_asset_functional_class text DEFAULT NULL,
  p_has_asset_structural_class text DEFAULT NULL,
  p_extra_properties jsonb DEFAULT '{}'::jsonb,
  p_custom_data jsonb DEFAULT '{}'::jsonb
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
  v_id uuid;
  v_has_func_cls text := COALESCE(p_has_asset_functional_class, omc_core.asset_functional_class_to_iri(p_asset_type));
  v_row api.v1_assets;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to create asset'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  INSERT INTO omc_core.entities (
    entity_kind, code, name, description, status, extra_properties, custom_data, created_by
  )
  VALUES (
    'asset', p_code, p_name, COALESCE(p_description, ''), 'draft',
    COALESCE(p_extra_properties, '{}'::jsonb), COALESCE(p_custom_data, '{}'::jsonb), v_actor_sub
  )
  RETURNING id INTO v_id;

  INSERT INTO omc_core.assets (
    entity_id, entity_kind, asset_type, dcc_software, usd_path, context_id,
    has_asset_functional_class, has_asset_structural_class
  )
  VALUES (
    v_id, 'asset', p_asset_type, p_dcc_software, p_usd_path, p_context_id,
    v_has_func_cls, p_has_asset_structural_class
  );

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, payload
  )
  VALUES (
    'create',
    v_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[v_id],
    jsonb_build_object('entity_kind', 'asset', 'asset_type', p_asset_type, 'code', p_code)
  );

  SELECT * INTO v_row FROM api.v1_assets WHERE id = v_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. api.update_asset
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS api.update_asset(
  uuid, text, text, text, text, uuid, jsonb
);
DROP FUNCTION IF EXISTS api.update_asset(
  uuid, text, text, text, text, uuid, jsonb, boolean
);
DROP FUNCTION IF EXISTS api.update_asset(
  uuid, text, text, text, text, uuid, jsonb, boolean, text, text, jsonb, jsonb
);

CREATE OR REPLACE FUNCTION api.update_asset(
  p_id uuid,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_dcc_software text DEFAULT NULL,
  p_usd_path text DEFAULT NULL,
  p_context_id uuid DEFAULT NULL,
  p_clear_context_id boolean DEFAULT false,
  p_has_asset_functional_class text DEFAULT NULL,
  p_has_asset_structural_class text DEFAULT NULL,
  p_extra_properties jsonb DEFAULT NULL,
  p_custom_data jsonb DEFAULT NULL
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

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  UPDATE omc_core.entities
  SET
    name = COALESCE(p_name, name),
    description = COALESCE(p_description, description),
    extra_properties = COALESCE(p_extra_properties, extra_properties),
    custom_data = COALESCE(p_custom_data, custom_data)
  WHERE id = p_id
  RETURNING * INTO v_new_e;

  UPDATE omc_core.assets
  SET
    dcc_software = COALESCE(p_dcc_software, dcc_software),
    usd_path = COALESCE(p_usd_path, usd_path),
    context_id = CASE WHEN p_clear_context_id THEN NULL ELSE COALESCE(p_context_id, context_id) END,
    has_asset_functional_class = COALESCE(p_has_asset_functional_class, has_asset_functional_class),
    has_asset_structural_class = COALESCE(p_has_asset_structural_class, has_asset_structural_class)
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

-- ---------------------------------------------------------------------------
-- 3. api.create_task
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS api.create_task(
  text, text, text, text, uuid, uuid, timestamptz, timestamptz, numeric, text, jsonb
);

DROP FUNCTION IF EXISTS api.create_task(text, text, text, text, uuid, uuid, timestamptz, timestamptz, numeric, text, jsonb, uuid);
DROP FUNCTION IF EXISTS api.create_task(text, text, text, text, uuid, uuid, timestamptz, timestamptz, numeric, text, jsonb, uuid, timestamptz, timestamptz, text);
DROP FUNCTION IF EXISTS api.create_task(text, text, text, text, uuid, uuid, timestamptz, timestamptz, numeric, text, jsonb, uuid, timestamptz, timestamptz, text, boolean);
DROP FUNCTION IF EXISTS api.create_task(text, text, text, text, uuid, uuid, timestamptz, timestamptz, numeric, text, jsonb, uuid, timestamptz, timestamptz, text, boolean, text);
DROP FUNCTION IF EXISTS api.create_task(text, text, text, text, uuid, uuid, timestamptz, timestamptz, numeric, text, jsonb, uuid, timestamptz, timestamptz, text, boolean, text, text, text, text, text, jsonb, jsonb);

CREATE OR REPLACE FUNCTION api.create_task(
  p_code text,
  p_name text,
  p_priority text DEFAULT 'none',
  p_assignee_id uuid DEFAULT NULL,
  p_context_id uuid DEFAULT NULL,
  p_start_at timestamptz DEFAULT NULL,
  p_due_at timestamptz DEFAULT NULL,
  p_estimated_hours numeric DEFAULT NULL,
  p_frame_range text DEFAULT NULL,
  p_parent_task_id uuid DEFAULT NULL,
  p_defer_until timestamptz DEFAULT NULL,
  p_planned_at timestamptz DEFAULT NULL,
  p_is_skipable boolean DEFAULT false,
  p_has_task_type text DEFAULT 'https://lynmio.com/ontology/abstract_task',
  p_has_task_status text DEFAULT NULL,
  p_has_task_functional_class text DEFAULT NULL,
  p_has_service_task_implementation text DEFAULT NULL,
  p_extra_properties jsonb DEFAULT '{}'::jsonb,
  p_custom_data jsonb DEFAULT '{}'::jsonb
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
  v_id uuid;
  v_rel_id uuid;
  v_initial_status text;
  v_has_task_type text := COALESCE(p_has_task_type, 'https://lynmio.com/ontology/abstract_task');
  v_has_task_status text;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to create task'
      USING ERRCODE = '42501';
  END IF;

  IF p_parent_task_id IS NOT NULL THEN
    PERFORM 1
    FROM omc_core.entities e
    WHERE e.id = p_parent_task_id
      AND e.entity_kind = 'task'
      AND e.deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Parent task % not found', p_parent_task_id
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  IF p_assignee_id IS NOT NULL THEN
    v_initial_status := 'reserved';
  ELSIF p_defer_until IS NOT NULL AND p_defer_until > now() THEN
    v_initial_status := 'created';
  ELSE
    v_initial_status := 'ready';
  END IF;

  v_has_task_status := COALESCE(p_has_task_status, omc_core.task_status_to_iri(v_initial_status));

  INSERT INTO omc_core.entities (
    entity_kind, code, name, description, status, extra_properties, custom_data, created_by
  )
  VALUES (
    'task', p_code, p_name, '', v_initial_status,
    COALESCE(p_extra_properties, '{}'::jsonb), COALESCE(p_custom_data, '{}'::jsonb), v_actor_sub
  )
  RETURNING id INTO v_id;

  INSERT INTO omc_core.tasks (
    entity_id, entity_kind, priority, assignee_id, context_id,
    start_at, due_at, estimated_hours, frame_range, defer_until, planned_at,
    is_skipable,
    has_task_type, has_task_status, has_task_functional_class, has_service_task_implementation
  )
  VALUES (
    v_id, 'task', COALESCE(p_priority, 'none'),
    p_assignee_id, p_context_id, p_start_at, p_due_at, p_estimated_hours, p_frame_range,
    p_defer_until, p_planned_at,
    COALESCE(p_is_skipable, false),
    v_has_task_type, v_has_task_status, p_has_task_functional_class, p_has_service_task_implementation
  );

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, payload
  )
  VALUES (
    'create',
    v_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[v_id],
    jsonb_build_object(
      'entity_kind', 'task',
      'has_task_functional_class', p_has_task_functional_class,
      'has_task_type', v_has_task_type,
      'has_service_task_implementation', p_has_service_task_implementation,
      'code', p_code,
      'initial_status', v_initial_status
    )
  );

  IF p_parent_task_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (
      source_id, target_id, relationship_type, metadata, created_by
    )
    VALUES (
      v_id, p_parent_task_id, 'PART_OF', '{}'::jsonb, v_actor_sub
    )
    RETURNING id INTO v_rel_id;

    INSERT INTO omc_core.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
    )
    VALUES (
      'relationship_link',
      v_id,
      v_actor_id,
      v_actor_sub,
      ARRAY[v_id, p_parent_task_id],
      jsonb_build_object(
        'relationship_id', v_rel_id,
        'relationship_type', 'PART_OF',
        'target_id', p_parent_task_id
      )
    );
  END IF;

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = v_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. api.update_task
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS api.update_task(uuid, text, text, text, uuid, timestamptz, timestamptz, numeric, numeric, text, jsonb);

DROP FUNCTION IF EXISTS api.update_task(
  uuid, text, text, text, uuid, timestamptz, timestamptz, numeric, numeric, text, jsonb, timestamptz, timestamptz, text, text, boolean, boolean, boolean, boolean
);
DROP FUNCTION IF EXISTS api.update_task(
  uuid, text, text, text, uuid, timestamptz, timestamptz, numeric, numeric, text, jsonb, timestamptz, timestamptz, text, text, boolean, boolean, boolean, boolean, uuid, boolean
);
DROP FUNCTION IF EXISTS api.update_task(
  uuid, text, text, text, uuid, timestamptz, timestamptz, numeric, numeric, text, jsonb, timestamptz, timestamptz, text, text, boolean, boolean, boolean, boolean, uuid, boolean, boolean
);
DROP FUNCTION IF EXISTS api.update_task(
  uuid, text, text, text, uuid, timestamptz, timestamptz, numeric, numeric, text, jsonb, timestamptz, timestamptz, text, text, boolean, boolean, boolean, boolean, uuid, boolean, boolean, text, boolean
);
DROP FUNCTION IF EXISTS api.update_task(
  uuid, text, text, text, uuid, timestamptz, timestamptz, numeric, numeric, text, jsonb, timestamptz, timestamptz, text, text, boolean, boolean, boolean, boolean, uuid, boolean, boolean, text, boolean, text, text, text, text, jsonb, jsonb
);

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
  p_defer_until timestamptz DEFAULT NULL,
  p_planned_at timestamptz DEFAULT NULL,
  p_clear_defer_until boolean DEFAULT false,
  p_clear_planned_at boolean DEFAULT false,
  p_clear_due_at boolean DEFAULT false,
  p_clear_estimated_hours boolean DEFAULT false,
  p_context_id uuid DEFAULT NULL,
  p_clear_context_id boolean DEFAULT false,
  p_is_skipable boolean DEFAULT NULL,
  p_has_task_type text DEFAULT NULL,
  p_has_task_status text DEFAULT NULL,
  p_has_task_functional_class text DEFAULT NULL,
  p_has_service_task_implementation text DEFAULT NULL,
  p_clear_has_service_task_implementation boolean DEFAULT false,
  p_extra_properties jsonb DEFAULT NULL,
  p_custom_data jsonb DEFAULT NULL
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

  IF p_assignee_id IS NOT NULL AND p_assignee_id IS DISTINCT FROM v_old_t.assignee_id THEN
    RAISE EXCEPTION 'Task owner cannot be updated directly; use WS-HumanTask claim/release/delegate/nominate RPCs'
      USING ERRCODE = '42501';
  END IF;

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

  UPDATE omc_core.entities
  SET
    name = COALESCE(p_name, name),
    description = COALESCE(p_description, description),
    extra_properties = COALESCE(p_extra_properties, extra_properties),
    custom_data = COALESCE(p_custom_data, custom_data)
  WHERE id = p_id
  RETURNING * INTO v_new_e;

  UPDATE omc_core.tasks
  SET
    priority = COALESCE(p_priority, priority),
    context_id = CASE WHEN p_clear_context_id THEN NULL ELSE COALESCE(p_context_id, context_id) END,
    start_at = COALESCE(p_start_at, start_at),
    due_at = CASE WHEN p_clear_due_at THEN NULL ELSE COALESCE(p_due_at, due_at) END,
    estimated_hours = CASE WHEN p_clear_estimated_hours THEN NULL ELSE COALESCE(p_estimated_hours, estimated_hours) END,
    actual_hours = COALESCE(p_actual_hours, actual_hours),
    frame_range = COALESCE(p_frame_range, frame_range),
    defer_until = CASE WHEN p_clear_defer_until THEN NULL ELSE COALESCE(p_defer_until, defer_until) END,
    planned_at = CASE WHEN p_clear_planned_at THEN NULL ELSE COALESCE(p_planned_at, planned_at) END,
    is_skipable = COALESCE(p_is_skipable, is_skipable),
    has_task_type = COALESCE(p_has_task_type, has_task_type),
    has_task_status = COALESCE(p_has_task_status, has_task_status),
    has_task_functional_class = COALESCE(p_has_task_functional_class, has_task_functional_class),
    has_service_task_implementation = CASE
      WHEN COALESCE(p_has_task_type, has_task_type) <> 'https://lynmio.com/ontology/service_task' THEN NULL
      WHEN p_clear_has_service_task_implementation THEN NULL
      ELSE COALESCE(p_has_service_task_implementation, has_service_task_implementation)
    END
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
  IF v_new_t.has_task_functional_class IS DISTINCT FROM v_old_t.has_task_functional_class THEN
    v_changes := v_changes || jsonb_build_object('has_task_functional_class', jsonb_build_object('from', v_old_t.has_task_functional_class, 'to', v_new_t.has_task_functional_class));
  END IF;
  IF v_new_t.has_task_type IS DISTINCT FROM v_old_t.has_task_type THEN
    v_changes := v_changes || jsonb_build_object('has_task_type', jsonb_build_object('from', v_old_t.has_task_type, 'to', v_new_t.has_task_type));
  END IF;
  IF v_new_t.has_service_task_implementation IS DISTINCT FROM v_old_t.has_service_task_implementation THEN
    v_changes := v_changes || jsonb_build_object('has_service_task_implementation', jsonb_build_object('from', v_old_t.has_service_task_implementation, 'to', v_new_t.has_service_task_implementation));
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
  IF v_new_t.is_skipable IS DISTINCT FROM v_old_t.is_skipable THEN
    v_changes := v_changes || jsonb_build_object('is_skipable', jsonb_build_object('from', v_old_t.is_skipable, 'to', v_new_t.is_skipable));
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

-- ---------------------------------------------------------------------------
-- 5. api.create_context
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS api.create_context(
  text, text, text, uuid, int, int, numeric, jsonb
);
DROP FUNCTION IF EXISTS api.create_context(
  text, text, text, uuid, int, int, numeric, jsonb, text, jsonb, jsonb
);

CREATE OR REPLACE FUNCTION api.create_context(
  p_code text,
  p_name text,
  p_context_type text,
  p_parent_context_id uuid DEFAULT NULL,
  p_frame_start int DEFAULT NULL,
  p_frame_end int DEFAULT NULL,
  p_fps numeric DEFAULT NULL,
  p_has_context_type text DEFAULT NULL,
  p_extra_properties jsonb DEFAULT '{}'::jsonb,
  p_custom_data jsonb DEFAULT '{}'::jsonb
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
  v_id uuid;
  v_has_ctx_type text := COALESCE(p_has_context_type, omc_core.context_type_to_iri(p_context_type));
  v_row api.v1_contexts;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_director or higher required to create context'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  INSERT INTO omc_core.entities (
    entity_kind, code, name, description, status, extra_properties, custom_data, created_by
  )
  VALUES (
    'context', p_code, p_name, '', 'planned',
    COALESCE(p_extra_properties, '{}'::jsonb), COALESCE(p_custom_data, '{}'::jsonb), v_actor_sub
  )
  RETURNING id INTO v_id;

  INSERT INTO omc_core.contexts (
    entity_id, entity_kind, context_type, parent_context_id, frame_start, frame_end, fps, has_context_type
  )
  VALUES (
    v_id, 'context', p_context_type, p_parent_context_id, p_frame_start, p_frame_end, p_fps, v_has_ctx_type
  );

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, payload
  )
  VALUES (
    'create',
    v_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[v_id],
    jsonb_build_object('entity_kind', 'context', 'context_type', p_context_type, 'code', p_code)
  );

  SELECT * INTO v_row FROM api.v1_contexts WHERE id = v_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. api.update_context
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS api.update_context(
  uuid, text, text, uuid, int, int, numeric, jsonb
);
DROP FUNCTION IF EXISTS api.update_context(
  uuid, text, text, uuid, int, int, numeric, jsonb, text, jsonb, jsonb
);

CREATE OR REPLACE FUNCTION api.update_context(
  p_id uuid,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_parent_context_id uuid DEFAULT NULL,
  p_frame_start int DEFAULT NULL,
  p_frame_end int DEFAULT NULL,
  p_fps numeric DEFAULT NULL,
  p_has_context_type text DEFAULT NULL,
  p_extra_properties jsonb DEFAULT NULL,
  p_custom_data jsonb DEFAULT NULL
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

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  UPDATE omc_core.entities
  SET
    name = COALESCE(p_name, name),
    description = COALESCE(p_description, description),
    extra_properties = COALESCE(p_extra_properties, extra_properties),
    custom_data = COALESCE(p_custom_data, custom_data)
  WHERE id = p_id
  RETURNING * INTO v_new_e;

  UPDATE omc_core.contexts
  SET
    parent_context_id = COALESCE(p_parent_context_id, parent_context_id),
    frame_start = COALESCE(p_frame_start, frame_start),
    frame_end = COALESCE(p_frame_end, frame_end),
    fps = COALESCE(p_fps, fps),
    has_context_type = COALESCE(p_has_context_type, has_context_type)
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

-- ---------------------------------------------------------------------------
-- 7. api.transition_entity_status
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.transition_entity_status(
  p_entity_id uuid,
  p_to_status text,
  p_reason text DEFAULT ''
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
  v_from_status text;
  v_created_by text;
  v_is_owner_or_assignee boolean := false;
  v_valid_transition boolean := false;
  v_row api.v1_entities;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_anon cannot transition entity status'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.entity_kind, e.status, e.created_by
    INTO v_kind, v_from_status, v_created_by
  FROM omc_core.entities e
  WHERE e.id = p_entity_id AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entity % not found', p_entity_id USING ERRCODE = 'P0002';
  END IF;

  IF v_from_status = p_to_status THEN
    SELECT * INTO v_row FROM api.v1_entities WHERE id = p_entity_id;
    RETURN v_row;
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  IF v_sub IS NOT NULL THEN
    v_is_owner_or_assignee := (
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
    );
  END IF;

  IF v_kind = 'asset' THEN
    v_valid_transition := (
      (v_from_status = 'draft' AND p_to_status IN ('in_progress', 'archived')) OR
      (v_from_status = 'in_progress' AND p_to_status IN ('in_review', 'archived')) OR
      (v_from_status = 'in_review' AND p_to_status IN ('approved', 'in_progress', 'archived')) OR
      (v_from_status = 'approved' AND p_to_status IN ('published', 'in_progress', 'archived')) OR
      (v_from_status = 'published' AND p_to_status = 'archived') OR
      (v_from_status = 'archived' AND p_to_status = 'draft')
    );
    IF NOT v_valid_transition THEN
      RAISE EXCEPTION 'Invalid asset status transition: % -> %', v_from_status, p_to_status
        USING ERRCODE = '22023';
    END IF;
    IF v_from_status = 'archived' AND p_to_status = 'draft' THEN
      IF NOT pg_has_role(v_role, 'studio_admin', 'MEMBER') THEN
        RAISE EXCEPTION 'Permission denied: only studio_admin can restore archived asset'
          USING ERRCODE = '42501';
      END IF;
    ELSIF (v_from_status = 'draft' AND p_to_status = 'in_progress')
       OR (v_from_status = 'in_progress' AND p_to_status = 'in_review') THEN
      IF NOT (pg_has_role(v_role, 'studio_director', 'MEMBER') OR v_is_owner_or_assignee) THEN
        RAISE EXCEPTION 'Permission denied: artist can only advance own/assigned asset'
          USING ERRCODE = '42501';
      END IF;
    ELSE
      IF NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
        RAISE EXCEPTION 'Permission denied: studio_director or higher required for asset transition % -> %', v_from_status, p_to_status
          USING ERRCODE = '42501';
      END IF;
    END IF;

  ELSIF v_kind = 'task' THEN
    RAISE EXCEPTION 'Task status is read-only; use WS-HumanTask participant or coordination RPCs'
      USING ERRCODE = '42501';

  ELSIF v_kind = 'context' THEN
    IF p_to_status NOT IN ('planned', 'active', 'locked', 'completed', 'archived') THEN
      RAISE EXCEPTION 'Invalid context status: %', p_to_status USING ERRCODE = '22023';
    END IF;
    IF NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
      RAISE EXCEPTION 'Permission denied: studio_director or higher required for context status transition'
        USING ERRCODE = '42501';
    END IF;

  ELSIF v_kind = 'distribution_channel' THEN
    IF p_to_status NOT IN ('planned', 'submitted', 'live', 'deprecated', 'archived') THEN
      RAISE EXCEPTION 'Invalid distribution_channel status: %', p_to_status USING ERRCODE = '22023';
    END IF;
    IF NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
      RAISE EXCEPTION 'Permission denied: studio_director or higher required for distribution_channel status transition'
        USING ERRCODE = '42501';
    END IF;

  ELSIF v_kind = 'document' THEN
    IF p_to_status NOT IN ('draft', 'active', 'archived') THEN
      RAISE EXCEPTION 'Invalid document status: %', p_to_status USING ERRCODE = '22023';
    END IF;
    IF NOT (pg_has_role(v_role, 'studio_director', 'MEMBER') OR v_created_by = v_sub) THEN
      RAISE EXCEPTION 'Permission denied: artist can only transition own document'
        USING ERRCODE = '42501';
    END IF;

  ELSIF v_kind = 'participant' THEN
    IF p_to_status NOT IN ('active', 'inactive', 'archived') THEN
      RAISE EXCEPTION 'Invalid participant status: %', p_to_status USING ERRCODE = '22023';
    END IF;
    IF NOT pg_has_role(v_role, 'studio_admin', 'MEMBER') THEN
      RAISE EXCEPTION 'Permission denied: studio_admin required for participant status transition'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_kind != 'task' THEN
    PERFORM omc_core.assert_stage_gate(p_entity_id, p_to_status);
  END IF;

  UPDATE omc_core.entities
  SET status = p_to_status
  WHERE id = p_entity_id;

  IF v_kind = 'task' THEN
    IF p_to_status = 'completed' THEN
      UPDATE omc_core.tasks
      SET completed_at = now()
      WHERE entity_id = p_entity_id;
    ELSIF v_from_status = 'completed' AND p_to_status <> 'completed' THEN
      UPDATE omc_core.tasks
      SET completed_at = NULL
      WHERE entity_id = p_entity_id;
    END IF;
  END IF;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'status_transition',
    p_entity_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_entity_id],
    jsonb_build_object(
      'entity_kind', v_kind,
      'from_status', v_from_status,
      'to_status', p_to_status,
      'reason', COALESCE(p_reason, '')
    )
  );

  SELECT * INTO v_row FROM api.v1_entities WHERE id = p_entity_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 14. api.move_context
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.move_context(
  p_context_id uuid,
  p_new_parent_context_id uuid DEFAULT NULL,
  p_sort_order double precision DEFAULT NULL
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
  v_created_by text;
  v_allowed boolean := false;
  v_is_cycle boolean := false;
  v_row api.v1_contexts;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to move context'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.created_by
    INTO v_created_by
  FROM omc_core.entities e
  JOIN omc_core.contexts c ON c.entity_id = e.id
  WHERE e.id = p_context_id AND e.entity_kind = 'context' AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Context % not found', p_context_id USING ERRCODE = 'P0002';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    v_allowed := true;
  ELSIF v_sub IS NOT NULL AND v_created_by = v_sub THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot move context %', p_context_id
      USING ERRCODE = '42501';
  END IF;

  IF p_new_parent_context_id IS NOT NULL THEN
    IF p_new_parent_context_id = p_context_id THEN
      RAISE EXCEPTION 'Cannot move context % under itself', p_context_id
        USING ERRCODE = '22023';
    END IF;

    PERFORM 1
    FROM omc_core.entities e
    WHERE e.id = p_new_parent_context_id
      AND e.entity_kind = 'context'
      AND e.deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target parent context % not found', p_new_parent_context_id
        USING ERRCODE = 'P0002';
    END IF;

    WITH RECURSIVE ancestors AS (
      SELECT p_new_parent_context_id AS id, ARRAY[p_new_parent_context_id] AS path

      UNION ALL

      SELECT next_parent.parent_id AS id, a.path || next_parent.parent_id
      FROM ancestors a
      CROSS JOIN LATERAL (
        SELECT c.parent_context_id AS parent_id
        FROM omc_core.contexts c
        WHERE c.entity_id = a.id
          AND c.parent_context_id IS NOT NULL
        UNION
        SELECT r.target_id AS parent_id
        FROM omc_core.relationships r
        WHERE r.source_id = a.id
          AND r.relationship_type = 'PART_OF'
      ) next_parent
      WHERE NOT (next_parent.parent_id = ANY(a.path))
    )
    SELECT EXISTS (
      SELECT 1 FROM ancestors WHERE id = p_context_id
    ) INTO v_is_cycle;

    IF v_is_cycle THEN
      RAISE EXCEPTION 'Cycle detected: cannot move context % under its descendant %', p_context_id, p_new_parent_context_id
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE omc_core.contexts
  SET parent_context_id = p_new_parent_context_id,
      sort_order = COALESCE(p_sort_order, sort_order)
  WHERE entity_id = p_context_id;

  DELETE FROM omc_core.relationships
  WHERE source_id = p_context_id
    AND relationship_type = 'PART_OF';

  IF p_new_parent_context_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (
      source_id, target_id, relationship_type, metadata, created_by
    )
    VALUES (
      p_context_id, p_new_parent_context_id, 'PART_OF', '{}'::jsonb, v_actor_sub
    );
  END IF;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'update',
    p_context_id,
    v_actor_id,
    v_actor_sub,
    CASE
      WHEN p_new_parent_context_id IS NOT NULL THEN ARRAY[p_context_id, p_new_parent_context_id]
      ELSE ARRAY[p_context_id]
    END,
    jsonb_build_object(
      'entity_kind', 'context',
      'action', 'move_context',
      'new_parent_context_id', p_new_parent_context_id,
      'sort_order', p_sort_order
    )
  );

  SELECT * INTO v_row FROM api.v1_contexts WHERE id = p_context_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 15. api.set_entity_notes
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.set_entity_notes(
  p_entity_id uuid,
  p_notes text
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
  v_allowed boolean := false;
  v_notes text := COALESCE(p_notes, '');
  v_row api.v1_entities;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_anon cannot update notes'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.entity_kind, e.created_by
    INTO v_kind, v_created_by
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
    RAISE EXCEPTION 'Permission denied: caller cannot update notes for % %', v_kind, p_entity_id
      USING ERRCODE = '42501';
  END IF;

  UPDATE omc_core.entities
  SET notes = v_notes
  WHERE id = p_entity_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'update',
    p_entity_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_entity_id],
    jsonb_build_object('entity_kind', v_kind, 'action', 'set_entity_notes', 'notes_length', length(v_notes))
  );

  SELECT * INTO v_row FROM api.v1_entities WHERE id = p_entity_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. api.link_entities
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.link_entities(
  p_source_id uuid,
  p_target_id uuid,
  p_relationship_type text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS api.v1_relationships
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_rel_id uuid;
  v_row api.v1_relationships;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to link entities'
      USING ERRCODE = '42501';
  END IF;

  IF p_relationship_type = 'ASSIGNED_TO'
     AND NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_director or higher required to create ASSIGNED_TO relationship'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  INSERT INTO omc_core.relationships (
    source_id, target_id, relationship_type, metadata, created_by
  )
  VALUES (
    p_source_id, p_target_id, p_relationship_type, COALESCE(p_metadata, '{}'::jsonb), v_actor_sub
  )
  RETURNING id INTO v_rel_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'relationship_link',
    p_source_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_source_id, p_target_id],
    jsonb_build_object(
      'relationship_id', v_rel_id,
      'relationship_type', p_relationship_type,
      'target_id', p_target_id
    )
  );

  SELECT * INTO v_row FROM api.v1_relationships WHERE id = v_rel_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 9. api.unlink_entities
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.unlink_entities(
  p_relationship_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_source_id uuid;
  v_target_id uuid;
  v_rel_type text;
  v_created_by text;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to unlink entities'
      USING ERRCODE = '42501';
  END IF;

  SELECT r.source_id, r.target_id, r.relationship_type, r.created_by
    INTO v_source_id, v_target_id, v_rel_type, v_created_by
  FROM omc_core.relationships r
  WHERE r.id = p_relationship_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_rel_type = 'ASSIGNED_TO'
     AND NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_director or higher required to unlink ASSIGNED_TO relationship'
      USING ERRCODE = '42501';
  END IF;

  IF NOT (
    pg_has_role(v_role, 'studio_director', 'MEMBER')
    OR (v_sub IS NOT NULL AND v_created_by = v_sub)
  ) THEN
    RAISE EXCEPTION 'Permission denied: caller cannot unlink relationship %', p_relationship_id
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  DELETE FROM omc_core.relationships WHERE id = p_relationship_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'relationship_unlink',
    v_source_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[v_source_id, v_target_id],
    jsonb_build_object(
      'relationship_id', p_relationship_id,
      'relationship_type', v_rel_type,
      'target_id', v_target_id
    )
  );

  RETURN true;
END;
$$;

-- ---------------------------------------------------------------------------
-- 10. api.get_entity_neighborhood
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.get_entity_neighborhood(
  p_root_id uuid,
  p_max_hops int DEFAULT 2,
  p_relationship_types text[] DEFAULT NULL
)
RETURNS TABLE (
  node_id uuid,
  entity_kind text,
  code text,
  name text,
  status text,
  hop int,
  edge_id uuid,
  source_id uuid,
  target_id uuid,
  relationship_type text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = api, omc_core, public, pg_temp
AS $$
  WITH RECURSIVE walk AS (
    SELECT
      e.id AS node_id,
      0 AS hop,
      NULL::uuid AS edge_id,
      NULL::uuid AS source_id,
      NULL::uuid AS target_id,
      NULL::text AS relationship_type,
      ARRAY[e.id] AS visited
    FROM api.v1_entities e
    WHERE e.id = p_root_id
      AND e.deleted_at IS NULL

    UNION ALL

    SELECT
      CASE WHEN r.source_id = w.node_id THEN r.target_id ELSE r.source_id END AS node_id,
      w.hop + 1 AS hop,
      r.id AS edge_id,
      r.source_id,
      r.target_id,
      r.relationship_type,
      w.visited || (CASE WHEN r.source_id = w.node_id THEN r.target_id ELSE r.source_id END)
    FROM walk w
    JOIN api.v1_relationships r
      ON r.source_id = w.node_id OR r.target_id = w.node_id
    WHERE w.hop < LEAST(GREATEST(COALESCE(p_max_hops, 2), 1), 5)
      AND (p_relationship_types IS NULL OR r.relationship_type = ANY(p_relationship_types))
      AND NOT ((CASE WHEN r.source_id = w.node_id THEN r.target_id ELSE r.source_id END) = ANY(w.visited))
  )
  SELECT
    w.node_id,
    e.entity_kind,
    e.code,
    e.name,
    e.status,
    w.hop,
    w.edge_id,
    w.source_id,
    w.target_id,
    w.relationship_type
  FROM walk w
  JOIN api.v1_entities e ON e.id = w.node_id
  WHERE e.deleted_at IS NULL;
$$;

-- ---------------------------------------------------------------------------
-- 10b. api.move_task
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.move_task(
  p_task_id uuid,
  p_new_parent_task_id uuid DEFAULT NULL,
  p_sort_order double precision DEFAULT NULL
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
  v_created_by text;
  v_assignee_id uuid;
  v_allowed boolean := false;
  v_is_cycle boolean := false;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to move task'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.created_by, t.assignee_id
    INTO v_created_by, v_assignee_id
  FROM omc_core.entities e
  JOIN omc_core.tasks t ON t.entity_id = e.id
  WHERE e.id = p_task_id AND e.entity_kind = 'task' AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task % not found', p_task_id USING ERRCODE = 'P0002';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    v_allowed := true;
  ELSIF v_sub IS NOT NULL AND (
    v_created_by = v_sub
    OR (v_actor_id IS NOT NULL AND v_assignee_id = v_actor_id)
    OR EXISTS (
      SELECT 1
      FROM omc_core.relationships r
      JOIN omc_core.participants p ON p.entity_id = r.target_id
      WHERE r.source_id = p_task_id
        AND r.relationship_type = 'ASSIGNED_TO'
        AND p.oidc_sub = v_sub
    )
  ) THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot move task %', p_task_id
      USING ERRCODE = '42501';
  END IF;

  IF p_new_parent_task_id IS NOT NULL THEN
    IF p_new_parent_task_id = p_task_id THEN
      RAISE EXCEPTION 'Cannot move task % under itself', p_task_id
        USING ERRCODE = '22023';
    END IF;

    PERFORM 1
    FROM omc_core.entities e
    WHERE e.id = p_new_parent_task_id
      AND e.entity_kind = 'task'
      AND e.deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target parent task % not found', p_new_parent_task_id
        USING ERRCODE = 'P0002';
    END IF;

    WITH RECURSIVE descendants AS (
      SELECT r.source_id AS id, ARRAY[p_task_id, r.source_id] AS path
      FROM omc_core.relationships r
      WHERE r.target_id = p_task_id
        AND r.relationship_type = 'PART_OF'

      UNION ALL

      SELECT r.source_id AS id, d.path || r.source_id
      FROM descendants d
      JOIN omc_core.relationships r
        ON r.target_id = d.id
       AND r.relationship_type = 'PART_OF'
      WHERE NOT (r.source_id = ANY(d.path))
    )
    SELECT EXISTS (
      SELECT 1 FROM descendants WHERE id = p_new_parent_task_id
    ) INTO v_is_cycle;

    IF v_is_cycle THEN
      RAISE EXCEPTION 'Cycle detected: cannot move task % under its descendant %', p_task_id, p_new_parent_task_id
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_sort_order IS NOT NULL THEN
    UPDATE omc_core.tasks
    SET sort_order = p_sort_order
    WHERE entity_id = p_task_id;
  END IF;

  DELETE FROM omc_core.relationships
  WHERE source_id = p_task_id
    AND relationship_type = 'PART_OF';

  IF p_new_parent_task_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (
      source_id, target_id, relationship_type, metadata, created_by
    )
    VALUES (
      p_task_id, p_new_parent_task_id, 'PART_OF', '{}'::jsonb, v_actor_sub
    );
  END IF;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'update',
    p_task_id,
    v_actor_id,
    v_actor_sub,
    CASE
      WHEN p_new_parent_task_id IS NOT NULL THEN ARRAY[p_task_id, p_new_parent_task_id]
      ELSE ARRAY[p_task_id]
    END,
    jsonb_build_object(
      'entity_kind', 'task',
      'action', 'move_task',
      'new_parent_task_id', p_new_parent_task_id,
      'sort_order', p_sort_order
    )
  );

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = p_task_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 10c. api.set_entity_archived
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.set_entity_archived(
  p_entity_id uuid,
  p_archived boolean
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
  v_allowed boolean := false;
  v_row api.v1_entities;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_anon cannot archive entities'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.entity_kind, e.created_by
    INTO v_kind, v_created_by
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
    RAISE EXCEPTION 'Permission denied: caller cannot archive % %', v_kind, p_entity_id
      USING ERRCODE = '42501';
  END IF;

  UPDATE omc_core.entities
  SET archived_at = CASE WHEN p_archived THEN now() ELSE NULL END
  WHERE id = p_entity_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'archive',
    p_entity_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_entity_id],
    jsonb_build_object('entity_kind', v_kind, 'archived', p_archived)
  );

  SELECT * INTO v_row FROM api.v1_entities WHERE id = p_entity_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 14. api.move_context
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.move_context(
  p_context_id uuid,
  p_new_parent_context_id uuid DEFAULT NULL,
  p_sort_order double precision DEFAULT NULL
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
  v_created_by text;
  v_allowed boolean := false;
  v_is_cycle boolean := false;
  v_row api.v1_contexts;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to move context'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.created_by
    INTO v_created_by
  FROM omc_core.entities e
  JOIN omc_core.contexts c ON c.entity_id = e.id
  WHERE e.id = p_context_id AND e.entity_kind = 'context' AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Context % not found', p_context_id USING ERRCODE = 'P0002';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    v_allowed := true;
  ELSIF v_sub IS NOT NULL AND v_created_by = v_sub THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot move context %', p_context_id
      USING ERRCODE = '42501';
  END IF;

  IF p_new_parent_context_id IS NOT NULL THEN
    IF p_new_parent_context_id = p_context_id THEN
      RAISE EXCEPTION 'Cannot move context % under itself', p_context_id
        USING ERRCODE = '22023';
    END IF;

    PERFORM 1
    FROM omc_core.entities e
    WHERE e.id = p_new_parent_context_id
      AND e.entity_kind = 'context'
      AND e.deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target parent context % not found', p_new_parent_context_id
        USING ERRCODE = 'P0002';
    END IF;

    WITH RECURSIVE ancestors AS (
      SELECT p_new_parent_context_id AS id, ARRAY[p_new_parent_context_id] AS path

      UNION ALL

      SELECT next_parent.parent_id AS id, a.path || next_parent.parent_id
      FROM ancestors a
      CROSS JOIN LATERAL (
        SELECT c.parent_context_id AS parent_id
        FROM omc_core.contexts c
        WHERE c.entity_id = a.id
          AND c.parent_context_id IS NOT NULL
        UNION
        SELECT r.target_id AS parent_id
        FROM omc_core.relationships r
        WHERE r.source_id = a.id
          AND r.relationship_type = 'PART_OF'
      ) next_parent
      WHERE NOT (next_parent.parent_id = ANY(a.path))
    )
    SELECT EXISTS (
      SELECT 1 FROM ancestors WHERE id = p_context_id
    ) INTO v_is_cycle;

    IF v_is_cycle THEN
      RAISE EXCEPTION 'Cycle detected: cannot move context % under its descendant %', p_context_id, p_new_parent_context_id
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE omc_core.contexts
  SET parent_context_id = p_new_parent_context_id,
      sort_order = COALESCE(p_sort_order, sort_order)
  WHERE entity_id = p_context_id;

  DELETE FROM omc_core.relationships
  WHERE source_id = p_context_id
    AND relationship_type = 'PART_OF';

  IF p_new_parent_context_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (
      source_id, target_id, relationship_type, metadata, created_by
    )
    VALUES (
      p_context_id, p_new_parent_context_id, 'PART_OF', '{}'::jsonb, v_actor_sub
    );
  END IF;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'update',
    p_context_id,
    v_actor_id,
    v_actor_sub,
    CASE
      WHEN p_new_parent_context_id IS NOT NULL THEN ARRAY[p_context_id, p_new_parent_context_id]
      ELSE ARRAY[p_context_id]
    END,
    jsonb_build_object(
      'entity_kind', 'context',
      'action', 'move_context',
      'new_parent_context_id', p_new_parent_context_id,
      'sort_order', p_sort_order
    )
  );

  SELECT * INTO v_row FROM api.v1_contexts WHERE id = p_context_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 15. api.set_entity_notes
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.set_entity_notes(
  p_entity_id uuid,
  p_notes text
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
  v_allowed boolean := false;
  v_notes text := COALESCE(p_notes, '');
  v_row api.v1_entities;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_anon cannot update notes'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.entity_kind, e.created_by
    INTO v_kind, v_created_by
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
    RAISE EXCEPTION 'Permission denied: caller cannot update notes for % %', v_kind, p_entity_id
      USING ERRCODE = '42501';
  END IF;

  UPDATE omc_core.entities
  SET notes = v_notes
  WHERE id = p_entity_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'update',
    p_entity_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_entity_id],
    jsonb_build_object('entity_kind', v_kind, 'action', 'set_entity_notes', 'notes_length', length(v_notes))
  );

  SELECT * INTO v_row FROM api.v1_entities WHERE id = p_entity_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 10d. api.soft_delete_entity
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.soft_delete_entity(
  p_entity_id uuid
)
RETURNS boolean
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
  v_allowed boolean := false;
  v_now timestamptz := now();
  v_deleted_ids uuid[];
  v_deleted_count int := 0;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_anon cannot delete entities'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.entity_kind, e.created_by
    INTO v_kind, v_created_by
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
    RAISE EXCEPTION 'Permission denied: caller cannot delete % %', v_kind, p_entity_id
      USING ERRCODE = '42501';
  END IF;

  WITH RECURSIVE descendants AS (
    SELECT p_entity_id AS id
    UNION
    SELECT edges.child_id AS id
    FROM (
      SELECT r.source_id AS child_id, r.target_id AS parent_id
      FROM omc_core.relationships r
      WHERE r.relationship_type = 'PART_OF'
      UNION ALL
      SELECT doc.entity_id AS child_id, doc.parent_doc_id AS parent_id
      FROM omc_core.documents doc
      WHERE doc.parent_doc_id IS NOT NULL
      UNION ALL
      SELECT ctx.entity_id AS child_id, ctx.parent_context_id AS parent_id
      FROM omc_core.contexts ctx
      WHERE ctx.parent_context_id IS NOT NULL
    ) edges
    JOIN descendants d ON edges.parent_id = d.id
  ),
  updated AS (
    UPDATE omc_core.entities e
    SET deleted_at = v_now
    FROM descendants d
    WHERE e.id = d.id
      AND e.deleted_at IS NULL
    RETURNING e.id
  )
  SELECT array_agg(id), count(*)::int
    INTO v_deleted_ids, v_deleted_count
  FROM updated;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'archive',
    p_entity_id,
    v_actor_id,
    v_actor_sub,
    COALESCE(v_deleted_ids, ARRAY[p_entity_id]),
    jsonb_build_object(
      'action', 'soft_delete',
      'entity_kind', v_kind,
      'root_id', p_entity_id,
      'deleted_count', v_deleted_count
    )
  );

  RETURN true;
END;
$$;

-- ---------------------------------------------------------------------------
-- 10e. api.set_entity_external_links
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 14. api.move_context
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.move_context(
  p_context_id uuid,
  p_new_parent_context_id uuid DEFAULT NULL,
  p_sort_order double precision DEFAULT NULL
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
  v_created_by text;
  v_allowed boolean := false;
  v_is_cycle boolean := false;
  v_row api.v1_contexts;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to move context'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.created_by
    INTO v_created_by
  FROM omc_core.entities e
  JOIN omc_core.contexts c ON c.entity_id = e.id
  WHERE e.id = p_context_id AND e.entity_kind = 'context' AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Context % not found', p_context_id USING ERRCODE = 'P0002';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    v_allowed := true;
  ELSIF v_sub IS NOT NULL AND v_created_by = v_sub THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot move context %', p_context_id
      USING ERRCODE = '42501';
  END IF;

  IF p_new_parent_context_id IS NOT NULL THEN
    IF p_new_parent_context_id = p_context_id THEN
      RAISE EXCEPTION 'Cannot move context % under itself', p_context_id
        USING ERRCODE = '22023';
    END IF;

    PERFORM 1
    FROM omc_core.entities e
    WHERE e.id = p_new_parent_context_id
      AND e.entity_kind = 'context'
      AND e.deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target parent context % not found', p_new_parent_context_id
        USING ERRCODE = 'P0002';
    END IF;

    WITH RECURSIVE ancestors AS (
      SELECT p_new_parent_context_id AS id, ARRAY[p_new_parent_context_id] AS path

      UNION ALL

      SELECT next_parent.parent_id AS id, a.path || next_parent.parent_id
      FROM ancestors a
      CROSS JOIN LATERAL (
        SELECT c.parent_context_id AS parent_id
        FROM omc_core.contexts c
        WHERE c.entity_id = a.id
          AND c.parent_context_id IS NOT NULL
        UNION
        SELECT r.target_id AS parent_id
        FROM omc_core.relationships r
        WHERE r.source_id = a.id
          AND r.relationship_type = 'PART_OF'
      ) next_parent
      WHERE NOT (next_parent.parent_id = ANY(a.path))
    )
    SELECT EXISTS (
      SELECT 1 FROM ancestors WHERE id = p_context_id
    ) INTO v_is_cycle;

    IF v_is_cycle THEN
      RAISE EXCEPTION 'Cycle detected: cannot move context % under its descendant %', p_context_id, p_new_parent_context_id
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE omc_core.contexts
  SET parent_context_id = p_new_parent_context_id,
      sort_order = COALESCE(p_sort_order, sort_order)
  WHERE entity_id = p_context_id;

  DELETE FROM omc_core.relationships
  WHERE source_id = p_context_id
    AND relationship_type = 'PART_OF';

  IF p_new_parent_context_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (
      source_id, target_id, relationship_type, metadata, created_by
    )
    VALUES (
      p_context_id, p_new_parent_context_id, 'PART_OF', '{}'::jsonb, v_actor_sub
    );
  END IF;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'update',
    p_context_id,
    v_actor_id,
    v_actor_sub,
    CASE
      WHEN p_new_parent_context_id IS NOT NULL THEN ARRAY[p_context_id, p_new_parent_context_id]
      ELSE ARRAY[p_context_id]
    END,
    jsonb_build_object(
      'entity_kind', 'context',
      'action', 'move_context',
      'new_parent_context_id', p_new_parent_context_id,
      'sort_order', p_sort_order
    )
  );

  SELECT * INTO v_row FROM api.v1_contexts WHERE id = p_context_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 15. api.set_entity_notes
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.set_entity_notes(
  p_entity_id uuid,
  p_notes text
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
  v_allowed boolean := false;
  v_notes text := COALESCE(p_notes, '');
  v_row api.v1_entities;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_anon cannot update notes'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.entity_kind, e.created_by
    INTO v_kind, v_created_by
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
    RAISE EXCEPTION 'Permission denied: caller cannot update notes for % %', v_kind, p_entity_id
      USING ERRCODE = '42501';
  END IF;

  UPDATE omc_core.entities
  SET notes = v_notes
  WHERE id = p_entity_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'update',
    p_entity_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_entity_id],
    jsonb_build_object('entity_kind', v_kind, 'action', 'set_entity_notes', 'notes_length', length(v_notes))
  );

  SELECT * INTO v_row FROM api.v1_entities WHERE id = p_entity_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- Function Execute Grants
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION api.create_asset(text, text, text, text, text, text, uuid, text, text, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.update_asset(uuid, text, text, text, text, uuid, boolean, text, text, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.create_task(text, text, text, uuid, uuid, timestamptz, timestamptz, numeric, text, uuid, timestamptz, timestamptz, boolean, text, text, text, text, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.update_task(uuid, text, text, text, uuid, timestamptz, timestamptz, numeric, numeric, text, timestamptz, timestamptz, boolean, boolean, boolean, boolean, uuid, boolean, boolean, text, text, text, text, boolean, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.create_context(text, text, text, uuid, int, int, numeric, text, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.update_context(uuid, text, text, uuid, int, int, numeric, text, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.transition_entity_status(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.link_entities(uuid, uuid, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.unlink_entities(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.get_entity_neighborhood(uuid, int, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.move_task(uuid, uuid, double precision) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.set_entity_archived(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.soft_delete_entity(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.set_entity_external_links(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.move_context(uuid, uuid, double precision) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.set_entity_notes(uuid, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION api.create_asset(text, text, text, text, text, text, uuid, text, text, jsonb, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.update_asset(uuid, text, text, text, text, uuid, boolean, text, text, jsonb, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.create_task(text, text, text, uuid, uuid, timestamptz, timestamptz, numeric, text, uuid, timestamptz, timestamptz, boolean, text, text, text, text, jsonb, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.update_task(uuid, text, text, text, uuid, timestamptz, timestamptz, numeric, numeric, text, timestamptz, timestamptz, boolean, boolean, boolean, boolean, uuid, boolean, boolean, text, text, text, text, boolean, jsonb, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.create_context(text, text, text, uuid, int, int, numeric, text, jsonb, jsonb)
  TO studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.update_context(uuid, text, text, uuid, int, int, numeric, text, jsonb, jsonb)
  TO studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.transition_entity_status(uuid, text, text)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.link_entities(uuid, uuid, text, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.unlink_entities(uuid)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.get_entity_neighborhood(uuid, int, text[])
  TO studio_anon, studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.move_task(uuid, uuid, double precision)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.set_entity_archived(uuid, boolean)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.soft_delete_entity(uuid)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.set_entity_external_links(uuid, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.move_context(uuid, uuid, double precision)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.set_entity_notes(uuid, text)
  TO studio_artist, studio_director, studio_admin;
