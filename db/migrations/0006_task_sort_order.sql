-- migrate:up
ALTER TABLE omc_core.tasks
  ADD COLUMN IF NOT EXISTS sort_order double precision NOT NULL DEFAULT 1000;

GRANT SELECT (sort_order) ON omc_core.tasks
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
  t.sort_order
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

-- migrate:down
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

ALTER TABLE omc_core.tasks
  DROP COLUMN IF EXISTS sort_order;
