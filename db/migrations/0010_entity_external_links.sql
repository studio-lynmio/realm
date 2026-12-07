-- migrate:up
ALTER TABLE omc_core.entities
  ADD COLUMN IF NOT EXISTS external_links jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS chk_entities_external_links_array,
  ADD CONSTRAINT chk_entities_external_links_array CHECK (
    jsonb_typeof(external_links) = 'array'
  );

GRANT SELECT (external_links) ON omc_core.entities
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
  e.external_links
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
  e.external_links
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
  e.external_links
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
  e.external_links
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)\n@foreignKey (assignee_id) references api.v1_participants (id)';

GRANT SELECT ON api.v1_tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;
