BEGIN;
SELECT plan(50);

-- Seed test participants
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by)
VALUES
  ('33333333-3333-4333-8333-333333333301', 'participant', 'PRT-WS-ART1', 'WS Artist 1', 'active', 'admin-1'),
  ('33333333-3333-4333-8333-333333333302', 'participant', 'PRT-WS-ART2', 'WS Artist 2', 'active', 'admin-1'),
  ('33333333-3333-4333-8333-333333333303', 'participant', 'PRT-WS-REV1', 'WS Reviewer 1', 'active', 'admin-1'),
  ('33333333-3333-4333-8333-333333333304', 'participant', 'PRT-WS-DIR1', 'WS Director 1', 'active', 'admin-1');

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, oidc_sub, role_tier)
VALUES
  ('33333333-3333-4333-8333-333333333301', 'participant', 'artist', 'ws-art1', 'studio_artist'),
  ('33333333-3333-4333-8333-333333333302', 'participant', 'artist', 'ws-art2', 'studio_artist'),
  ('33333333-3333-4333-8333-333333333303', 'participant', 'artist', 'ws-rev1', 'studio_artist'),
  ('33333333-3333-4333-8333-333333333304', 'participant', 'director', 'director-1', 'studio_director');

-- 1-2: Direct api.transition_entity_status on task -> rejected (42501)
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art1', true);

SELECT lives_ok(
  $$SELECT api.create_task('TSK-WS-1', 'WS Task 1', 'modeling')$$,
  'artist creates task in ready state'
);

SELECT throws_ok(
  $$SELECT api.transition_entity_status((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'), 'in_progress')$$,
  '42501',
  NULL,
  'direct transition_entity_status on task is rejected with 42501'
);

-- 3: Direct api.update_task changing assignee_id -> rejected (42501)
SELECT throws_ok(
  $$SELECT api.update_task(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'),
    NULL, NULL, NULL,
    '33333333-3333-4333-8333-333333333302'::uuid
  )$$,
  '42501',
  NULL,
  'direct update_task changing assignee_id is rejected with 42501'
);

-- 4-13: Full happy path: ready -> claim (reserved) -> start (in_progress) -> stop (reserved) -> release (ready) -> start (in_progress) -> suspend (suspended_in_progress) -> resume (in_progress) -> complete (completed)
SELECT is(
  (SELECT status FROM api.v1_tasks WHERE code = 'TSK-WS-1'),
  'ready',
  'initial unassigned task is ready'
);

SELECT is(
  (SELECT (api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).status),
  'reserved',
  'potential owner claims ready task -> reserved'
);

SELECT is(
  (SELECT assignee_id FROM api.v1_tasks WHERE code = 'TSK-WS-1'),
  '33333333-3333-4333-8333-333333333301'::uuid,
  'claim sets assignee_id to claiming artist'
);

SELECT is(
  (SELECT (api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).status),
  'in_progress',
  'actual owner starts reserved task -> in_progress'
);

SELECT is(
  (SELECT (api.task_stop((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).status),
  'reserved',
  'actual owner stops in_progress task -> reserved'
);

SELECT is(
  (SELECT (api.task_release((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).status),
  'ready',
  'actual owner releases reserved task -> ready'
);

SELECT is(
  (SELECT assignee_id FROM api.v1_tasks WHERE code = 'TSK-WS-1'),
  NULL,
  'release clears assignee_id'
);

SELECT is(
  (SELECT (api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).status),
  'in_progress',
  'potential owner directly starts ready task -> auto-claims to in_progress'
);

SELECT is(
  (SELECT (api.task_suspend((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).status),
  'suspended_in_progress',
  'actual owner suspends in_progress task -> suspended_in_progress'
);

SELECT is(
  (SELECT (api.task_resume((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).status),
  'in_progress',
  'actual owner resumes suspended task -> in_progress'
);

SELECT is(
  (SELECT (api.task_complete(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'),
    '{"render_url": "s3://renders/out.exr"}'::jsonb
  )).status),
  'completed',
  'actual owner completes task -> completed'
);

SELECT is(
  (SELECT (output_data->>'render_url') FROM api.v1_tasks WHERE code = 'TSK-WS-1'),
  's3://renders/out.exr',
  'output_data is persisted on completed task'
);

-- 14-17: Terminal immutability
SELECT throws_ok(
  $$SELECT api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))$$,
  '22023',
  NULL,
  'calling claim on completed task fails with 22023'
);

SELECT throws_ok(
  $$SELECT api.task_release((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))$$,
  '22023',
  NULL,
  'calling release on completed task fails with 22023'
);

SELECT throws_ok(
  $$SELECT api.task_suspend((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))$$,
  '22023',
  NULL,
  'calling suspend on completed task fails with 22023'
);

-- 18-21: EXCLUDED_OWNER guard vs Open Pool
SELECT lives_ok(
  $$SELECT api.create_task('TSK-WS-EXCL', 'Task with Exclusion', 'modeling')$$,
  'create task for exclusion test'
);

-- Exclude ws-art2 using api.link_entities
SELECT api.link_entities(
  (SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-EXCL'),
  '33333333-3333-4333-8333-333333333302'::uuid,
  'EXCLUDED_OWNER',
  '{}'::jsonb
);

-- ws-art2 tries to claim -> blocked (42501)
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art2', true);

SELECT throws_ok(
  $$SELECT api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-EXCL'))$$,
  '42501',
  NULL,
  'excluded owner cannot claim task'
);

SELECT throws_ok(
  $$SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-EXCL'))$$,
  '42501',
  NULL,
  'excluded owner cannot start task'
);

-- ws-art1 is NOT excluded, open pool allows claim
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art1', true);

SELECT lives_ok(
  $$SELECT api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-EXCL'))$$,
  'unexcluded artist in open pool can claim task'
);

-- 22-24: skipable check
SELECT lives_ok(
  $$SELECT api.create_task(
    'TSK-WS-SKIP',
    'Skipable Task',
    'modeling',
    'none',
    NULL, NULL, NULL, NULL, NULL, NULL,
    '{}'::jsonb, NULL, NULL, NULL, 'task', false
  )$$,
  'create unskipable task'
);

SELECT throws_ok(
  $$SELECT api.task_skip((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-SKIP'), 'not needed')$$,
  '22023',
  NULL,
  'task_skip throws 22023 when is_skipable is false'
);

SELECT lives_ok(
  $$SELECT api.update_task((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-SKIP'), NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, false, false, false, NULL, false, true)$$,
  'set is_skipable to true via update_task'
);

SELECT is(
  (SELECT (api.task_skip((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-SKIP'), 'skipped test')).status),
  'obsolete',
  'task_skip transitions task to obsolete when is_skipable is true'
);

-- 25-28: task_protocol_exit cascades to PART_OF child tasks without touching already completed tasks
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);

SELECT lives_ok(
  $$SELECT api.create_task('TSK-TREE-ROOT', 'Tree Root', 'modeling')$$,
  'director creates tree root task'
);

SELECT lives_ok(
  $$SELECT api.create_task(
    'TSK-TREE-C1', 'Child 1', 'modeling', 'none', NULL, NULL, NULL, NULL, NULL, NULL,
    '{}'::jsonb, (SELECT id FROM api.v1_tasks WHERE code = 'TSK-TREE-ROOT')
  )$$,
  'create child 1 linked to root'
);

SELECT lives_ok(
  $$SELECT api.create_task(
    'TSK-TREE-C2', 'Child 2 (Done)', 'modeling', 'none', NULL, NULL, NULL, NULL, NULL, NULL,
    '{}'::jsonb, (SELECT id FROM api.v1_tasks WHERE code = 'TSK-TREE-ROOT')
  )$$,
  'create child 2 linked to root'
);

-- Move Child 2 to completed
SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-TREE-C2'));
SELECT api.task_complete((SELECT id FROM api.v1_tasks WHERE code = 'TSK-TREE-C2'));

SELECT is(
  (SELECT status FROM api.v1_tasks WHERE code = 'TSK-TREE-C2'),
  'completed',
  'child 2 is completed prior to exit'
);

-- Protocol exit on root
SELECT is(
  (SELECT (api.task_protocol_exit((SELECT id FROM api.v1_tasks WHERE code = 'TSK-TREE-ROOT'), 'project cancelled')).status),
  'exited',
  'protocol exit marks root task as exited'
);

SELECT is(
  (SELECT status FROM api.v1_tasks WHERE code = 'TSK-TREE-C1'),
  'exited',
  'protocol exit cascades to non-final child 1'
);

SELECT is(
  (SELECT status FROM api.v1_tasks WHERE code = 'TSK-TREE-C2'),
  'completed',
  'protocol exit does not alter already completed child 2'
);

-- 29-37: Zero-Camunda Review Loop:
-- Complete task & request review -> rejected -> Round 2 rework task reserved to maker -> complete review approved
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art1', true);

SELECT lives_ok(
  $$SELECT api.create_task('TSK-REV-SRC', 'Execution Task', 'modeling')$$,
  'artist 1 creates execution task'
);

SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-REV-SRC'));

-- Test: p_exclude_maker = true with p_reviewer_id = maker_id must throw 42501
SELECT throws_ok(
  $$SELECT api.task_complete_and_request_review(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-REV-SRC'),
    '{"asset_v": 1}'::jsonb,
    '33333333-3333-4333-8333-333333333301'::uuid,
    true
  )$$,
  '42501',
  NULL,
  'cannot assign maker as reviewer when p_exclude_maker is true'
);

-- Verify task is still in_progress
SELECT is(
  (SELECT status FROM api.v1_tasks WHERE code = 'TSK-REV-SRC'),
  'in_progress',
  'task remains in_progress after rejected request_review'
);

-- Complete and request review (default p_exclude_maker = false)
SELECT lives_ok(
  $$SELECT api.task_complete_and_request_review(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-REV-SRC'),
    '{"asset_v": 1}'::jsonb,
    '33333333-3333-4333-8333-333333333303'::uuid,
    false
  )$$,
  'maker completes execution task and requests review assigned to reviewer 1'
);

SELECT is(
  (SELECT status FROM api.v1_tasks WHERE code = 'TSK-REV-SRC'),
  'completed',
  'source execution task is marked completed'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_tasks WHERE task_type = 'review' AND custom_attrs->>'source_task_id' = (SELECT id::text FROM api.v1_tasks WHERE code = 'TSK-REV-SRC')),
  1,
  'review task is created linked to source task'
);

-- Switch to reviewer
SELECT set_config('jwt.claims.sub', 'ws-rev1', true);

SELECT is(
  (SELECT status FROM api.v1_tasks WHERE task_type = 'review' AND custom_attrs->>'source_task_id' = (SELECT id::text FROM api.v1_tasks WHERE code = 'TSK-REV-SRC')),
  'reserved',
  'review task is reserved to specified reviewer'
);

-- Reviewer starts review
SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE task_type = 'review' AND custom_attrs->>'source_task_id' = (SELECT id::text FROM api.v1_tasks WHERE code = 'TSK-REV-SRC')));

-- Reviewer rejects with feedback
SELECT lives_ok(
  $$SELECT api.task_complete_review(
    (SELECT id FROM api.v1_tasks WHERE task_type = 'review' AND custom_attrs->>'source_task_id' = (SELECT id::text FROM api.v1_tasks WHERE code = 'TSK-REV-SRC')),
    'rejected',
    'Fix topology on nose'
  )$$,
  'reviewer completes review with rejection'
);

-- Check Round 2 rework task
SELECT is(
  (SELECT count(*)::int FROM api.v1_tasks WHERE description = 'Fix topology on nose'),
  1,
  'rework task spawned with review comment as description'
);

SELECT is(
  (SELECT assignee_id FROM api.v1_tasks WHERE description = 'Fix topology on nose'),
  '33333333-3333-4333-8333-333333333301'::uuid,
  'rework task is automatically reserved to original maker'
);

SELECT is(
  (SELECT status FROM api.v1_tasks WHERE description = 'Fix topology on nose'),
  'reserved',
  'rework task has status reserved'
);

-- Check Round 2 rework task naming (no suffix stacking)
SELECT is(
  (SELECT name FROM api.v1_tasks WHERE description = 'Fix topology on nose'),
  'Execution Task [Rework #2]',
  'round 2 rework task has clean name without stacking'
);

SELECT is(
  (SELECT (code LIKE 'TSK-REV-SRC-RWK-2-%') FROM api.v1_tasks WHERE description = 'Fix topology on nose'),
  true,
  'round 2 rework task code matches TSK-REV-SRC-RWK-2-%'
);

-- Maker works on rework task and requests review 2
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art1', true);

SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE description = 'Fix topology on nose'));

SELECT lives_ok(
  $$SELECT api.task_complete_and_request_review(
    (SELECT id FROM api.v1_tasks WHERE description = 'Fix topology on nose'),
    '{"asset_v": 2}'::jsonb,
    '33333333-3333-4333-8333-333333333303'::uuid,
    false
  )$$,
  'maker completes rework task and requests round 2 review'
);

-- Check Round 2 review task naming (no suffix stacking)
SELECT is(
  (SELECT name FROM api.v1_tasks WHERE task_type = 'review' AND custom_attrs->>'review_round' = '2'),
  'Execution Task [Review #2]',
  'round 2 review task has clean name without stacking'
);

SELECT is(
  (SELECT (code LIKE 'TSK-REV-SRC-REV-2-%') FROM api.v1_tasks WHERE task_type = 'review' AND custom_attrs->>'review_round' = '2'),
  true,
  'round 2 review task code matches TSK-REV-SRC-REV-2-%'
);

-- Reviewer approves round 2
SELECT set_config('jwt.claims.sub', 'ws-rev1', true);

SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE task_type = 'review' AND custom_attrs->>'review_round' = '2'));

SELECT is(
  (SELECT (api.task_complete_review(
    (SELECT id FROM api.v1_tasks WHERE task_type = 'review' AND custom_attrs->>'review_round' = '2'),
    'approved',
    'LGTM'
  )).status),
  'completed',
  'approved review completes successfully'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
