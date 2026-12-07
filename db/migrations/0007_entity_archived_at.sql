-- migrate:up
ALTER TABLE omc_core.entities
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

GRANT SELECT (archived_at) ON omc_core.entities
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
  e.archived_at
FROM omc_core.entities e;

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
  e.archived_at
FROM omc_core.entities e
JOIN omc_core.contexts c ON c.entity_id = e.id;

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
  p.is_active,
  e.archived_at
FROM omc_core.entities e
JOIN omc_core.participants p ON p.entity_id = e.id;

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
  e.archived_at
FROM omc_core.entities e
JOIN omc_core.assets a ON a.entity_id = e.id;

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
  e.archived_at
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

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
  d.owner_id,
  e.archived_at
FROM omc_core.entities e
JOIN omc_core.distribution_channels d ON d.entity_id = e.id;

-- migrate:down
ALTER TABLE omc_core.entities
  DROP COLUMN IF EXISTS archived_at CASCADE;
