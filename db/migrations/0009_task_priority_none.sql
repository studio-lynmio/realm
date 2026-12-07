-- migrate:up
ALTER TABLE omc_core.tasks
  DROP CONSTRAINT IF EXISTS tasks_priority_check,
  ADD CONSTRAINT tasks_priority_check CHECK (
    priority IN ('none', 'low', 'medium', 'high', 'urgent')
  );

ALTER TABLE omc_core.tasks
  ALTER COLUMN priority SET DEFAULT 'none';
