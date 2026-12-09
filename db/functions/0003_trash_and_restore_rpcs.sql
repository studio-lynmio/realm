-- ===========================================================================
-- 0003_trash_and_restore_rpcs.sql
-- Soft delete cascading, restore, trash listing, and purge RPCs.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. api.soft_delete_entities
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.soft_delete_entities(
  p_entity_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_now timestamptz := now();
  v_batch_id uuid := gen_random_uuid();
  v_root_id uuid;
  v_kind text;
  v_created_by text;
  v_allowed boolean;
  v_deleted_ids uuid[];
  v_deleted_count int := 0;
  v_root_deleted_ids uuid[];
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_anon cannot delete entities'
      USING ERRCODE = '42501';
  END IF;

  IF p_entity_ids IS NULL OR cardinality(p_entity_ids) = 0 THEN
    RAISE EXCEPTION 'p_entity_ids cannot be empty'
      USING ERRCODE = '22023';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  -- 1. Validate existence and permissions for EVERY root entity
  FOREACH v_root_id IN ARRAY p_entity_ids LOOP
    SELECT e.entity_kind, e.created_by
      INTO v_kind, v_created_by
    FROM omc_core.entities e
    WHERE e.id = v_root_id AND e.deleted_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Entity % not found', v_root_id USING ERRCODE = 'P0002';
    END IF;

    v_allowed := false;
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
          WHERE t.entity_id = v_root_id AND v_actor_id IS NOT NULL AND t.assignee_id = v_actor_id
        )
        OR EXISTS (
          SELECT 1
          FROM omc_core.relationships r
          JOIN omc_core.participants p ON p.entity_id = r.target_id
          WHERE r.source_id = v_root_id
            AND r.relationship_type = 'ASSIGNED_TO'
            AND p.oidc_sub = v_sub
        )
      ) THEN
        v_allowed := true;
      END IF;
    END IF;

    IF NOT v_allowed THEN
      RAISE EXCEPTION 'Permission denied: caller cannot delete % %', v_kind, v_root_id
        USING ERRCODE = '42501';
    END IF;
  END LOOP;

  -- 2. Traverse and delete all active descendants
  WITH RECURSIVE descendants AS (
    SELECT unnest(p_entity_ids) AS id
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
  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[]), count(*)::int
    INTO v_deleted_ids, v_deleted_count
  FROM updated;

  -- 3. Record prov_activity for each root entity with its specific deleted descendants
  FOREACH v_root_id IN ARRAY p_entity_ids LOOP
    SELECT e.entity_kind INTO v_kind
    FROM omc_core.entities e
    WHERE e.id = v_root_id;

    WITH RECURSIVE root_descendants AS (
      SELECT v_root_id AS id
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
      JOIN root_descendants d ON edges.parent_id = d.id
    )
    SELECT array_agg(rd.id)
      INTO v_root_deleted_ids
    FROM root_descendants rd
    WHERE rd.id = ANY(v_deleted_ids);

    INSERT INTO omc_core.prov_activities (
      activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
    )
    VALUES (
      'archive',
      v_root_id,
      v_actor_id,
      v_actor_sub,
      COALESCE(v_root_deleted_ids, ARRAY[v_root_id]),
      jsonb_build_object(
        'action', 'soft_delete',
        'entity_kind', v_kind,
        'root_id', v_root_id,
        'batch_id', v_batch_id,
        'deleted_count', cardinality(COALESCE(v_root_deleted_ids, ARRAY[v_root_id]))
      )
    );
  END LOOP;

  RETURN jsonb_build_object(
    'batch_id', v_batch_id,
    'requested_count', cardinality(p_entity_ids),
    'deleted_count', v_deleted_count,
    'deleted_ids', v_deleted_ids,
    'root_ids', p_entity_ids
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. api.restore_entity
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.restore_entity(
  p_entity_id uuid,
  p_restore_ancestors boolean DEFAULT false
)
RETURNS jsonb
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
  v_target_ids uuid[];
  v_restored_ids uuid[];
  v_restored_count int := 0;
  v_parent_id uuid;
  v_parent_is_deleted boolean := false;
  v_ancestor_ids uuid[];
  v_detached boolean := false;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_anon cannot restore entities'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.entity_kind, e.created_by
    INTO v_kind, v_created_by
  FROM omc_core.entities e
  WHERE e.id = p_entity_id AND e.deleted_at IS NOT NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entity % not found in trash', p_entity_id USING ERRCODE = 'P0002';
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
      OR EXISTS (
        SELECT 1 FROM omc_core.prov_activities pa
        WHERE pa.entity_id = p_entity_id
          AND pa.payload->>'action' = 'soft_delete'
          AND pa.actor_sub = v_actor_sub
      )
    ) THEN
      v_allowed := true;
    END IF;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot restore % %', v_kind, p_entity_id
      USING ERRCODE = '42501';
  END IF;

  -- Precise batch identification
  SELECT pa.used_entity_ids
    INTO v_target_ids
  FROM omc_core.prov_activities pa
  WHERE pa.entity_id = p_entity_id
    AND pa.payload->>'action' = 'soft_delete'
  ORDER BY pa.started_at DESC
  LIMIT 1;

  IF v_target_ids IS NULL OR cardinality(v_target_ids) = 0 THEN
    v_target_ids := ARRAY[p_entity_id];
  END IF;

  -- Orphan parent check
  v_parent_id := NULL;
  IF v_kind = 'document' THEN
    SELECT parent_doc_id INTO v_parent_id FROM omc_core.documents WHERE entity_id = p_entity_id;
  ELSIF v_kind = 'context' THEN
    SELECT parent_context_id INTO v_parent_id FROM omc_core.contexts WHERE entity_id = p_entity_id;
  ELSE
    SELECT target_id INTO v_parent_id
    FROM omc_core.relationships
    WHERE source_id = p_entity_id AND relationship_type = 'PART_OF'
    LIMIT 1;
  END IF;

  IF v_parent_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM omc_core.entities
      WHERE id = v_parent_id AND deleted_at IS NOT NULL
    ) AND NOT (v_parent_id = ANY(v_target_ids))
    INTO v_parent_is_deleted;

    IF v_parent_is_deleted THEN
      IF NOT p_restore_ancestors THEN
        IF v_kind = 'document' THEN
          UPDATE omc_core.documents SET parent_doc_id = NULL WHERE entity_id = p_entity_id;
        ELSIF v_kind = 'context' THEN
          UPDATE omc_core.contexts SET parent_context_id = NULL WHERE entity_id = p_entity_id;
        ELSE
          DELETE FROM omc_core.relationships
          WHERE source_id = p_entity_id AND relationship_type = 'PART_OF' AND target_id = v_parent_id;
        END IF;
        v_detached := true;
      ELSE
        WITH RECURSIVE ancestors AS (
          SELECT v_parent_id AS id
          UNION
          SELECT edges.parent_id AS id
          FROM (
            SELECT r.target_id AS parent_id, r.source_id AS child_id
            FROM omc_core.relationships r
            WHERE r.relationship_type = 'PART_OF'
            UNION ALL
            SELECT doc.parent_doc_id AS parent_id, doc.entity_id AS child_id
            FROM omc_core.documents doc
            WHERE doc.parent_doc_id IS NOT NULL
            UNION ALL
            SELECT ctx.parent_context_id AS parent_id, ctx.entity_id AS child_id
            FROM omc_core.contexts ctx
            WHERE ctx.parent_context_id IS NOT NULL
          ) edges
          JOIN ancestors a ON edges.child_id = a.id
        )
        SELECT array_agg(a.id)
          INTO v_ancestor_ids
        FROM ancestors a
        JOIN omc_core.entities e ON e.id = a.id
        WHERE e.deleted_at IS NOT NULL;

        IF v_ancestor_ids IS NOT NULL THEN
          v_target_ids := array_cat(v_target_ids, v_ancestor_ids);
        END IF;
      END IF;
    END IF;
  END IF;

  WITH updated AS (
    UPDATE omc_core.entities e
    SET deleted_at = NULL,
        updated_at = now()
    WHERE e.id = ANY(v_target_ids)
      AND e.deleted_at IS NOT NULL
    RETURNING e.id
  )
  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[]), count(*)::int
    INTO v_restored_ids, v_restored_count
  FROM updated;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'archive',
    p_entity_id,
    v_actor_id,
    v_actor_sub,
    v_restored_ids,
    jsonb_build_object(
      'action', 'restore',
      'entity_kind', v_kind,
      'root_id', p_entity_id,
      'restored_count', v_restored_count,
      'detached_from_deleted_parent', v_detached
    )
  );

  RETURN jsonb_build_object(
    'restored_ids', v_restored_ids,
    'restored_count', v_restored_count,
    'detached_from_deleted_parent', v_detached
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. api.restore_entities
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.restore_entities(
  p_entity_ids uuid[],
  p_restore_ancestors boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_id uuid;
  v_res jsonb;
  v_all_restored uuid[] := ARRAY[]::uuid[];
  v_ret_ids uuid[];
  v_any_detached boolean := false;
BEGIN
  IF p_entity_ids IS NULL OR cardinality(p_entity_ids) = 0 THEN
    RAISE EXCEPTION 'p_entity_ids cannot be empty'
      USING ERRCODE = '22023';
  END IF;

  -- Pass 1: Roots first (items whose direct parent is NOT in p_entity_ids)
  FOREACH v_id IN ARRAY p_entity_ids LOOP
    IF v_id = ANY(v_all_restored) THEN
      CONTINUE;
    END IF;

    IF EXISTS (
      SELECT 1 FROM omc_core.documents d WHERE d.entity_id = v_id AND d.parent_doc_id = ANY(p_entity_ids)
      UNION ALL
      SELECT 1 FROM omc_core.contexts c WHERE c.entity_id = v_id AND c.parent_context_id = ANY(p_entity_ids)
      UNION ALL
      SELECT 1 FROM omc_core.relationships r WHERE r.source_id = v_id AND r.relationship_type = 'PART_OF' AND r.target_id = ANY(p_entity_ids)
    ) THEN
      CONTINUE;
    END IF;

    v_res := api.restore_entity(v_id, p_restore_ancestors);
    SELECT array_agg(x::uuid)
      INTO v_ret_ids
    FROM jsonb_array_elements_text(v_res->'restored_ids') AS x;

    IF v_ret_ids IS NOT NULL THEN
      v_all_restored := array_cat(v_all_restored, v_ret_ids);
    END IF;

    v_any_detached := v_any_detached OR COALESCE((v_res->>'detached_from_deleted_parent')::boolean, false);
  END LOOP;

  -- Pass 2: Remaining items
  FOREACH v_id IN ARRAY p_entity_ids LOOP
    IF v_id = ANY(v_all_restored) THEN
      CONTINUE;
    END IF;

    v_res := api.restore_entity(v_id, p_restore_ancestors);
    SELECT array_agg(x::uuid)
      INTO v_ret_ids
    FROM jsonb_array_elements_text(v_res->'restored_ids') AS x;

    IF v_ret_ids IS NOT NULL THEN
      v_all_restored := array_cat(v_all_restored, v_ret_ids);
    END IF;

    v_any_detached := v_any_detached OR COALESCE((v_res->>'detached_from_deleted_parent')::boolean, false);
  END LOOP;

  -- Deduplicate v_all_restored
  SELECT COALESCE(array_agg(DISTINCT id), ARRAY[]::uuid[])
    INTO v_all_restored
  FROM unnest(v_all_restored) AS id;

  RETURN jsonb_build_object(
    'restored_ids', v_all_restored,
    'restored_count', cardinality(v_all_restored),
    'detached_from_deleted_parent', v_any_detached
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. api.list_trash_entities
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.list_trash_entities(
  p_entity_kind text DEFAULT NULL,
  p_limit int DEFAULT 100,
  p_offset int DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  entity_kind text,
  code text,
  name text,
  status text,
  deleted_at timestamptz,
  deleted_by text,
  created_by text,
  cascade_child_count int
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_limit int := LEAST(COALESCE(p_limit, 100), 200);
  v_offset int := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_anon cannot view trash'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  RETURN QUERY
  WITH latest_soft_delete AS (
    SELECT DISTINCT ON (pa.entity_id)
      pa.entity_id,
      pa.actor_sub AS deleted_by,
      pa.used_entity_ids,
      pa.started_at
    FROM omc_core.prov_activities pa
    WHERE pa.payload->>'action' = 'soft_delete'
    ORDER BY pa.entity_id, pa.started_at DESC
  ),
  cascade_children AS (
    SELECT DISTINCT child_id
    FROM latest_soft_delete lsd
    JOIN omc_core.entities pe ON pe.id = lsd.entity_id,
    LATERAL unnest(lsd.used_entity_ids) AS child_id
    WHERE pe.deleted_at IS NOT NULL
      AND child_id <> lsd.entity_id
  )
  SELECT
    e.id,
    e.entity_kind,
    e.code,
    e.name,
    e.status,
    e.deleted_at,
    lsd.deleted_by,
    e.created_by,
    COALESCE((
      SELECT count(*)::int
      FROM omc_core.entities ce
      WHERE ce.id = ANY(lsd.used_entity_ids)
        AND ce.id <> e.id
        AND ce.deleted_at IS NOT NULL
    ), 0) AS cascade_child_count
  FROM omc_core.entities e
  LEFT JOIN latest_soft_delete lsd ON lsd.entity_id = e.id
  WHERE e.deleted_at IS NOT NULL
    AND (p_entity_kind IS NULL OR e.entity_kind = p_entity_kind)
    AND NOT EXISTS (
      SELECT 1 FROM cascade_children cc WHERE cc.child_id = e.id
    )
    AND (
      pg_has_role(v_role, 'studio_director', 'MEMBER')
      OR e.created_by = v_sub
      OR (lsd.deleted_by IS NOT NULL AND lsd.deleted_by = v_actor_sub)
      OR EXISTS (
        SELECT 1 FROM omc_core.tasks t
        WHERE t.entity_id = e.id AND v_actor_id IS NOT NULL AND t.assignee_id = v_actor_id
      )
      OR EXISTS (
        SELECT 1
        FROM omc_core.relationships r
        JOIN omc_core.participants p ON p.entity_id = r.target_id
        WHERE r.source_id = e.id
          AND r.relationship_type = 'ASSIGNED_TO'
          AND p.oidc_sub = v_sub
      )
    )
  ORDER BY e.deleted_at DESC
  LIMIT v_limit OFFSET v_offset;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. api.purge_entity
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.purge_entity(
  p_entity_id uuid
)
RETURNS jsonb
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
  v_deleted_at timestamptz;
  v_purged_ids uuid[];
  v_purged_count int := 0;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_admin', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_admin required to purge entities'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.entity_kind, e.deleted_at
    INTO v_kind, v_deleted_at
  FROM omc_core.entities e
  WHERE e.id = p_entity_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entity % not found', p_entity_id USING ERRCODE = 'P0002';
  END IF;

  IF v_deleted_at IS NULL THEN
    RAISE EXCEPTION 'Entity % is not in trash (deleted_at is null); cannot purge without soft delete first', p_entity_id
      USING ERRCODE = '22023';
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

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
  to_purge AS (
    SELECT d.id
    FROM descendants d
    JOIN omc_core.entities e ON e.id = d.id
    WHERE e.deleted_at IS NOT NULL
  ),
  purged AS (
    DELETE FROM omc_core.entities e
    WHERE e.id IN (SELECT id FROM to_purge)
    RETURNING e.id
  )
  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[]), count(*)::int
    INTO v_purged_ids, v_purged_count
  FROM purged;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'archive',
    NULL,
    v_actor_id,
    v_actor_sub,
    v_purged_ids,
    jsonb_build_object(
      'action', 'purge',
      'entity_kind', v_kind,
      'root_id', p_entity_id,
      'purged_count', v_purged_count
    )
  );

  RETURN jsonb_build_object(
    'purged_ids', v_purged_ids,
    'purged_count', v_purged_count
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- Function Grants & Revokes
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION api.soft_delete_entities(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.restore_entity(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.restore_entities(uuid[], boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.list_trash_entities(text, int, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.purge_entity(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION api.soft_delete_entities(uuid[])
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.restore_entity(uuid, boolean)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.restore_entities(uuid[], boolean)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.list_trash_entities(text, int, int)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.purge_entity(uuid)
  TO studio_admin;
