-- migrate:up
ALTER TABLE omc_core.contexts
  ADD COLUMN IF NOT EXISTS sort_order double precision NOT NULL DEFAULT 1000;

GRANT SELECT (sort_order) ON omc_core.contexts
  TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_contexts
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.custom_attrs,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  c.context_type,
  c.parent_context_id,
  c.frame_start,
  c.frame_end,
  c.fps,
  e.archived_at,
  e.external_links,
  c.sort_order
FROM omc_core.entities e
JOIN omc_core.contexts c ON c.entity_id = e.id;

COMMENT ON VIEW api.v1_contexts IS E'@primaryKey id\n@foreignKey (parent_context_id) references api.v1_contexts (id)';

GRANT SELECT ON api.v1_contexts
  TO studio_anon, studio_artist, studio_director, studio_admin;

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

REVOKE ALL ON FUNCTION api.move_context(uuid, uuid, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.move_context(uuid, uuid, double precision)
  TO studio_artist, studio_director, studio_admin;

-- migrate:down
DROP FUNCTION IF EXISTS api.move_context(uuid, uuid, double precision);

CREATE OR REPLACE VIEW api.v1_contexts
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.custom_attrs,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  c.context_type,
  c.parent_context_id,
  c.frame_start,
  c.frame_end,
  c.fps,
  e.archived_at,
  e.external_links
FROM omc_core.entities e
JOIN omc_core.contexts c ON c.entity_id = e.id;

COMMENT ON VIEW api.v1_contexts IS E'@primaryKey id\n@foreignKey (parent_context_id) references api.v1_contexts (id)';

GRANT SELECT ON api.v1_contexts
  TO studio_anon, studio_artist, studio_director, studio_admin;

ALTER TABLE omc_core.contexts
  DROP COLUMN IF EXISTS sort_order;
