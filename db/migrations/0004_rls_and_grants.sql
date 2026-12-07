-- migrate:up
CREATE OR REPLACE FUNCTION omc_core.current_caller_role()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(NULLIF(current_setting('role', true), 'none'), 'studio_anon');
$$;

CREATE OR REPLACE FUNCTION omc_core.current_caller_sub()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('jwt.claims.sub', true), '');
$$;

REVOKE ALL ON SCHEMA omc_core FROM PUBLIC;
GRANT USAGE ON SCHEMA omc_core TO studio_anon, studio_artist, studio_director, studio_admin;

REVOKE ALL ON ALL TABLES IN SCHEMA omc_core
  FROM PUBLIC, studio_anon, studio_artist, studio_director, studio_admin;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA omc_core
  FROM studio_anon, studio_artist, studio_director, studio_admin;

-- Explicit column-level SELECT grants (excluding participants.email & participants.oidc_sub from studio_anon)
GRANT SELECT (
  id, entity_kind, code, name, description, status, custom_attrs,
  created_by, created_at, updated_at, deleted_at
) ON omc_core.entities TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  entity_id, entity_kind, context_type, parent_context_id, frame_start, frame_end, fps
) ON omc_core.contexts TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  entity_id, entity_kind, participant_type, role_tier, department, is_active
) ON omc_core.participants TO studio_anon;

GRANT SELECT (
  entity_id, entity_kind, participant_type, oidc_sub, role_tier, email, department, is_active
) ON omc_core.participants TO studio_artist, studio_director, studio_admin;

GRANT SELECT (
  entity_id, entity_kind, asset_type, version_label, dcc_software, usd_path,
  r2_object_key, mime_type, byte_size, checksum_sha256, context_id
) ON omc_core.assets TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  entity_id, entity_kind, task_type, priority, assignee_id, context_id,
  start_at, due_at, estimated_hours, actual_hours, frame_range
) ON omc_core.tasks TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  entity_id, entity_kind, channel_type, platform, channel_url, target_region, owner_id
) ON omc_core.distribution_channels TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  id, source_id, target_id, relationship_type, metadata, created_by, created_at
) ON omc_core.relationships TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  id, activity_type, entity_id, actor_id, actor_sub,
  used_entity_ids, generated_entity_ids, payload, started_at, ended_at
) ON omc_core.prov_activities TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  id, name, target_kind, owner_sub, is_shared, view_state, created_at, updated_at
) ON omc_core.saved_views TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  entity_kind, subtype, schema_json
) ON omc_core.custom_attr_schemas TO studio_anon, studio_artist, studio_director, studio_admin;

-- Enable and force RLS on all omc_core tables
ALTER TABLE omc_core.entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.entities FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.contexts ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.contexts FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.participants FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.assets FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.tasks FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.distribution_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.distribution_channels FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.relationships FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.prov_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.prov_activities FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.saved_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.saved_views FORCE ROW LEVEL SECURITY;

ALTER TABLE omc_core.custom_attr_schemas ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.custom_attr_schemas FORCE ROW LEVEL SECURITY;

-- Policies: entities
CREATE POLICY entities_select_policy ON omc_core.entities
  FOR SELECT
  USING (
    deleted_at IS NULL
    OR pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER')
  );

CREATE POLICY entities_insert_policy ON omc_core.entities
  FOR INSERT
  WITH CHECK (
    pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER')
    OR (
      entity_kind IN ('context', 'distribution_channel')
      AND pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    )
    OR (
      entity_kind IN ('asset', 'task')
      AND pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
    )
  );

CREATE POLICY entities_update_policy ON omc_core.entities
  FOR UPDATE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND entity_kind IN ('asset', 'task')
      AND (
        created_by = omc_core.current_caller_sub()
        OR EXISTS (
          SELECT 1
          FROM omc_core.tasks t
          JOIN omc_core.participants p ON p.entity_id = t.assignee_id
          WHERE t.entity_id = entities.id
            AND p.oidc_sub = omc_core.current_caller_sub()
        )
        OR EXISTS (
          SELECT 1
          FROM omc_core.relationships r
          JOIN omc_core.participants p ON p.entity_id = r.target_id
          WHERE r.source_id = entities.id
            AND r.relationship_type = 'ASSIGNED_TO'
            AND p.oidc_sub = omc_core.current_caller_sub()
        )
      )
    )
  )
  WITH CHECK (
    pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
  );

CREATE POLICY entities_delete_policy ON omc_core.entities
  FOR DELETE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

-- Policies: contexts
CREATE POLICY contexts_select_policy ON omc_core.contexts
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM omc_core.entities e
      WHERE e.id = contexts.entity_id
        AND (e.deleted_at IS NULL OR pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
    )
  );

CREATE POLICY contexts_insert_policy ON omc_core.contexts
  FOR INSERT
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER'));

CREATE POLICY contexts_update_policy ON omc_core.contexts
  FOR UPDATE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER'))
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER'));

CREATE POLICY contexts_delete_policy ON omc_core.contexts
  FOR DELETE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

-- Policies: participants
CREATE POLICY participants_select_policy ON omc_core.participants
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM omc_core.entities e
      WHERE e.id = participants.entity_id
        AND (e.deleted_at IS NULL OR pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
    )
  );

CREATE POLICY participants_insert_policy ON omc_core.participants
  FOR INSERT
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

CREATE POLICY participants_update_policy ON omc_core.participants
  FOR UPDATE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

CREATE POLICY participants_delete_policy ON omc_core.participants
  FOR DELETE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

-- Policies: assets
CREATE POLICY assets_select_policy ON omc_core.assets
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM omc_core.entities e
      WHERE e.id = assets.entity_id
        AND (e.deleted_at IS NULL OR pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
    )
  );

CREATE POLICY assets_insert_policy ON omc_core.assets
  FOR INSERT
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

CREATE POLICY assets_update_policy ON omc_core.assets
  FOR UPDATE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND EXISTS (
        SELECT 1 FROM omc_core.entities e
        WHERE e.id = assets.entity_id
          AND (
            e.created_by = omc_core.current_caller_sub()
            OR EXISTS (
              SELECT 1
              FROM omc_core.relationships r
              JOIN omc_core.participants p ON p.entity_id = r.target_id
              WHERE r.source_id = e.id
                AND r.relationship_type = 'ASSIGNED_TO'
                AND p.oidc_sub = omc_core.current_caller_sub()
            )
          )
      )
    )
  )
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

CREATE POLICY assets_delete_policy ON omc_core.assets
  FOR DELETE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

-- Policies: tasks
CREATE POLICY tasks_select_policy ON omc_core.tasks
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM omc_core.entities e
      WHERE e.id = tasks.entity_id
        AND (e.deleted_at IS NULL OR pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
    )
  );

CREATE POLICY tasks_insert_policy ON omc_core.tasks
  FOR INSERT
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

CREATE POLICY tasks_update_policy ON omc_core.tasks
  FOR UPDATE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND (
        EXISTS (
          SELECT 1 FROM omc_core.participants p
          WHERE p.entity_id = tasks.assignee_id
            AND p.oidc_sub = omc_core.current_caller_sub()
        )
        OR EXISTS (
          SELECT 1 FROM omc_core.entities e
          WHERE e.id = tasks.entity_id
            AND (
              e.created_by = omc_core.current_caller_sub()
              OR EXISTS (
                SELECT 1
                FROM omc_core.relationships r
                JOIN omc_core.participants p ON p.entity_id = r.target_id
                WHERE r.source_id = e.id
                  AND r.relationship_type = 'ASSIGNED_TO'
                  AND p.oidc_sub = omc_core.current_caller_sub()
              )
            )
        )
      )
    )
  )
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

CREATE POLICY tasks_delete_policy ON omc_core.tasks
  FOR DELETE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

-- Policies: distribution_channels
CREATE POLICY distribution_channels_select_policy ON omc_core.distribution_channels
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM omc_core.entities e
      WHERE e.id = distribution_channels.entity_id
        AND (e.deleted_at IS NULL OR pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
    )
  );

CREATE POLICY distribution_channels_insert_policy ON omc_core.distribution_channels
  FOR INSERT
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER'));

CREATE POLICY distribution_channels_update_policy ON omc_core.distribution_channels
  FOR UPDATE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER'))
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER'));

CREATE POLICY distribution_channels_delete_policy ON omc_core.distribution_channels
  FOR DELETE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

-- Policies: relationships
CREATE POLICY relationships_select_policy ON omc_core.relationships
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM omc_core.entities s
      WHERE s.id = relationships.source_id
        AND (s.deleted_at IS NULL OR pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
    )
    AND EXISTS (
      SELECT 1 FROM omc_core.entities t
      WHERE t.id = relationships.target_id
        AND (t.deleted_at IS NULL OR pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
    )
  );

CREATE POLICY relationships_insert_policy ON omc_core.relationships
  FOR INSERT
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

CREATE POLICY relationships_update_policy ON omc_core.relationships
  FOR UPDATE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER'))
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER'));

CREATE POLICY relationships_delete_policy ON omc_core.relationships
  FOR DELETE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND created_by = omc_core.current_caller_sub()
    )
  );

-- Policies: prov_activities
CREATE POLICY prov_activities_select_policy ON omc_core.prov_activities
  FOR SELECT
  USING (true);

CREATE POLICY prov_activities_insert_policy ON omc_core.prov_activities
  FOR INSERT
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

CREATE POLICY prov_activities_update_policy ON omc_core.prov_activities
  FOR UPDATE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

CREATE POLICY prov_activities_delete_policy ON omc_core.prov_activities
  FOR DELETE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

-- Policies: saved_views
CREATE POLICY saved_views_select_policy ON omc_core.saved_views
  FOR SELECT
  USING (
    is_shared = true
    OR owner_sub = omc_core.current_caller_sub()
    OR pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER')
  );

CREATE POLICY saved_views_insert_policy ON omc_core.saved_views
  FOR INSERT
  WITH CHECK (
    pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND owner_sub = omc_core.current_caller_sub()
    )
  );

CREATE POLICY saved_views_update_policy ON omc_core.saved_views
  FOR UPDATE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND owner_sub = omc_core.current_caller_sub()
    )
  )
  WITH CHECK (
    pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND owner_sub = omc_core.current_caller_sub()
    )
  );

CREATE POLICY saved_views_delete_policy ON omc_core.saved_views
  FOR DELETE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND owner_sub = omc_core.current_caller_sub()
    )
  );

-- Policies: custom_attr_schemas
CREATE POLICY custom_attr_schemas_select_policy ON omc_core.custom_attr_schemas
  FOR SELECT
  USING (true);

CREATE POLICY custom_attr_schemas_insert_policy ON omc_core.custom_attr_schemas
  FOR INSERT
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

CREATE POLICY custom_attr_schemas_update_policy ON omc_core.custom_attr_schemas
  FOR UPDATE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

CREATE POLICY custom_attr_schemas_delete_policy ON omc_core.custom_attr_schemas
  FOR DELETE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

-- migrate:down
DROP POLICY IF EXISTS custom_attr_schemas_delete_policy ON omc_core.custom_attr_schemas;
DROP POLICY IF EXISTS custom_attr_schemas_update_policy ON omc_core.custom_attr_schemas;
DROP POLICY IF EXISTS custom_attr_schemas_insert_policy ON omc_core.custom_attr_schemas;
DROP POLICY IF EXISTS custom_attr_schemas_select_policy ON omc_core.custom_attr_schemas;

DROP POLICY IF EXISTS saved_views_delete_policy ON omc_core.saved_views;
DROP POLICY IF EXISTS saved_views_update_policy ON omc_core.saved_views;
DROP POLICY IF EXISTS saved_views_insert_policy ON omc_core.saved_views;
DROP POLICY IF EXISTS saved_views_select_policy ON omc_core.saved_views;

DROP POLICY IF EXISTS prov_activities_delete_policy ON omc_core.prov_activities;
DROP POLICY IF EXISTS prov_activities_update_policy ON omc_core.prov_activities;
DROP POLICY IF EXISTS prov_activities_insert_policy ON omc_core.prov_activities;
DROP POLICY IF EXISTS prov_activities_select_policy ON omc_core.prov_activities;

DROP POLICY IF EXISTS relationships_delete_policy ON omc_core.relationships;
DROP POLICY IF EXISTS relationships_update_policy ON omc_core.relationships;
DROP POLICY IF EXISTS relationships_insert_policy ON omc_core.relationships;
DROP POLICY IF EXISTS relationships_select_policy ON omc_core.relationships;

DROP POLICY IF EXISTS distribution_channels_delete_policy ON omc_core.distribution_channels;
DROP POLICY IF EXISTS distribution_channels_update_policy ON omc_core.distribution_channels;
DROP POLICY IF EXISTS distribution_channels_insert_policy ON omc_core.distribution_channels;
DROP POLICY IF EXISTS distribution_channels_select_policy ON omc_core.distribution_channels;

DROP POLICY IF EXISTS tasks_delete_policy ON omc_core.tasks;
DROP POLICY IF EXISTS tasks_update_policy ON omc_core.tasks;
DROP POLICY IF EXISTS tasks_insert_policy ON omc_core.tasks;
DROP POLICY IF EXISTS tasks_select_policy ON omc_core.tasks;

DROP POLICY IF EXISTS assets_delete_policy ON omc_core.assets;
DROP POLICY IF EXISTS assets_update_policy ON omc_core.assets;
DROP POLICY IF EXISTS assets_insert_policy ON omc_core.assets;
DROP POLICY IF EXISTS assets_select_policy ON omc_core.assets;

DROP POLICY IF EXISTS participants_delete_policy ON omc_core.participants;
DROP POLICY IF EXISTS participants_update_policy ON omc_core.participants;
DROP POLICY IF EXISTS participants_insert_policy ON omc_core.participants;
DROP POLICY IF EXISTS participants_select_policy ON omc_core.participants;

DROP POLICY IF EXISTS contexts_delete_policy ON omc_core.contexts;
DROP POLICY IF EXISTS contexts_update_policy ON omc_core.contexts;
DROP POLICY IF EXISTS contexts_insert_policy ON omc_core.contexts;
DROP POLICY IF EXISTS contexts_select_policy ON omc_core.contexts;

DROP POLICY IF EXISTS entities_delete_policy ON omc_core.entities;
DROP POLICY IF EXISTS entities_update_policy ON omc_core.entities;
DROP POLICY IF EXISTS entities_insert_policy ON omc_core.entities;
DROP POLICY IF EXISTS entities_select_policy ON omc_core.entities;

DROP FUNCTION IF EXISTS omc_core.current_caller_sub();
DROP FUNCTION IF EXISTS omc_core.current_caller_role();
