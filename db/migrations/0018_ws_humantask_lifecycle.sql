-- migrate:up

-- 1. Drop existing chk_entities_status_by_kind
ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS chk_entities_status_by_kind;

-- 2. Add WS-HumanTask 1.1 12-state constraint with NOT VALID so existing rows don't block it before migration
ALTER TABLE omc_core.entities
  ADD CONSTRAINT chk_entities_status_by_kind CHECK (
    (entity_kind = 'asset' AND status IN ('draft', 'in_progress', 'in_review', 'approved', 'published', 'archived')) OR
    (entity_kind = 'task' AND status IN (
      'created', 'ready', 'reserved', 'in_progress',
      'suspended_ready', 'suspended_reserved', 'suspended_in_progress',
      'completed', 'failed', 'error', 'exited', 'obsolete'
    )) OR
    (entity_kind = 'context' AND status IN ('planned', 'active', 'locked', 'completed', 'archived')) OR
    (entity_kind = 'distribution_channel' AND status IN ('planned', 'submitted', 'live', 'deprecated', 'archived')) OR
    (entity_kind = 'participant' AND status IN ('active', 'inactive', 'archived')) OR
    (entity_kind = 'document' AND status IN ('draft', 'active', 'archived'))
  ) NOT VALID;

-- 3. Safely migrate existing task statuses to WS-HumanTask 1.1 model
-- inbox, planned, next -> reserved (if assignee_id IS NOT NULL) else ready
UPDATE omc_core.entities e
SET status = CASE
  WHEN t.assignee_id IS NOT NULL THEN 'reserved'
  ELSE 'ready'
END
FROM omc_core.tasks t
WHERE e.id = t.entity_id
  AND e.entity_kind = 'task'
  AND e.status IN ('inbox', 'planned', 'next');

-- in_progress, in_review -> in_progress (if assignee_id IS NOT NULL) else ready
UPDATE omc_core.entities e
SET status = CASE
  WHEN t.assignee_id IS NOT NULL THEN 'in_progress'
  ELSE 'ready'
END
FROM omc_core.tasks t
WHERE e.id = t.entity_id
  AND e.entity_kind = 'task'
  AND e.status IN ('in_progress', 'in_review');

-- paused -> suspended_in_progress (if assignee_id IS NOT NULL) else suspended_ready
UPDATE omc_core.entities e
SET status = CASE
  WHEN t.assignee_id IS NOT NULL THEN 'suspended_in_progress'
  ELSE 'suspended_ready'
END
FROM omc_core.tasks t
WHERE e.id = t.entity_id
  AND e.entity_kind = 'task'
  AND e.status = 'paused';

-- completed -> completed (already completed, noop)

-- cancelled -> exited (and backfill completed_at = COALESCE(completed_at, e.updated_at))
UPDATE omc_core.entities e
SET status = 'exited'
FROM omc_core.tasks t
WHERE e.id = t.entity_id
  AND e.entity_kind = 'task'
  AND e.status = 'cancelled';

UPDATE omc_core.tasks t
SET completed_at = COALESCE(t.completed_at, e.updated_at)
FROM omc_core.entities e
WHERE e.id = t.entity_id
  AND e.entity_kind = 'task'
  AND e.status = 'exited'
  AND t.completed_at IS NULL;

-- 4. Validate the entities status constraint
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE omc_core.entities
  VALIDATE CONSTRAINT chk_entities_status_by_kind;

-- 5. Add new columns to omc_core.tasks
ALTER TABLE omc_core.tasks
  ADD COLUMN IF NOT EXISTS is_skipable boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS suspend_until timestamptz NULL,
  ADD COLUMN IF NOT EXISTS output_data jsonb NULL,
  ADD COLUMN IF NOT EXISTS fault_name text NULL,
  ADD COLUMN IF NOT EXISTS fault_data jsonb NULL;

-- 6. Grant SELECT on new columns
GRANT SELECT (is_skipable, suspend_until, output_data, fault_name, fault_data)
  ON omc_core.tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- 7. Update relationships_relationship_type_check
ALTER TABLE omc_core.relationships
  DROP CONSTRAINT IF EXISTS relationships_relationship_type_check;

ALTER TABLE omc_core.relationships
  ADD CONSTRAINT relationships_relationship_type_check CHECK (
    relationship_type IN (
      'DEPENDS_ON',
      'PART_OF',
      'INSTANCE_OF',
      'DERIVED_FROM',
      'INPUT_TO',
      'OUTPUT_OF',
      'ASSIGNED_TO',
      'IN_CONTEXT',
      'DELIVERED_TO',
      'DOCUMENTS',
      'REFERENCES',
      'POTENTIAL_OWNER',
      'EXCLUDED_OWNER'
    )
  );

-- 8. Recreate api.v1_tasks view with new columns exposed
DROP VIEW IF EXISTS api.v1_tasks CASCADE;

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
  t.completed_at,
  t.is_skipable,
  t.suspend_until,
  t.output_data,
  t.fault_name,
  t.fault_data
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)\n@foreignKey (assignee_id) references api.v1_participants (id)';

GRANT SELECT ON api.v1_tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;


-- migrate:down

DROP VIEW IF EXISTS api.v1_tasks CASCADE;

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

ALTER TABLE omc_core.relationships
  DROP CONSTRAINT IF EXISTS relationships_relationship_type_check;

ALTER TABLE omc_core.relationships
  ADD CONSTRAINT relationships_relationship_type_check CHECK (
    relationship_type IN (
      'DEPENDS_ON',
      'PART_OF',
      'INSTANCE_OF',
      'DERIVED_FROM',
      'INPUT_TO',
      'OUTPUT_OF',
      'ASSIGNED_TO',
      'IN_CONTEXT',
      'DELIVERED_TO',
      'DOCUMENTS',
      'REFERENCES'
    )
  );

ALTER TABLE omc_core.tasks
  DROP COLUMN IF EXISTS is_skipable,
  DROP COLUMN IF EXISTS suspend_until,
  DROP COLUMN IF EXISTS output_data,
  DROP COLUMN IF EXISTS fault_name,
  DROP COLUMN IF EXISTS fault_data;

ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS chk_entities_status_by_kind;

-- Rollback task statuses to 8-state model
UPDATE omc_core.entities
SET status = 'inbox'
WHERE entity_kind = 'task' AND status IN ('created', 'ready');

UPDATE omc_core.entities
SET status = 'in_progress'
WHERE entity_kind = 'task' AND status = 'reserved';

UPDATE omc_core.entities
SET status = 'paused'
WHERE entity_kind = 'task' AND status IN ('suspended_ready', 'suspended_reserved', 'suspended_in_progress');

UPDATE omc_core.entities
SET status = 'cancelled'
WHERE entity_kind = 'task' AND status IN ('failed', 'error', 'exited', 'obsolete');

ALTER TABLE omc_core.entities
  ADD CONSTRAINT chk_entities_status_by_kind CHECK (
    (entity_kind = 'asset' AND status IN ('draft', 'in_progress', 'in_review', 'approved', 'published', 'archived')) OR
    (entity_kind = 'task' AND status IN ('inbox', 'planned', 'next', 'in_progress', 'paused', 'in_review', 'completed', 'cancelled')) OR
    (entity_kind = 'context' AND status IN ('planned', 'active', 'locked', 'completed', 'archived')) OR
    (entity_kind = 'distribution_channel' AND status IN ('planned', 'submitted', 'live', 'deprecated', 'archived')) OR
    (entity_kind = 'participant' AND status IN ('active', 'inactive', 'archived')) OR
    (entity_kind = 'document' AND status IN ('draft', 'active', 'archived'))
  );
