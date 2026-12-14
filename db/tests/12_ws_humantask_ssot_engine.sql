BEGIN;
SELECT plan(32);

-- Seed participants (director, artist1, artist2, artist3)
INSERT INTO omc_core.entities (id, entity_kind, code, name, created_by)
VALUES
  ('bbbbbbbb-0000-4000-8000-000000000001', 'participant', 'PRT-SSOT-DIR', 'SSOT Director', 'ssot-dir'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'participant', 'PRT-SSOT-ART1', 'SSOT Artist 1', 'ssot-dir'),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'participant', 'PRT-SSOT-ART2', 'SSOT Artist 2', 'ssot-dir'),
  ('bbbbbbbb-0000-4000-8000-000000000004', 'participant', 'PRT-SSOT-ART3', 'SSOT Artist 3', 'ssot-dir');

INSERT INTO omc_core.participants (entity_id, entity_kind, role_tier, oidc_sub, is_active)
VALUES
  ('bbbbbbbb-0000-4000-8000-000000000001', 'participant', 'studio_director', 'ssot-dir', true),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'participant', 'studio_artist', 'ssot-art1', true),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'participant', 'studio_artist', 'ssot-art2', true),
  ('bbbbbbbb-0000-4000-8000-000000000004', 'participant', 'studio_artist', 'ssot-art3', true);

-- Create root task via API RPC as director
SET LOCAL ROLE studio_admin;
SELECT set_config('jwt.claims.sub', 'ssot-dir', true);

SELECT ok(
  (SELECT id FROM api.create_task(
    p_code => 'TSK-SSOT-1',
    p_name => 'SSOT Root Task',
    p_priority => 2,
    p_defer_until => now() + interval '1 day',
    p_is_skipable => true,
    p_has_task_type => 'https://lynmio.com/ontology/user_task',
    p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish'
  )) IS NOT NULL,
  'created deferred root task in created status'
);

-- 1: Storage-layer bypass guard trigger blocks raw UPDATE on tasks.has_task_status
RESET ROLE;
SELECT throws_ok(
  $$UPDATE omc_core.tasks SET has_task_status = 'https://lynmio.com/ontology/task_status_ready'
    WHERE entity_id = (SELECT id FROM omc_core.entities WHERE code = 'TSK-SSOT-1')$$,
  '23514',
  NULL,
  'direct SQL UPDATE on omc_core.tasks.has_task_status is rejected with 23514'
);
SELECT throws_ok(
  $$UPDATE omc_core.tasks SET has_task_status = 'https://lynmio.com/ontology/task_status_in_progress'
    WHERE entity_id = (SELECT id FROM omc_core.entities WHERE code = 'TSK-SSOT-1')$$,
  '23514',
  NULL,
  'direct SQL UPDATE on omc_core.tasks.has_task_status to in_progress is rejected with 23514'
);
SET LOCAL ROLE studio_admin;

-- 3: task_available_operations never exposes error to human UI (even for studio_admin)
SELECT is(
  (SELECT count(*)::int FROM api.task_available_operations((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1'))
   WHERE operation_code = 'error'),
  0,
  'api.task_available_operations never exposes error operation to human UI'
);

-- 4-5: Multi-user nominate (2 potentialOwnerIds -> ready + 2 POTENTIAL_OWNER edges)
SELECT ok(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.task_execute_operation(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1'),
    'nominate',
    jsonb_build_object('potentialOwnerIds', jsonb_build_array(
      'bbbbbbbb-0000-4000-8000-000000000002',
      'bbbbbbbb-0000-4000-8000-000000000003'
    ))
  )) = 'ready',
  'multi-user nominate transitions created -> ready'
);

SELECT is(
  (SELECT count(*)::int FROM omc_core.relationships
   WHERE source_id = (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1')
     AND predicate_iri = 'https://lynmio.com/ontology/potentialOwner'),
  2,
  'multi-user nominate creates 2 POTENTIAL_OWNER edges'
);

-- 6: delegate preserves explicit pool & adds delegatee
SELECT set_config('jwt.claims.sub', 'ssot-art1', true);
SELECT ok(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.task_execute_operation(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1'),
    'claim',
    '{}'::jsonb
  )) = 'reserved',
  'artist 1 claims task from explicit pool'
);

SELECT is(
  (SELECT actual_owner_id FROM api.task_execute_operation(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1'),
    'delegate',
    jsonb_build_object('actualOwnerId', 'bbbbbbbb-0000-4000-8000-000000000004')
  )),
  'bbbbbbbb-0000-4000-8000-000000000004'::uuid,
  'delegate assigns task to artist 3'
);

-- Re-verify delegate added artist 3 to POTENTIAL_OWNER pool (after delegate above)
SELECT is(
  (SELECT count(*)::int FROM omc_core.relationships
   WHERE source_id = (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1')
     AND predicate_iri = 'https://lynmio.com/ontology/potentialOwner'
     AND target_id = 'bbbbbbbb-0000-4000-8000-000000000004'),
  1,
  'delegate adds delegatee to existing POTENTIAL_OWNER pool'
);

-- 7-8: forward removes ONLY caller (artist 3) POTENTIAL_OWNER edge, preserving artist 1 & artist 2
SELECT set_config('jwt.claims.sub', 'ssot-art3', true);
SELECT ok(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.task_execute_operation(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1'),
    'forward',
    jsonb_build_object('potentialOwnerIds', jsonb_build_array('bbbbbbbb-0000-4000-8000-000000000002'))
  )) = 'ready',
  'forward transitions reserved -> ready'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM omc_core.relationships
    WHERE source_id = (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1')
      AND predicate_iri = 'https://lynmio.com/ontology/potentialOwner'
      AND target_id = 'bbbbbbbb-0000-4000-8000-000000000004'
  )
  AND EXISTS (
    SELECT 1 FROM omc_core.relationships
    WHERE source_id = (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1')
      AND predicate_iri = 'https://lynmio.com/ontology/potentialOwner'
      AND target_id = 'bbbbbbbb-0000-4000-8000-000000000003'
  ),
  'forward removes only caller POTENTIAL_OWNER edge and preserves other pool members'
);

-- 9-10: suspend / resume cascades to PART_OF child & grandchild with real cascaded_subtask_count
SELECT set_config('jwt.claims.sub', 'ssot-dir', true);
SELECT ok(
  (SELECT id FROM api.create_task(
    p_code => 'TSK-SSOT-CH1',
    p_name => 'Child 1',
    p_priority => 2,
    p_parent_task_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1'),
    p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish'
  )) IS NOT NULL,
  'created child subtask'
);
SELECT ok(
  (SELECT id FROM api.create_task(
    p_code => 'TSK-SSOT-GC1',
    p_name => 'Grandchild 1',
    p_priority => 2,
    p_parent_task_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-CH1'),
    p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish'
  )) IS NOT NULL,
  'created grandchild subtask'
);

SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.task_suspend((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1'), NULL)),
  'suspended_ready',
  'suspend transitions root task to suspended_ready'
);

SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE code = 'TSK-SSOT-GC1'),
  'suspended_ready',
  'suspend cascades recursively to grandchild subtask'
);

SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.task_resume((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1'))),
  'ready',
  'resume transitions root task back to ready'
);

SELECT ok(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.v1_tasks WHERE code = 'TSK-SSOT-GC1') = 'ready'
  AND (SELECT (payload->>'cascaded_subtask_count')::int
       FROM omc_core.prov_activities
       WHERE entity_id = (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1')
         AND payload->>'operation' = 'resume'
       LIMIT 1) = 2,
  'resume cascades to grandchild and records real cascaded_subtask_count = 2'
);

-- 11-12: Review task operations & workflow_events_outbox emission
SELECT set_config('jwt.claims.sub', 'ssot-art1', true);
SELECT ok(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1'))) = 'in_progress',
  'artist 1 starts root task'
);

WITH rev AS (
  SELECT * FROM api.task_complete_and_request_review(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SSOT-1'),
    '{"ok":true}'::jsonb,
    'bbbbbbbb-0000-4000-8000-000000000003'::uuid,
    true
  )
)
SELECT ok(
  (SELECT count(*)::int FROM api.task_available_operations((SELECT id FROM rev))
   WHERE operation_code IN ('approve_review', 'reject_review')) = 0
  AND (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM rev) = 'reserved',
  'review task created reserved to artist 2'
);

-- Bind review task to dummy workflow instance and approve -> emits workflow_events_outbox
RESET ROLE;
INSERT INTO omc_core.workflow_definitions (id, key, name, bpmn_xml, version, status, created_by)
VALUES ('cccccccc-0000-4000-8000-000000000001', 'WF-SSOT-REV', 'SSOT Review WF', '<definitions/>', 1, 'published', 'ssot-dir');
INSERT INTO omc_core.workflow_instances (id, definition_id, status, state_json, started_by)
VALUES ('dddddddd-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'running', '{}'::jsonb, 'ssot-dir');
INSERT INTO omc_core.workflow_task_bindings (instance_id, spiff_task_id, bpmn_element_id, realm_task_id, binding_status)
VALUES (
  'dddddddd-0000-4000-8000-000000000001',
  'eeeeeeee-0000-4000-8000-000000000001',
  'User_Review',
  (SELECT id FROM omc_core.entities WHERE code LIKE 'TSK-SSOT-1-REV-%' LIMIT 1),
  'active'
);
SET LOCAL ROLE studio_admin;

SELECT set_config('jwt.claims.sub', 'ssot-art2', true);
SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.task_start((SELECT id FROM api.v1_tasks WHERE code LIKE 'TSK-SSOT-1-REV-%' LIMIT 1))),
  'in_progress',
  'artist 2 starts review task'
);

SELECT ok(
  (SELECT count(*)::int FROM api.task_available_operations((SELECT id FROM api.v1_tasks WHERE code LIKE 'TSK-SSOT-1-REV-%' LIMIT 1))
   WHERE operation_code = 'complete') = 0
  AND (SELECT count(*)::int FROM api.task_available_operations((SELECT id FROM api.v1_tasks WHERE code LIKE 'TSK-SSOT-1-REV-%' LIMIT 1))
       WHERE operation_code IN ('approve_review', 'reject_review')) = 2,
  'in_progress review task exposes approve_review/reject_review and never standard complete'
);

SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.task_execute_operation(
    (SELECT id FROM api.v1_tasks WHERE code LIKE 'TSK-SSOT-1-REV-%' LIMIT 1),
    'approve_review',
    '{"comment":"LGTM"}'::jsonb
  )),
  'completed',
  'approve_review completes review task'
);

RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM omc_core.workflow_events_outbox
   WHERE instance_id = 'dddddddd-0000-4000-8000-000000000001'
     AND event_type = 'human_task_completed'),
  1,
  'approve_review emits human_task_completed to workflow_events_outbox'
);
SET LOCAL ROLE studio_admin;

-- 13-14: ht_system_exit_task idempotency on terminal states & active exit
RESET ROLE;
SELECT ok(
  (SELECT omc_core.ht_system_exit_task(
    (SELECT id FROM omc_core.entities WHERE code = 'TSK-SSOT-1'),
    'exit',
    'should skip completed',
    NULL
  )) = false
  AND (SELECT replace(t.has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM omc_core.tasks t JOIN omc_core.entities e ON e.id = t.entity_id WHERE e.code = 'TSK-SSOT-1') = 'completed',
  'ht_system_exit_task returns false and preserves terminal completed state'
);

SET LOCAL ROLE studio_admin;
SELECT set_config('jwt.claims.sub', 'ssot-dir', true);
SELECT ok(
  (SELECT id FROM api.create_task('TSK-SSOT-SYS', 'System Exit Task', p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish')) IS NOT NULL,
  'created active task for system exit'
);

RESET ROLE;
SELECT is(
  (SELECT omc_core.ht_system_exit_task(
    (SELECT id FROM omc_core.entities WHERE code = 'TSK-SSOT-SYS'),
    'exit',
    'workflow aborted',
    NULL
  )),
  true,
  'ht_system_exit_task returns true for active task'
);

SELECT ok(
  (SELECT t.has_task_status FROM omc_core.tasks t JOIN omc_core.entities e ON e.id = t.entity_id WHERE e.code = 'TSK-SSOT-SYS') = 'https://lynmio.com/ontology/task_status_exited',
  'ht_system_exit_task exits active task and syncs has_task_status'
);

-- 15: Guard reset within same transaction after task_execute_operation
SET LOCAL ROLE studio_admin;
SELECT set_config('jwt.claims.sub', 'ssot-dir', true);
SELECT api.create_task(
  p_code => 'TSK-SSOT-GRD',
  p_name => 'Guard Reset Task',
  p_priority => 2,
  p_defer_until => now() + interval '1 day',
  p_is_skipable => true,
  p_has_task_type => 'https://lynmio.com/ontology/user_task',
  p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish'
);
SELECT api.task_execute_operation((SELECT id FROM omc_core.entities WHERE code = 'TSK-SSOT-GRD'), 'activate', '{}'::jsonb);

RESET ROLE;
SELECT throws_ok(
  $$UPDATE omc_core.tasks SET has_task_status = 'https://lynmio.com/ontology/task_status_completed' WHERE entity_id = (SELECT id FROM omc_core.entities WHERE code = 'TSK-SSOT-GRD')$$,
  '23514',
  NULL,
  'raw UPDATE after task_execute_operation in same transaction is still blocked with 23514'
);

-- 16-17: ready -> delegate -> reserved and in_progress -> forward -> ready
SET LOCAL ROLE studio_admin;
SELECT set_config('jwt.claims.sub', 'ssot-dir', true);
SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.task_execute_operation(
    (SELECT id FROM omc_core.entities WHERE code = 'TSK-SSOT-GRD'),
    'delegate',
    '{"actualOwnerId":"bbbbbbbb-0000-4000-8000-000000000002"}'::jsonb
  )),
  'reserved',
  'ready -> delegate -> reserved succeeds via task_execute_operation'
);

SELECT set_config('jwt.claims.sub', 'ssot-art1', true);
SELECT api.task_execute_operation((SELECT id FROM omc_core.entities WHERE code = 'TSK-SSOT-GRD'), 'start', '{}'::jsonb);
SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.task_execute_operation(
    (SELECT id FROM omc_core.entities WHERE code = 'TSK-SSOT-GRD'),
    'forward',
    '{"potentialOwnerIds":["bbbbbbbb-0000-4000-8000-000000000003"]}'::jsonb
  )),
  'ready',
  'in_progress -> forward -> ready succeeds via task_execute_operation'
);

-- 18: created -> skip -> obsolete cascades non-terminal subtask to obsolete
SELECT set_config('jwt.claims.sub', 'ssot-dir', true);
SELECT api.create_task(
  p_code => 'TSK-SSOT-SKP-P',
  p_name => 'Skip Parent Created',
  p_priority => 2,
  p_defer_until => now() + interval '1 day',
  p_is_skipable => true,
  p_has_task_type => 'https://lynmio.com/ontology/user_task',
  p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish'
);
SELECT api.create_task(
  p_code => 'TSK-SSOT-SKP-C',
  p_name => 'Skip Child Ready',
  p_priority => 2,
  p_parent_task_id => (SELECT id FROM omc_core.entities WHERE code = 'TSK-SSOT-SKP-P'),
  p_is_skipable => true,
  p_has_task_type => 'https://lynmio.com/ontology/user_task',
  p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish'
);

SELECT is(
  (SELECT replace(has_task_status, 'https://lynmio.com/ontology/task_status_', '') FROM api.task_execute_operation(
    (SELECT id FROM omc_core.entities WHERE code = 'TSK-SSOT-SKP-P'),
    'skip',
    '{"reason":"not needed"}'::jsonb
  )),
  'obsolete',
  'created -> skip -> obsolete transitions parent task to obsolete'
);

SELECT ok(
  (SELECT t.has_task_status FROM omc_core.tasks t JOIN omc_core.entities e ON e.id = t.entity_id WHERE e.code = 'TSK-SSOT-SKP-C') = 'https://lynmio.com/ontology/task_status_obsolete',
  'skip cascades non-terminal subtasks to obsolete with synced has_task_status'
);

SELECT * FROM finish();
ROLLBACK;
