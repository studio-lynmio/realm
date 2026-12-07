-- migrate:up
REVOKE ALL ON SCHEMA api FROM PUBLIC;
GRANT USAGE ON SCHEMA api TO studio_anon, studio_artist, studio_director, studio_admin;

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
  e.deleted_at
FROM omc_core.entities e;

COMMENT ON VIEW api.v1_entities IS E'@primaryKey id';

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
  c.fps
FROM omc_core.entities e
JOIN omc_core.contexts c ON c.entity_id = e.id;

COMMENT ON VIEW api.v1_contexts IS E'@primaryKey id\n@foreignKey (parent_context_id) references api.v1_contexts (id)';

CREATE OR REPLACE VIEW api.v1_participants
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
  p.participant_type,
  p.role_tier,
  p.department,
  p.is_active
FROM omc_core.entities e
JOIN omc_core.participants p ON p.entity_id = e.id;

COMMENT ON VIEW api.v1_participants IS E'@primaryKey id';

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
  a.context_id
FROM omc_core.entities e
JOIN omc_core.assets a ON a.entity_id = e.id;

COMMENT ON VIEW api.v1_assets IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)';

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
  t.frame_range
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)\n@foreignKey (assignee_id) references api.v1_participants (id)';

CREATE OR REPLACE VIEW api.v1_distribution_channels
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
  d.channel_type,
  d.platform,
  d.channel_url,
  d.target_region,
  d.owner_id
FROM omc_core.entities e
JOIN omc_core.distribution_channels d ON d.entity_id = e.id;

COMMENT ON VIEW api.v1_distribution_channels IS E'@primaryKey id\n@foreignKey (owner_id) references api.v1_participants (id)';

CREATE OR REPLACE VIEW api.v1_relationships
WITH (security_invoker = true) AS
SELECT
  r.id,
  r.source_id,
  r.target_id,
  r.relationship_type,
  r.metadata,
  r.created_by,
  r.created_at
FROM omc_core.relationships r;

COMMENT ON VIEW api.v1_relationships IS E'@primaryKey id\n@foreignKey (source_id) references api.v1_entities (id)\n@foreignKey (target_id) references api.v1_entities (id)';

CREATE OR REPLACE VIEW api.v1_prov_activities
WITH (security_invoker = true) AS
SELECT
  pa.id,
  pa.activity_type,
  pa.entity_id,
  pa.actor_id,
  pa.actor_sub,
  pa.used_entity_ids,
  pa.generated_entity_ids,
  pa.payload,
  pa.started_at,
  pa.ended_at
FROM omc_core.prov_activities pa;

COMMENT ON VIEW api.v1_prov_activities IS E'@primaryKey id\n@foreignKey (entity_id) references api.v1_entities (id)\n@foreignKey (actor_id) references api.v1_participants (id)';

CREATE OR REPLACE VIEW api.v1_saved_views
WITH (security_invoker = true) AS
SELECT
  sv.id,
  sv.name,
  sv.target_kind,
  sv.owner_sub,
  sv.is_shared,
  sv.view_state,
  sv.created_at,
  sv.updated_at
FROM omc_core.saved_views sv;

COMMENT ON VIEW api.v1_saved_views IS E'@primaryKey id';

GRANT SELECT ON
  api.v1_entities,
  api.v1_contexts,
  api.v1_participants,
  api.v1_assets,
  api.v1_tasks,
  api.v1_distribution_channels,
  api.v1_relationships,
  api.v1_prov_activities,
  api.v1_saved_views
TO studio_anon, studio_artist, studio_director, studio_admin;

-- migrate:down
DROP VIEW IF EXISTS api.v1_saved_views;
DROP VIEW IF EXISTS api.v1_prov_activities;
DROP VIEW IF EXISTS api.v1_relationships;
DROP VIEW IF EXISTS api.v1_distribution_channels;
DROP VIEW IF EXISTS api.v1_tasks;
DROP VIEW IF EXISTS api.v1_assets;
DROP VIEW IF EXISTS api.v1_participants;
DROP VIEW IF EXISTS api.v1_contexts;
DROP VIEW IF EXISTS api.v1_entities;
