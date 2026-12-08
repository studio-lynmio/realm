-- migrate:up

-- 1. Drop existing constraint
ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS chk_entities_status_by_kind;

-- 2. Add 8-state constraint with NOT VALID so existing rows don't block it before migration
ALTER TABLE omc_core.entities
  ADD CONSTRAINT chk_entities_status_by_kind CHECK (
    (entity_kind = 'asset' AND status IN ('draft', 'in_progress', 'in_review', 'approved', 'published', 'archived')) OR
    (entity_kind = 'task' AND status IN ('inbox', 'planned', 'next', 'in_progress', 'paused', 'in_review', 'completed', 'cancelled')) OR
    (entity_kind = 'context' AND status IN ('planned', 'active', 'locked', 'completed', 'archived')) OR
    (entity_kind = 'distribution_channel' AND status IN ('planned', 'submitted', 'live', 'deprecated', 'archived')) OR
    (entity_kind = 'participant' AND status IN ('active', 'inactive', 'archived')) OR
    (entity_kind = 'document' AND status IN ('draft', 'active', 'archived'))
  ) NOT VALID;

-- 3. Migrate existing task statuses to 8-state model
UPDATE omc_core.entities
SET status = 'inbox'
WHERE entity_kind = 'task' AND status = 'todo';

UPDATE omc_core.entities
SET status = 'completed'
WHERE entity_kind = 'task' AND status = 'done';

UPDATE omc_core.entities
SET status = 'paused'
WHERE entity_kind = 'task' AND status = 'blocked';

ALTER TABLE omc_core.entities
  VALIDATE CONSTRAINT chk_entities_status_by_kind;

-- 4. Add completed_at column to omc_core.tasks
ALTER TABLE omc_core.tasks
  ADD COLUMN IF NOT EXISTS completed_at timestamptz NULL;

-- 4. Backfill completed_at for existing completed tasks
UPDATE omc_core.tasks t
SET completed_at = e.updated_at
FROM omc_core.entities e
WHERE t.entity_id = e.id AND e.status = 'completed' AND t.completed_at IS NULL;

-- 5. Grant select on completed_at
GRANT SELECT (completed_at) ON omc_core.tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- 6. Update api.v1_tasks view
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
  e.notes,
  t.completed_at
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)\n@foreignKey (assignee_id) references api.v1_participants (id)';

GRANT SELECT ON api.v1_tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- migrate:down
DROP VIEW IF EXISTS api.v1_tasks;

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

ALTER TABLE omc_core.tasks
  DROP COLUMN IF EXISTS completed_at;

ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS chk_entities_status_by_kind;

UPDATE omc_core.entities
SET status = 'todo'
WHERE entity_kind = 'task' AND status IN ('inbox', 'planned', 'next');

UPDATE omc_core.entities
SET status = 'done'
WHERE entity_kind = 'task' AND status = 'completed';

ALTER TABLE omc_core.entities
  ADD CONSTRAINT chk_entities_status_by_kind CHECK (
    (entity_kind = 'asset' AND status IN ('draft', 'in_progress', 'in_review', 'approved', 'published', 'archived')) OR
    (entity_kind = 'task' AND status IN ('todo', 'in_progress', 'paused', 'blocked', 'in_review', 'done', 'cancelled')) OR
    (entity_kind = 'context' AND status IN ('planned', 'active', 'locked', 'completed', 'archived')) OR
    (entity_kind = 'distribution_channel' AND status IN ('planned', 'submitted', 'live', 'deprecated', 'archived')) OR
    (entity_kind = 'participant' AND status IN ('active', 'inactive', 'archived')) OR
    (entity_kind = 'document' AND status IN ('draft', 'active', 'archived'))
  );
