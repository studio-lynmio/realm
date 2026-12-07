-- migrate:up
ALTER TABLE omc_core.entities
  ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';

GRANT SELECT (notes) ON omc_core.entities
  TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_entities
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
  e.archived_at,
  e.external_links,
  e.notes
FROM omc_core.entities e;

COMMENT ON VIEW api.v1_entities IS E'@primaryKey id';

GRANT SELECT ON api.v1_entities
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
  c.sort_order,
  e.notes
FROM omc_core.entities e
JOIN omc_core.contexts c ON c.entity_id = e.id;

COMMENT ON VIEW api.v1_contexts IS E'@primaryKey id\n@foreignKey (parent_context_id) references api.v1_contexts (id)';

GRANT SELECT ON api.v1_contexts
  TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_assets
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
  a.asset_type,
  a.version_label,
  a.dcc_software,
  a.usd_path,
  a.r2_object_key,
  a.mime_type,
  a.byte_size,
  a.checksum_sha256,
  a.context_id,
  e.archived_at,
  e.external_links,
  e.notes
FROM omc_core.entities e
JOIN omc_core.assets a ON a.entity_id = e.id;

COMMENT ON VIEW api.v1_assets IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)';

GRANT SELECT ON api.v1_assets
  TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_tasks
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
  t.task_type,
  t.priority,
  t.assignee_id,
  t.context_id,
  t.start_at,
  t.due_at,
  t.estimated_hours,
  t.actual_hours,
  t.frame_range,
  t.sort_order,
  e.archived_at,
  t.defer_until,
  t.planned_at,
  t.task_kind,
  e.external_links,
  e.notes
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)\n@foreignKey (assignee_id) references api.v1_participants (id)';

GRANT SELECT ON api.v1_tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;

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

REVOKE ALL ON FUNCTION api.set_entity_notes(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.set_entity_notes(uuid, text)
  TO studio_artist, studio_director, studio_admin;

-- migrate:down
DROP FUNCTION IF EXISTS api.set_entity_notes(uuid, text);

CREATE OR REPLACE VIEW api.v1_tasks
WITH (security_invoker = true) AS
SELECT
  e.id, e.entity_kind, e.code, e.name, e.description, e.status, e.custom_attrs,
  e.created_by, e.created_at, e.updated_at, e.deleted_at, t.task_type, t.priority,
  t.assignee_id, t.context_id, t.start_at, t.due_at, t.estimated_hours, t.actual_hours,
  t.frame_range, t.sort_order, e.archived_at, t.defer_until, t.planned_at, t.task_kind,
  e.external_links
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_assets
WITH (security_invoker = true) AS
SELECT
  e.id, e.entity_kind, e.code, e.name, e.description, e.status, e.custom_attrs,
  e.created_by, e.created_at, e.updated_at, e.deleted_at, a.asset_type, a.version_label,
  a.dcc_software, a.usd_path, a.r2_object_key, a.mime_type, a.byte_size, a.checksum_sha256,
  a.context_id, e.archived_at, e.external_links
FROM omc_core.entities e
JOIN omc_core.assets a ON a.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_contexts
WITH (security_invoker = true) AS
SELECT
  e.id, e.entity_kind, e.code, e.name, e.description, e.status, e.custom_attrs,
  e.created_by, e.created_at, e.updated_at, e.deleted_at, c.context_type, c.parent_context_id,
  c.frame_start, c.frame_end, c.fps, e.archived_at, e.external_links, c.sort_order
FROM omc_core.entities e
JOIN omc_core.contexts c ON c.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_entities
WITH (security_invoker = true) AS
SELECT
  e.id, e.entity_kind, e.code, e.name, e.description, e.status, e.custom_attrs,
  e.created_by, e.created_at, e.updated_at, e.deleted_at, e.archived_at, e.external_links
FROM omc_core.entities e;

ALTER TABLE omc_core.entities
  DROP COLUMN IF EXISTS notes;
