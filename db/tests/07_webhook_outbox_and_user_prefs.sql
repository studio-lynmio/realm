BEGIN;
SELECT plan(14);

-- Seed test participants
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by)
VALUES
  ('77777777-7777-4777-8777-777777777701', 'participant', 'PRT-WB-ART1', 'WB Artist 1', 'active', 'admin-1'),
  ('77777777-7777-4777-8777-777777777702', 'participant', 'PRT-WB-ART2', 'WB Artist 2', 'active', 'admin-1'),
  ('77777777-7777-4777-8777-777777777703', 'participant', 'PRT-WB-DIR1', 'WB Director 1', 'active', 'admin-1');

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, oidc_sub, role_tier)
VALUES
  ('77777777-7777-4777-8777-777777777701', 'participant', 'artist', 'wb-art1', 'studio_artist'),
  ('77777777-7777-4777-8777-777777777702', 'participant', 'artist', 'wb-art2', 'studio_artist'),
  ('77777777-7777-4777-8777-777777777703', 'participant', 'director', 'wb-dir1', 'studio_director');

-- ============================================================================
-- Section 1: Transactional Webhook Outbox on WS-HumanTask transitions
-- ============================================================================

SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'wb-art1', true);

SELECT lives_ok(
  $$SELECT api.create_task('TSK-OUTBOX-1', 'Outbox Test Task 1', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set')$$,
  'artist creates task TSK-OUTBOX-1'
);

-- Claim and start task
SELECT lives_ok(
  $$SELECT api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-OUTBOX-1'))$$,
  'artist claims task'
);

SELECT lives_ok(
  $$SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-OUTBOX-1'))$$,
  'artist starts task'
);

-- Complete task: should enqueue task.completed
SELECT lives_ok(
  $$SELECT api.task_complete((SELECT id FROM api.v1_tasks WHERE code = 'TSK-OUTBOX-1'), '{"notes": "Completed successfully"}'::jsonb)$$,
  'artist completes task'
);

RESET ROLE;

SELECT is(
  (SELECT count(*)::int FROM omc_core.webhook_outbox WHERE event_type = 'task.completed' AND (payload->>'code') = 'TSK-OUTBOX-1'),
  1,
  'task.completed event enqueued in webhook_outbox'
);

SELECT is(
  (SELECT status FROM omc_core.webhook_outbox WHERE event_type = 'task.completed' AND (payload->>'code') = 'TSK-OUTBOX-1' LIMIT 1),
  'pending',
  'enqueued webhook event has pending status'
);

-- Test atomic rollback
SAVEPOINT test_outbox_rollback;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'wb-art1', true);
SELECT api.create_task('TSK-OUTBOX-RB', 'Outbox Rollback Task', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set');
SELECT api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-OUTBOX-RB'));
SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-OUTBOX-RB'));
SELECT api.task_fail((SELECT id FROM api.v1_tasks WHERE code = 'TSK-OUTBOX-RB'), 'Intentional failure');

RESET ROLE;

SELECT is(
  (SELECT count(*)::int FROM omc_core.webhook_outbox WHERE event_type = 'task.failed' AND (payload->>'code') = 'TSK-OUTBOX-RB'),
  1,
  'task.failed event present before rollback'
);

ROLLBACK TO SAVEPOINT test_outbox_rollback;

SELECT is(
  (SELECT count(*)::int FROM omc_core.webhook_outbox WHERE (payload->>'code') = 'TSK-OUTBOX-RB'),
  0,
  'rolled back task operation also rolls back webhook outbox entry'
);

-- ============================================================================
-- Section 2: User Preferences RLS and API Functions
-- ============================================================================

SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'wb-art1', true);

-- Artist 1 gets initial preferences (should be empty object)
SELECT is(
  api.get_my_preferences(),
  '{}'::jsonb,
  'initial preferences for wb-art1 is empty jsonb'
);

-- Artist 1 upserts preferences
SELECT is(
  api.upsert_my_preferences('{"accentColor": "blue", "showTaskOperationTooltips": true}'::jsonb),
  '{"accentColor": "blue", "showTaskOperationTooltips": true}'::jsonb,
  'wb-art1 upserts preferences successfully'
);

-- Artist 1 reads back preferences
SELECT is(
  api.get_my_preferences(),
  '{"accentColor": "blue", "showTaskOperationTooltips": true}'::jsonb,
  'wb-art1 reads back updated preferences'
);

-- Switch to Artist 2 (wb-art2)
SELECT set_config('jwt.claims.sub', 'wb-art2', true);

-- Artist 2 gets initial preferences (must be empty, isolated from art1)
SELECT is(
  api.get_my_preferences(),
  '{}'::jsonb,
  'wb-art2 preferences are empty and isolated from wb-art1'
);

-- Artist 2 cannot see wb-art1's row in omc_core.user_preferences via direct SELECT
SELECT is(
  (SELECT count(*)::int FROM omc_core.user_preferences WHERE user_sub = 'wb-art1'),
  0,
  'RLS prevents wb-art2 from seeing wb-art1 preferences row'
);

-- Artist 2 upserts own preferences
SELECT is(
  api.upsert_my_preferences('{"accentColor": "emerald"}'::jsonb),
  '{"accentColor": "emerald"}'::jsonb,
  'wb-art2 upserts own preferences'
);

SELECT * FROM finish();
ROLLBACK;
