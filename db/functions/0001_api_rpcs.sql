-- Minimal closed-loop PL/pgSQL RPCs exposed in api schema for PostGraphile v5.
-- All mutating RPCs enforce role/RLS-equivalent authorization, validate JSON-LD via triggers,
-- and record W3C PROV-O provenance in app.prov_activities.

-- Drop retired/changed-signature functions cleanly
DROP FUNCTION IF EXISTS api.transition_entity_status(uuid, text, text);
DROP FUNCTION IF EXISTS api.set_entity_notes(uuid, text);
DROP FUNCTION IF EXISTS api.get_entity_neighborhood(uuid, int, text[]);
DROP FUNCTION IF EXISTS api.create_asset(text, text, text, text, text, text, uuid, text, text, jsonb, jsonb);
DROP FUNCTION IF EXISTS api.update_asset(uuid, text, text, text, text, uuid, boolean, text, text, jsonb, jsonb);
DROP FUNCTION IF EXISTS api.create_task(text, text, text, uuid, uuid, timestamptz, timestamptz, numeric, text, uuid, timestamptz, timestamptz, boolean, text, text, text, text, jsonb, jsonb);
DROP FUNCTION IF EXISTS api.update_task(uuid, text, text, text, uuid, timestamptz, timestamptz, numeric, numeric, text, timestamptz, timestamptz, boolean, boolean, boolean, boolean, uuid, boolean, boolean, text, text, text, text, boolean, jsonb, jsonb);
DROP FUNCTION IF EXISTS api.create_context(text, text, text, uuid, int, int, numeric, text, jsonb, jsonb);
DROP FUNCTION IF EXISTS api.update_context(uuid, text, text, uuid, int, int, numeric, text, jsonb, jsonb);
DROP FUNCTION IF EXISTS api.link_entities(uuid, uuid, text, jsonb);

-- ---------------------------------------------------------------------------
-- 0. Method B Full-IRI Mapping Helpers (Single Source of Truth)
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

-- ---------------------------------------------------------------------------
-- 1. api.create_asset
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.create_asset(
  p_code text,
  p_name text,
  p_description text DEFAULT '',
  p_r2_object_key text DEFAULT NULL,
  p_context_id uuid DEFAULT NULL,
  p_entity_type text DEFAULT 'omc:Asset',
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
    entity_kind, entity_type, code, name, description, extra_properties, custom_data, created_by
  )
  VALUES (
    'asset', COALESCE(NULLIF(p_entity_type, ''), 'omc:Asset'), p_code, p_name, COALESCE(p_description, ''),
    COALESCE(p_extra_properties, '{}'::jsonb), COALESCE(p_custom_data, '{}'::jsonb), v_actor_sub
  )
  RETURNING id INTO v_id;

  INSERT INTO omc_core.assets (entity_id, entity_kind, r2_object_key)
  VALUES (v_id, 'asset', p_r2_object_key);

  IF p_context_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
    VALUES (v_id, p_context_id, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext', '{}'::jsonb, v_actor_sub)
    ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;
  END IF;

  INSERT INTO app.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, payload
  )
  VALUES (
    'create',
    v_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[v_id],
    jsonb_build_object('entity_kind', 'asset', 'entity_type', COALESCE(NULLIF(p_entity_type, ''), 'omc:Asset'), 'code', p_code)
  );

  SELECT * INTO v_row FROM api.v1_assets WHERE id = v_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. api.update_asset
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.update_asset(
  p_id uuid,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_r2_object_key text DEFAULT NULL,
  p_context_id uuid DEFAULT NULL,
  p_clear_context_id boolean DEFAULT false,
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
        AND r.predicate_iri = 'https://lynmio.com/ontology/assignedTo'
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
  SET r2_object_key = COALESCE(p_r2_object_key, r2_object_key)
  WHERE entity_id = p_id
  RETURNING * INTO v_new_a;

  IF p_clear_context_id THEN
    DELETE FROM omc_core.relationships
    WHERE source_id = p_id
      AND predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext';
  ELSIF p_context_id IS NOT NULL THEN
    DELETE FROM omc_core.relationships
    WHERE source_id = p_id
      AND predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext';
    INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
    VALUES (p_id, p_context_id, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext', '{}'::jsonb, v_actor_sub);
  END IF;

  IF v_new_e.name IS DISTINCT FROM v_old_e.name THEN
    v_changes := v_changes || jsonb_build_object('name', jsonb_build_object('from', v_old_e.name, 'to', v_new_e.name));
  END IF;
  IF v_new_e.description IS DISTINCT FROM v_old_e.description THEN
    v_changes := v_changes || jsonb_build_object('description', jsonb_build_object('from', v_old_e.description, 'to', v_new_e.description));
  END IF;
  IF v_new_a.r2_object_key IS DISTINCT FROM v_old_a.r2_object_key THEN
    v_changes := v_changes || jsonb_build_object('r2_object_key', jsonb_build_object('from', v_old_a.r2_object_key, 'to', v_new_a.r2_object_key));
  END IF;

  IF v_changes <> '{}'::jsonb THEN
    INSERT INTO app.prov_activities (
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
-- 3. api.create_creative_work & api.update_creative_work
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.create_creative_work(
  p_code text,
  p_name text,
  p_description text DEFAULT '',
  p_context_id uuid DEFAULT NULL,
  p_extra_properties jsonb DEFAULT '{}'::jsonb,
  p_custom_data jsonb DEFAULT '{}'::jsonb
)
RETURNS api.v1_creative_works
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
  v_row api.v1_creative_works;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to create creative_work'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  INSERT INTO omc_core.entities (
    entity_kind, entity_type, code, name, description, extra_properties, custom_data, created_by
  )
  VALUES (
    'creative_work', 'omc:CreativeWork', p_code, p_name, COALESCE(p_description, ''),
    COALESCE(p_extra_properties, '{}'::jsonb), COALESCE(p_custom_data, '{}'::jsonb), v_actor_sub
  )
  RETURNING id INTO v_id;

  INSERT INTO omc_core.creative_works (entity_id, entity_kind)
  VALUES (v_id, 'creative_work');

  IF p_context_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
    VALUES (v_id, p_context_id, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext', '{}'::jsonb, v_actor_sub)
    ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;
  END IF;

  INSERT INTO app.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, payload
  )
  VALUES (
    'create',
    v_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[v_id],
    jsonb_build_object('entity_kind', 'creative_work', 'code', p_code)
  );

  SELECT * INTO v_row FROM api.v1_creative_works WHERE id = v_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.update_creative_work(
  p_id uuid,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_extra_properties jsonb DEFAULT NULL,
  p_custom_data jsonb DEFAULT NULL
)
RETURNS api.v1_creative_works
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
  v_new_e omc_core.entities%ROWTYPE;
  v_allowed boolean := false;
  v_changes jsonb := '{}'::jsonb;
  v_row api.v1_creative_works;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to update creative_work'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old_e
  FROM omc_core.entities
  WHERE id = p_id AND entity_kind = 'creative_work' AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CreativeWork % not found', p_id USING ERRCODE = 'P0002';
  END IF;

  IF pg_has_role(v_role, 'studio_director', 'MEMBER') OR (v_sub IS NOT NULL AND v_old_e.created_by = v_sub) THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot update creative_work %', p_id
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

  IF v_new_e.name IS DISTINCT FROM v_old_e.name THEN
    v_changes := v_changes || jsonb_build_object('name', jsonb_build_object('from', v_old_e.name, 'to', v_new_e.name));
  END IF;
  IF v_new_e.description IS DISTINCT FROM v_old_e.description THEN
    v_changes := v_changes || jsonb_build_object('description', jsonb_build_object('from', v_old_e.description, 'to', v_new_e.description));
  END IF;

  IF v_changes <> '{}'::jsonb THEN
    INSERT INTO app.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
    )
    VALUES (
      'update',
      p_id,
      v_actor_id,
      v_actor_sub,
      ARRAY[p_id],
      jsonb_build_object('entity_kind', 'creative_work', 'changes', v_changes)
    );
  END IF;

  SELECT * INTO v_row FROM api.v1_creative_works WHERE id = p_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. api.create_task
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.create_task(
  p_code text,
  p_name text,
  p_priority integer DEFAULT NULL,
  p_actual_owner_id uuid DEFAULT NULL,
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

  IF p_actual_owner_id IS NOT NULL THEN
    v_initial_status := 'reserved';
  ELSIF p_defer_until IS NOT NULL AND p_defer_until > now() THEN
    v_initial_status := 'created';
  ELSE
    v_initial_status := 'ready';
  END IF;

  v_has_task_status := COALESCE(p_has_task_status, omc_core.task_status_to_iri(v_initial_status));

  INSERT INTO omc_core.entities (
    entity_kind, entity_type, code, name, description, extra_properties, custom_data, created_by
  )
  VALUES (
    'task', 'omc:Task', p_code, p_name, '',
    COALESCE(p_extra_properties, '{}'::jsonb), COALESCE(p_custom_data, '{}'::jsonb), v_actor_sub
  )
  RETURNING id INTO v_id;

  INSERT INTO omc_core.tasks (
    entity_id, entity_kind, priority, actual_owner_id,
    start_at, due_at, estimated_hours, frame_range,
    is_skipable,
    has_task_type, has_task_status, has_task_functional_class, has_service_task_implementation
  )
  VALUES (
    v_id, 'task', p_priority,
    p_actual_owner_id, p_start_at, p_due_at, p_estimated_hours, p_frame_range,
    COALESCE(p_is_skipable, false),
    v_has_task_type, v_has_task_status, p_has_task_functional_class, p_has_service_task_implementation
  );

  IF p_defer_until IS NOT NULL OR p_planned_at IS NOT NULL THEN
    INSERT INTO app.task_personal_schedule (task_id, defer_until, planned_at)
    VALUES (v_id, p_defer_until, p_planned_at)
    ON CONFLICT (task_id) DO UPDATE SET
      defer_until = EXCLUDED.defer_until,
      planned_at = EXCLUDED.planned_at,
      updated_at = now();
  END IF;

  IF p_context_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
    VALUES (v_id, p_context_id, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext', '{}'::jsonb, v_actor_sub)
    ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;
  END IF;

  INSERT INTO app.prov_activities (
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
      source_id, target_id, predicate_iri, metadata, created_by
    )
    VALUES (
      v_id, p_parent_task_id, 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf', '{}'::jsonb, v_actor_sub
    )
    RETURNING id INTO v_rel_id;

    INSERT INTO app.prov_activities (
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
        'predicate_iri', 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf',
        'target_id', p_parent_task_id
      )
    );
  END IF;

  SELECT * INTO v_row FROM api.v1_tasks WHERE id = v_id;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. api.update_task
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.update_task(
  p_id uuid,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_priority integer DEFAULT NULL,
  p_clear_priority boolean DEFAULT false,
  p_actual_owner_id uuid DEFAULT NULL,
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
  v_old_ps app.task_personal_schedule%ROWTYPE;
  v_new_e omc_core.entities%ROWTYPE;
  v_new_t omc_core.tasks%ROWTYPE;
  v_new_ps app.task_personal_schedule%ROWTYPE;
  v_next_defer timestamptz;
  v_next_planned timestamptz;
  v_allowed boolean := false;
  v_changes jsonb := '{}'::jsonb;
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

  SELECT * INTO v_old_ps
  FROM app.task_personal_schedule
  WHERE task_id = p_id;

  IF p_actual_owner_id IS NOT NULL AND p_actual_owner_id IS DISTINCT FROM v_old_t.actual_owner_id THEN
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
    OR (v_actor_id IS NOT NULL AND v_old_t.actual_owner_id = v_actor_id)
    OR EXISTS (
      SELECT 1
      FROM omc_core.relationships r
      JOIN omc_core.participants p ON p.entity_id = r.target_id
      WHERE r.source_id = p_id
        AND r.predicate_iri = 'https://lynmio.com/ontology/assignedTo'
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
    priority = CASE WHEN p_clear_priority THEN NULL ELSE COALESCE(p_priority, priority) END,
    start_at = COALESCE(p_start_at, start_at),
    due_at = CASE WHEN p_clear_due_at THEN NULL ELSE COALESCE(p_due_at, due_at) END,
    estimated_hours = CASE WHEN p_clear_estimated_hours THEN NULL ELSE COALESCE(p_estimated_hours, estimated_hours) END,
    actual_hours = COALESCE(p_actual_hours, actual_hours),
    frame_range = COALESCE(p_frame_range, frame_range),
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

  v_next_defer := CASE WHEN p_clear_defer_until THEN NULL ELSE COALESCE(p_defer_until, v_old_ps.defer_until) END;
  v_next_planned := CASE WHEN p_clear_planned_at THEN NULL ELSE COALESCE(p_planned_at, v_old_ps.planned_at) END;

  IF v_next_defer IS NOT NULL AND v_new_t.due_at IS NOT NULL AND v_next_defer > v_new_t.due_at THEN
    RAISE EXCEPTION 'defer_until (%) cannot be after due_at (%) (chk_tasks_defer_before_due)',
      v_next_defer, v_new_t.due_at
      USING ERRCODE = '23514';
  END IF;

  IF v_old_ps.task_id IS NOT NULL OR v_next_defer IS NOT NULL OR v_next_planned IS NOT NULL THEN
    INSERT INTO app.task_personal_schedule (task_id, defer_until, planned_at, updated_at)
    VALUES (p_id, v_next_defer, v_next_planned, now())
    ON CONFLICT (task_id) DO UPDATE SET
      defer_until = EXCLUDED.defer_until,
      planned_at = EXCLUDED.planned_at,
      updated_at = now()
    RETURNING * INTO v_new_ps;
  END IF;

  IF p_clear_context_id THEN
    DELETE FROM omc_core.relationships
    WHERE source_id = p_id
      AND predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext';
  ELSIF p_context_id IS NOT NULL THEN
    DELETE FROM omc_core.relationships
    WHERE source_id = p_id
      AND predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext';
    INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
    VALUES (p_id, p_context_id, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext', '{}'::jsonb, v_actor_sub);
  END IF;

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
  IF v_new_ps.defer_until IS DISTINCT FROM v_old_ps.defer_until THEN
    v_changes := v_changes || jsonb_build_object('defer_until', jsonb_build_object('from', v_old_ps.defer_until, 'to', v_new_ps.defer_until));
  END IF;
  IF v_new_ps.planned_at IS DISTINCT FROM v_old_ps.planned_at THEN
    v_changes := v_changes || jsonb_build_object('planned_at', jsonb_build_object('from', v_old_ps.planned_at, 'to', v_new_ps.planned_at));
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

  IF v_changes <> '{}'::jsonb THEN
    INSERT INTO app.prov_activities (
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
-- 6. api.create_context & api.update_context
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.create_context(
  p_code text,
  p_name text,
  p_description text DEFAULT '',
  p_parent_context_id uuid DEFAULT NULL,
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
    entity_kind, entity_type, code, name, description, extra_properties, custom_data, created_by
  )
  VALUES (
    'context', 'omc:MediaCreationContext', p_code, p_name, COALESCE(p_description, ''),
    COALESCE(p_extra_properties, '{}'::jsonb), COALESCE(p_custom_data, '{}'::jsonb), v_actor_sub
  )
  RETURNING id INTO v_id;

  INSERT INTO omc_core.contexts (entity_id, entity_kind)
  VALUES (v_id, 'context');

  IF p_parent_context_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
    VALUES (p_parent_context_id, v_id, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent', '{}'::jsonb, v_actor_sub)
    ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;
  END IF;

  INSERT INTO app.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, payload
  )
  VALUES (
    'create',
    v_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[v_id],
    jsonb_build_object('entity_kind', 'context', 'code', p_code)
  );

  SELECT * INTO v_row FROM api.v1_contexts WHERE id = v_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.update_context(
  p_id uuid,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_parent_context_id uuid DEFAULT NULL,
  p_clear_parent_context_id boolean DEFAULT false,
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
  v_new_e omc_core.entities%ROWTYPE;
  v_changes jsonb := '{}'::jsonb;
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

  IF p_clear_parent_context_id THEN
    DELETE FROM omc_core.relationships
    WHERE target_id = p_id
      AND predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent';
  ELSIF p_parent_context_id IS NOT NULL THEN
    DELETE FROM omc_core.relationships
    WHERE target_id = p_id
      AND predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent';
    INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
    VALUES (p_parent_context_id, p_id, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent', '{}'::jsonb, v_actor_sub);
  END IF;

  IF v_new_e.name IS DISTINCT FROM v_old_e.name THEN
    v_changes := v_changes || jsonb_build_object('name', jsonb_build_object('from', v_old_e.name, 'to', v_new_e.name));
  END IF;
  IF v_new_e.description IS DISTINCT FROM v_old_e.description THEN
    v_changes := v_changes || jsonb_build_object('description', jsonb_build_object('from', v_old_e.description, 'to', v_new_e.description));
  END IF;

  IF v_changes <> '{}'::jsonb THEN
    INSERT INTO app.prov_activities (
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
-- 7. api.move_context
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

      SELECT r.source_id AS id, a.path || r.source_id
      FROM ancestors a
      JOIN omc_core.relationships r
        ON r.target_id = a.id
       AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent'
      WHERE NOT (r.source_id = ANY(a.path))
    )
    SELECT EXISTS (
      SELECT 1 FROM ancestors WHERE id = p_context_id
    ) INTO v_is_cycle;

    IF v_is_cycle THEN
      RAISE EXCEPTION 'Cycle detected: cannot move context % under its descendant %', p_context_id, p_new_parent_context_id
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_sort_order IS NOT NULL THEN
    INSERT INTO app.entity_ui_state (entity_id, sort_order, updated_at)
    VALUES (p_context_id, p_sort_order, now())
    ON CONFLICT (entity_id) DO UPDATE SET
      sort_order = EXCLUDED.sort_order,
      updated_at = now();
  END IF;

  DELETE FROM omc_core.relationships
  WHERE target_id = p_context_id
    AND predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent';

  IF p_new_parent_context_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (
      source_id, target_id, predicate_iri, metadata, created_by
    )
    VALUES (
      p_new_parent_context_id, p_context_id, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent', '{}'::jsonb, v_actor_sub
    );
  END IF;

  INSERT INTO app.prov_activities (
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
-- 8. api.link_entities & api.unlink_entities
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.link_entities(
  p_source_id uuid,
  p_target_id uuid,
  p_predicate_iri text,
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

  IF p_predicate_iri = 'https://lynmio.com/ontology/assignedTo'
     AND NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_director or higher required to create assignedTo relationship'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  INSERT INTO omc_core.relationships (
    source_id, target_id, predicate_iri, metadata, created_by
  )
  VALUES (
    p_source_id, p_target_id, p_predicate_iri, COALESCE(p_metadata, '{}'::jsonb), v_actor_sub
  )
  RETURNING id INTO v_rel_id;

  INSERT INTO app.prov_activities (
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
      'predicate_iri', p_predicate_iri,
      'target_id', p_target_id
    )
  );

  SELECT * INTO v_row FROM api.v1_relationships WHERE id = v_rel_id;
  RETURN v_row;
END;
$$;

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
  v_pred_iri text;
  v_created_by text;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to unlink entities'
      USING ERRCODE = '42501';
  END IF;

  SELECT r.source_id, r.target_id, r.predicate_iri, r.created_by
    INTO v_source_id, v_target_id, v_pred_iri, v_created_by
  FROM omc_core.relationships r
  WHERE r.id = p_relationship_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_pred_iri = 'https://lynmio.com/ontology/assignedTo'
     AND NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_director or higher required to unlink assignedTo relationship'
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

  INSERT INTO app.prov_activities (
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
      'predicate_iri', v_pred_iri,
      'target_id', v_target_id
    )
  );

  RETURN true;
END;
$$;

-- ---------------------------------------------------------------------------
-- 9. api.get_entity_neighborhood
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.get_entity_neighborhood(
  p_root_id uuid,
  p_max_hops int DEFAULT 2,
  p_predicate_iris text[] DEFAULT NULL
)
RETURNS TABLE (
  node_id uuid,
  entity_kind text,
  code text,
  name text,
  hop int,
  edge_id uuid,
  source_id uuid,
  target_id uuid,
  predicate_iri text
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
      NULL::text AS predicate_iri,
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
      r.predicate_iri,
      w.visited || (CASE WHEN r.source_id = w.node_id THEN r.target_id ELSE r.source_id END)
    FROM walk w
    JOIN api.v1_relationships r
      ON r.source_id = w.node_id OR r.target_id = w.node_id
    WHERE w.hop < LEAST(GREATEST(COALESCE(p_max_hops, 2), 1), 5)
      AND (p_predicate_iris IS NULL OR r.predicate_iri = ANY(p_predicate_iris))
      AND NOT ((CASE WHEN r.source_id = w.node_id THEN r.target_id ELSE r.source_id END) = ANY(w.visited))
  )
  SELECT
    w.node_id,
    e.entity_kind,
    e.code,
    e.name,
    w.hop,
    w.edge_id,
    w.source_id,
    w.target_id,
    w.predicate_iri
  FROM walk w
  JOIN api.v1_entities e ON e.id = w.node_id
  WHERE e.deleted_at IS NULL;
$$;

-- ---------------------------------------------------------------------------
-- 10. api.move_task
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
  v_owner_id uuid;
  v_allowed boolean := false;
  v_is_cycle boolean := false;
  v_row api.v1_tasks;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to move task'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.created_by, t.actual_owner_id
    INTO v_created_by, v_owner_id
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
    OR (v_actor_id IS NOT NULL AND v_owner_id = v_actor_id)
    OR EXISTS (
      SELECT 1
      FROM omc_core.relationships r
      JOIN omc_core.participants p ON p.entity_id = r.target_id
      WHERE r.source_id = p_task_id
        AND r.predicate_iri = 'https://lynmio.com/ontology/assignedTo'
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
        AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'

      UNION ALL

      SELECT r.source_id AS id, d.path || r.source_id
      FROM descendants d
      JOIN omc_core.relationships r
        ON r.target_id = d.id
       AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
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
    INSERT INTO app.entity_ui_state (entity_id, sort_order, updated_at)
    VALUES (p_task_id, p_sort_order, now())
    ON CONFLICT (entity_id) DO UPDATE SET
      sort_order = EXCLUDED.sort_order,
      updated_at = now();
  END IF;

  DELETE FROM omc_core.relationships
  WHERE source_id = p_task_id
    AND predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf';

  IF p_new_parent_task_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (
      source_id, target_id, predicate_iri, metadata, created_by
    )
    VALUES (
      p_task_id, p_new_parent_task_id, 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf', '{}'::jsonb, v_actor_sub
    );
  END IF;

  INSERT INTO app.prov_activities (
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
-- 11. api.set_entity_archived, api.soft_delete_entity, api.set_entity_external_links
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
  ELSIF v_kind IN ('context', 'omc_entity') THEN
    v_allowed := pg_has_role(v_role, 'studio_director', 'MEMBER');
  ELSE
    IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
      v_allowed := true;
    ELSIF v_sub IS NOT NULL AND (
      v_created_by = v_sub
      OR EXISTS (
        SELECT 1 FROM omc_core.tasks t
        WHERE t.entity_id = p_entity_id AND v_actor_id IS NOT NULL AND t.actual_owner_id = v_actor_id
      )
      OR EXISTS (
        SELECT 1
        FROM omc_core.relationships r
        JOIN omc_core.participants p ON p.entity_id = r.target_id
        WHERE r.source_id = p_entity_id
          AND r.predicate_iri = 'https://lynmio.com/ontology/assignedTo'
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

  INSERT INTO app.prov_activities (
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
  ELSIF v_kind IN ('context', 'omc_entity') THEN
    v_allowed := pg_has_role(v_role, 'studio_director', 'MEMBER');
  ELSE
    IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
      v_allowed := true;
    ELSIF v_sub IS NOT NULL AND (
      v_created_by = v_sub
      OR EXISTS (
        SELECT 1 FROM omc_core.tasks t
        WHERE t.entity_id = p_entity_id AND v_actor_id IS NOT NULL AND t.actual_owner_id = v_actor_id
      )
      OR EXISTS (
        SELECT 1
        FROM omc_core.relationships r
        JOIN omc_core.participants p ON p.entity_id = r.target_id
        WHERE r.source_id = p_entity_id
          AND r.predicate_iri = 'https://lynmio.com/ontology/assignedTo'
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
      WHERE r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
      UNION ALL
      SELECT r.target_id AS child_id, r.source_id AS parent_id
      FROM omc_core.relationships r
      WHERE r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent'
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

  INSERT INTO app.prov_activities (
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

  SELECT e.entity_kind, e.created_by, COALESCE(ui.external_links, '[]'::jsonb)
    INTO v_kind, v_created_by, v_old_links
  FROM omc_core.entities e
  LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id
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
  ELSIF v_kind IN ('context', 'omc_entity') THEN
    v_allowed := pg_has_role(v_role, 'studio_director', 'MEMBER');
  ELSE
    IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
      v_allowed := true;
    ELSIF v_sub IS NOT NULL AND (
      v_created_by = v_sub
      OR EXISTS (
        SELECT 1 FROM omc_core.tasks t
        WHERE t.entity_id = p_entity_id AND v_actor_id IS NOT NULL AND t.actual_owner_id = v_actor_id
      )
      OR EXISTS (
        SELECT 1
        FROM omc_core.relationships r
        JOIN omc_core.participants p ON p.entity_id = r.target_id
        WHERE r.source_id = p_entity_id
          AND r.predicate_iri = 'https://lynmio.com/ontology/assignedTo'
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

  INSERT INTO app.entity_ui_state (entity_id, external_links, updated_at)
  VALUES (p_entity_id, v_links, now())
  ON CONFLICT (entity_id) DO UPDATE SET
    external_links = EXCLUDED.external_links,
    updated_at = now();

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
    INSERT INTO app.prov_activities (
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
-- Function Execute Grants
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION api.create_asset(text, text, text, text, uuid, text, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.update_asset(uuid, text, text, text, uuid, boolean, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.create_creative_work(text, text, text, uuid, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.update_creative_work(uuid, text, text, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.create_task(text, text, integer, uuid, uuid, timestamptz, timestamptz, numeric, text, uuid, timestamptz, timestamptz, boolean, text, text, text, text, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.update_task(uuid, text, text, integer, boolean, uuid, timestamptz, timestamptz, numeric, numeric, text, timestamptz, timestamptz, boolean, boolean, boolean, boolean, uuid, boolean, boolean, text, text, text, text, boolean, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.create_context(text, text, text, uuid, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.update_context(uuid, text, text, uuid, boolean, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.link_entities(uuid, uuid, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.unlink_entities(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.get_entity_neighborhood(uuid, int, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.move_task(uuid, uuid, double precision) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.set_entity_archived(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.soft_delete_entity(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.set_entity_external_links(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.move_context(uuid, uuid, double precision) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION api.create_asset(text, text, text, text, uuid, text, jsonb, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.update_asset(uuid, text, text, text, uuid, boolean, jsonb, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.create_creative_work(text, text, text, uuid, jsonb, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.update_creative_work(uuid, text, text, jsonb, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.create_task(text, text, integer, uuid, uuid, timestamptz, timestamptz, numeric, text, uuid, timestamptz, timestamptz, boolean, text, text, text, text, jsonb, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.update_task(uuid, text, text, integer, boolean, uuid, timestamptz, timestamptz, numeric, numeric, text, timestamptz, timestamptz, boolean, boolean, boolean, boolean, uuid, boolean, boolean, text, text, text, text, boolean, jsonb, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.create_context(text, text, text, uuid, jsonb, jsonb)
  TO studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.update_context(uuid, text, text, uuid, boolean, jsonb, jsonb)
  TO studio_director, studio_admin;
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
