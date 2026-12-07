-- migrate:up
ALTER TABLE omc_core.tasks
  ADD COLUMN IF NOT EXISTS defer_until timestamptz NULL,
  ADD COLUMN IF NOT EXISTS planned_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS task_kind text NOT NULL DEFAULT 'task';

ALTER TABLE omc_core.tasks
  DROP CONSTRAINT IF EXISTS chk_tasks_defer_before_due,
  ADD CONSTRAINT chk_tasks_defer_before_due CHECK (
    defer_until IS NULL OR due_at IS NULL OR defer_until <= due_at
  );

ALTER TABLE omc_core.tasks
  DROP CONSTRAINT IF EXISTS chk_tasks_task_kind,
  ADD CONSTRAINT chk_tasks_task_kind CHECK (
    task_kind IN ('task', 'milestone', 'service_task')
  );

GRANT SELECT (defer_until, planned_at, task_kind) ON omc_core.tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;

ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS chk_entities_status_by_kind;

ALTER TABLE omc_core.entities
  ADD CONSTRAINT chk_entities_status_by_kind CHECK (
    (entity_kind = 'asset' AND status IN ('draft', 'in_progress', 'in_review', 'approved', 'published', 'archived')) OR
    (entity_kind = 'task' AND status IN ('todo', 'in_progress', 'paused', 'blocked', 'in_review', 'done', 'cancelled')) OR
    (entity_kind = 'context' AND status IN ('planned', 'active', 'locked', 'completed', 'archived')) OR
    (entity_kind = 'distribution_channel' AND status IN ('planned', 'submitted', 'live', 'deprecated', 'archived')) OR
    (entity_kind = 'participant' AND status IN ('active', 'inactive', 'archived'))
  );

CREATE INDEX IF NOT EXISTS idx_prov_activities_type_started
  ON omc_core.prov_activities (activity_type, started_at);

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
  t.task_kind
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)\n@foreignKey (assignee_id) references api.v1_participants (id)';

GRANT SELECT ON api.v1_tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- migrate:down
DROP INDEX IF EXISTS omc_core.idx_prov_activities_type_started;

ALTER TABLE omc_core.tasks
  DROP CONSTRAINT IF EXISTS chk_tasks_task_kind,
  DROP CONSTRAINT IF EXISTS chk_tasks_defer_before_due,
  DROP COLUMN IF EXISTS task_kind CASCADE,
  DROP COLUMN IF EXISTS planned_at CASCADE,
  DROP COLUMN IF EXISTS defer_until CASCADE;
