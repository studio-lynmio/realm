BEGIN;
SELECT plan(59);

-- Seed test participants
INSERT INTO omc_core.entities (id, entity_kind, code, name, created_by)
VALUES
  ('33333333-3333-4333-8333-333333333301', 'participant', 'PRT-WS-ART1', 'WS Artist 1', 'admin-1'),
  ('33333333-3333-4333-8333-333333333302', 'participant', 'PRT-WS-ART2', 'WS Artist 2', 'admin-1'),
  ('33333333-3333-4333-8333-333333333303', 'participant', 'PRT-WS-REV1', 'WS Reviewer 1', 'admin-1'),
  ('33333333-3333-4333-8333-333333333304', 'participant', 'PRT-WS-DIR1', 'WS Director 1', 'admin-1');

INSERT INTO omc_core.participants (entity_id, entity_kind, oidc_sub, role_tier)
VALUES
  ('33333333-3333-4333-8333-333333333301', 'participant', 'ws-art1', 'studio_artist'),
  ('33333333-3333-4333-8333-333333333302', 'participant', 'ws-art2', 'studio_artist'),
  ('33333333-3333-4333-8333-333333333303', 'participant', 'ws-rev1', 'studio_artist'),
  ('33333333-3333-4333-8333-333333333304', 'participant', 'director-1', 'studio_director');

SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art1', true);

SELECT lives_ok(
  $$SELECT api.create_task('TSK-WS-1', 'WS Task 1', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set')$$,
  'artist creates task in ready state'
);

-- 2: Direct api.update_task changing actual_owner_id -> rejected (42501)
SELECT throws_ok(
  $$SELECT api.update_task(
    p_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'),
    p_actual_owner_id => '33333333-3333-4333-8333-333333333302'::uuid
  )$$,
  '42501',
  NULL,
  'direct update_task changing actual_owner_id is rejected with 42501'
);

-- 4-13: Full happy path: ready -> claim (reserved) -> start (in_progress) -> stop (reserved) -> release (ready) -> start (in_progress) -> suspend (suspended_in_progress) -> resume (in_progress) -> complete (completed)
SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE code = 'TSK-WS-1'),
  'ready',
  'initial unassigned task is ready'
);

SELECT is(
  (SELECT replace((api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).has_task_status, 'https://lynmio.com/ontology/task_status_', '')),
  'reserved',
  'potential owner claims ready task -> reserved'
);

SELECT is(
  (SELECT actual_owner_id FROM api.v1_tasks WHERE code = 'TSK-WS-1'),
  '33333333-3333-4333-8333-333333333301'::uuid,
  'claim sets actual_owner_id to claiming artist'
);

SELECT is(
  (SELECT replace((api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).has_task_status, 'https://lynmio.com/ontology/task_status_', '')),
  'in_progress',
  'actual owner starts reserved task -> in_progress'
);

SELECT is(
  (SELECT replace((api.task_stop((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).has_task_status, 'https://lynmio.com/ontology/task_status_', '')),
  'reserved',
  'actual owner stops in_progress task -> reserved'
);

SELECT is(
  (SELECT replace((api.task_release((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).has_task_status, 'https://lynmio.com/ontology/task_status_', '')),
  'ready',
  'actual owner releases reserved task -> ready'
);

SELECT is(
  (SELECT actual_owner_id FROM api.v1_tasks WHERE code = 'TSK-WS-1'),
  NULL,
  'release clears actual_owner_id'
);

SELECT is(
  (SELECT replace((api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).has_task_status, 'https://lynmio.com/ontology/task_status_', '')),
  'in_progress',
  'potential owner directly starts ready task -> auto-claims to in_progress'
);

SELECT is(
  (SELECT replace((api.task_suspend((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).has_task_status, 'https://lynmio.com/ontology/task_status_', '')),
  'suspended_in_progress',
  'actual owner suspends in_progress task -> suspended_in_progress'
);

SELECT is(
  (SELECT replace((api.task_resume((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'))).has_task_status, 'https://lynmio.com/ontology/task_status_', '')),
  'in_progress',
  'actual owner resumes suspended task -> in_progress'
);

SELECT is(
  (SELECT replace((api.task_complete(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-1'),
    '{"render_url": "s3://renders/out.exr"}'::jsonb
  )).has_task_status, 'https://lynmio.com/ontology/task_status_', '')),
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
  $$SELECT api.create_task('TSK-WS-EXCL', 'Task with Exclusion', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set')$$,
  'create task for exclusion test'
);

-- Exclude ws-art2 using api.link_entities
SELECT api.link_entities(
  (SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-EXCL'),
  '33333333-3333-4333-8333-333333333302'::uuid,
  'https://lynmio.com/ontology/excludedOwner',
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
    p_code => 'TSK-WS-SKIP',
    p_name => 'Skipable Task',
    p_is_skipable => false,
    p_has_task_functional_class => 'https://lynmio.com/ontology/create_set'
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
  $$SELECT api.update_task((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-SKIP'), p_is_skipable => true)$$,
  'set is_skipable to true via update_task'
);

SELECT is(
  (SELECT replace((api.task_skip((SELECT id FROM api.v1_tasks WHERE code = 'TSK-WS-SKIP'), 'skipped test')).has_task_status, 'https://lynmio.com/ontology/task_status_', '')),
  'obsolete',
  'task_skip transitions task to obsolete when is_skipable is true'
);

-- 25-28: task_exit cascades to PART_OF child tasks without touching already completed tasks
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);

SELECT lives_ok(
  $$SELECT api.create_task('TSK-TREE-ROOT', 'Tree Root', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set')$$,
  'director creates tree root task'
);

SELECT lives_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-TREE-C1', p_name => 'Child 1',
    p_parent_task_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-TREE-ROOT'),
    p_has_task_functional_class => 'https://lynmio.com/ontology/create_set'
  )$$,
  'create child 1 linked to root'
);

SELECT lives_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-TREE-C2', p_name => 'Child 2 (Done)',
    p_parent_task_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-TREE-ROOT'),
    p_has_task_functional_class => 'https://lynmio.com/ontology/create_set'
  )$$,
  'create child 2 linked to root'
);

-- Move Child 2 to completed
SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-TREE-C2'));
SELECT api.task_complete((SELECT id FROM api.v1_tasks WHERE code = 'TSK-TREE-C2'));

SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE code = 'TSK-TREE-C2'),
  'completed',
  'child 2 is completed prior to exit'
);

-- Exit on root
SELECT is(
  (SELECT replace((api.task_exit((SELECT id FROM api.v1_tasks WHERE code = 'TSK-TREE-ROOT'), 'project cancelled')).has_task_status, 'https://lynmio.com/ontology/task_status_', '')),
  'exited',
  'exit marks root task as exited'
);

SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE code = 'TSK-TREE-C1'),
  'exited',
  'exit cascades to non-final child 1'
);

SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE code = 'TSK-TREE-C2'),
  'completed',
  'exit does not alter already completed child 2'
);

-- 29-37: Zero-Camunda Review Loop:
-- Complete task & request review -> rejected -> Round 2 rework task reserved to maker -> complete review approved
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art1', true);

SELECT lives_ok(
  $$SELECT api.create_task('TSK-REV-SRC', 'Execution Task', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set')$$,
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
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE code = 'TSK-REV-SRC'),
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
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE code = 'TSK-REV-SRC'),
  'completed',
  'source execution task is marked completed'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_tasks WHERE COALESCE((custom_data->>'is_review')::boolean, false) AND custom_data->>'source_task_id' = (SELECT id::text FROM api.v1_tasks WHERE code = 'TSK-REV-SRC')),
  1,
  'review task is created linked to source task'
);

-- Switch to reviewer
SELECT set_config('jwt.claims.sub', 'ws-rev1', true);

SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE COALESCE((custom_data->>'is_review')::boolean, false) AND custom_data->>'source_task_id' = (SELECT id::text FROM api.v1_tasks WHERE code = 'TSK-REV-SRC')),
  'reserved',
  'review task is reserved to specified reviewer'
);

-- Reviewer starts review
SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE COALESCE((custom_data->>'is_review')::boolean, false) AND custom_data->>'source_task_id' = (SELECT id::text FROM api.v1_tasks WHERE code = 'TSK-REV-SRC')));

-- Reviewer rejects with feedback
SELECT lives_ok(
  $$SELECT api.task_complete_review(
    (SELECT id FROM api.v1_tasks WHERE COALESCE((custom_data->>'is_review')::boolean, false) AND custom_data->>'source_task_id' = (SELECT id::text FROM api.v1_tasks WHERE code = 'TSK-REV-SRC')),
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
  (SELECT actual_owner_id FROM api.v1_tasks WHERE description = 'Fix topology on nose'),
  '33333333-3333-4333-8333-333333333301'::uuid,
  'rework task is automatically reserved to original maker'
);

SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE description = 'Fix topology on nose'),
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
  (SELECT name FROM api.v1_tasks WHERE COALESCE((custom_data->>'is_review')::boolean, false) AND custom_data->>'review_round' = '2'),
  'Execution Task [Review #2]',
  'round 2 review task has clean name without stacking'
);

SELECT is(
  (SELECT (code LIKE 'TSK-REV-SRC-REV-2-%') FROM api.v1_tasks WHERE COALESCE((custom_data->>'is_review')::boolean, false) AND custom_data->>'review_round' = '2'),
  true,
  'round 2 review task code matches TSK-REV-SRC-REV-2-%'
);

-- Reviewer approves round 2
SELECT set_config('jwt.claims.sub', 'ws-rev1', true);

SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE COALESCE((custom_data->>'is_review')::boolean, false) AND custom_data->>'review_round' = '2'));

SELECT is(
  (SELECT replace((api.task_complete_review(
    (SELECT id FROM api.v1_tasks WHERE COALESCE((custom_data->>'is_review')::boolean, false) AND custom_data->>'review_round' = '2'),
    'approved',
    'LGTM'
  )).has_task_status, 'https://lynmio.com/ontology/task_status_', '')),
  'completed',
  'approved review completes successfully'
);

-- =========================================================================
-- Task Pack 3B: WS-HumanTask 1.1 §7.1.1 Authorization Matrix Tests
-- =========================================================================
-- Reset to artist1 and create a task, claim it to reserved
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art1', true);
SELECT api.create_task('TSK-AUTH-PARITY', 'Auth Parity Task', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set');
SELECT api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-AUTH-PARITY'));

-- Switch to studio_director (Business Administrator).
-- Per WS-HumanTask 1.1 §7.1.1, director CANNOT execute work directly (start/stop/complete/fail) on a task owned by someone else!
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);

-- 51: Director rejected on start when reserved by ws-art1
SELECT throws_ok(
  $$SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-AUTH-PARITY'))$$,
  '42501',
  'Permission denied: only Actual Owner can start reserved task (Business Administrators must delegate or release first)',
  '§7.1.1: Business Admin cannot start reserved task owned by another user'
);

-- Director delegates task to themselves or starts work after claiming. But artist starts work:
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art1', true);
SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-AUTH-PARITY'));

-- Now task is in_progress owned by ws-art1.
-- Switch back to director:
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);

-- 52: Director rejected on stop when in_progress by ws-art1
SELECT throws_ok(
  $$SELECT api.task_stop((SELECT id FROM api.v1_tasks WHERE code = 'TSK-AUTH-PARITY'))$$,
  '42501',
  'Permission denied: only Actual Owner can stop in_progress task (Business Administrators must delegate or release first)',
  '§7.1.1: Business Admin cannot stop in_progress task owned by another user'
);

-- 53: Director rejected on complete when in_progress by ws-art1
SELECT throws_ok(
  $$SELECT api.task_complete((SELECT id FROM api.v1_tasks WHERE code = 'TSK-AUTH-PARITY'), '{"result": 1}'::jsonb)$$,
  '42501',
  'Permission denied: only Actual Owner can complete task (Business Administrators must delegate or release first)',
  '§7.1.1: Business Admin cannot complete in_progress task owned by another user'
);

-- 54: Director rejected on fail when in_progress by ws-art1
SELECT throws_ok(
  $$SELECT api.task_fail((SELECT id FROM api.v1_tasks WHERE code = 'TSK-AUTH-PARITY'), 'Blocked by external dependency')$$,
  '42501',
  'Permission denied: only Actual Owner can fail task (Business Administrators must delegate or release first)',
  '§7.1.1: Business Admin cannot fail in_progress task owned by another user'
);

-- 55: But Director CAN perform coordination/lifecycle operations: e.g. task_exit
SELECT lives_ok(
  $$SELECT api.task_exit((SELECT id FROM api.v1_tasks WHERE code = 'TSK-AUTH-PARITY'), 'Administrative cancel')$$,
  '§7.1.1: Business Admin CAN perform coordination operation task_exit'
);

-- =========================================================================
-- Task Pack 3B: WS-HumanTask 1.1 §4.10.4 Subtask Event Propagation Tests
-- =========================================================================
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art1', true);

-- Create parent task and two subtasks
SELECT api.create_task('TSK-PARENT-1', 'Parent Task 1', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set');
SELECT api.create_task('TSK-CHILD-READY', 'Child Task Ready', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set');
SELECT api.create_task('TSK-CHILD-DONE', 'Child Task Done', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set');

RESET ROLE;
-- Form PART_OF relationships
INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, created_by)
VALUES
  ((SELECT id FROM api.v1_tasks WHERE code = 'TSK-CHILD-READY'), (SELECT id FROM api.v1_tasks WHERE code = 'TSK-PARENT-1'), 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf', (SELECT entity_id FROM omc_core.participants WHERE oidc_sub = 'ws-art1' LIMIT 1)),
  ((SELECT id FROM api.v1_tasks WHERE code = 'TSK-CHILD-DONE'), (SELECT id FROM api.v1_tasks WHERE code = 'TSK-PARENT-1'), 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf', (SELECT entity_id FROM omc_core.participants WHERE oidc_sub = 'ws-art1' LIMIT 1));
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art1', true);

-- Finish TSK-CHILD-DONE
SELECT api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-CHILD-DONE'));
SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-CHILD-DONE'));
SELECT api.task_complete((SELECT id FROM api.v1_tasks WHERE code = 'TSK-CHILD-DONE'), '{"sub": "done"}'::jsonb);

-- Claim and start parent
SELECT api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-PARENT-1'));
SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-PARENT-1'));

-- 56: Complete parent task -> triggers downward cascade to non-final subtasks
SELECT lives_ok(
  $$SELECT api.task_complete((SELECT id FROM api.v1_tasks WHERE code = 'TSK-PARENT-1'), '{"parent": "done"}'::jsonb)$$,
  '§4.10.4: complete parent task cascades to subtasks'
);

-- 57: Verify unfinished child was cascaded to exited
SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE code = 'TSK-CHILD-READY'),
  'exited',
  '§4.10.4: non-final subtask cascaded to exited when parent completed'
);

-- 58: Verify already completed child remains completed
SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE code = 'TSK-CHILD-DONE'),
  'completed',
  '§4.10.4: already completed subtask remains completed'
);

-- Test Suspend cascade
SELECT api.create_task('TSK-PARENT-SUSP', 'Parent Suspend Task', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set');
SELECT api.create_task('TSK-CHILD-ACT', 'Child Active Task', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set');

RESET ROLE;
INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, created_by)
VALUES
  ((SELECT id FROM api.v1_tasks WHERE code = 'TSK-CHILD-ACT'), (SELECT id FROM api.v1_tasks WHERE code = 'TSK-PARENT-SUSP'), 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf', (SELECT entity_id FROM omc_core.participants WHERE oidc_sub = 'ws-art1' LIMIT 1));
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'ws-art1', true);

SELECT api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-PARENT-SUSP'));
SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-PARENT-SUSP'));

-- 59: Suspend parent task
SELECT lives_ok(
  $$SELECT api.task_suspend((SELECT id FROM api.v1_tasks WHERE code = 'TSK-PARENT-SUSP'), '2026-12-31T23:59:59Z'::timestamptz)$$,
  '§4.10.4: suspend parent task cascades to subtasks'
);

-- 60: Verify child (which was ready) was cascaded to suspended_ready with suspend_until
SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE code = 'TSK-CHILD-ACT'),
  'suspended_ready',
  '§4.10.4: ready subtask cascaded to suspended_ready when parent suspended'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
