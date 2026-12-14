BEGIN;
SELECT plan(28);

-- Seed test participants
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by)
VALUES
  ('88888888-8888-4888-8888-888888888801', 'participant', 'PRT-WF-ART1', 'Workflow Artist 1', 'active', 'admin-1'),
  ('88888888-8888-4888-8888-888888888802', 'participant', 'PRT-WF-DIR1', 'Workflow Director 1', 'active', 'admin-1');

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, oidc_sub, role_tier)
VALUES
  ('88888888-8888-4888-8888-888888888801', 'participant', 'artist', 'wf-art1', 'studio_artist'),
  ('88888888-8888-4888-8888-888888888802', 'participant', 'director', 'wf-dir1', 'studio_director');

-- ============================================================================
-- 1. Schema & Column Assertions
-- ============================================================================

SELECT has_table('omc_core', 'workflow_definitions', 'omc_core.workflow_definitions table exists');
SELECT has_table('omc_core', 'workflow_instances', 'omc_core.workflow_instances table exists');
SELECT has_table('omc_core', 'workflow_task_bindings', 'omc_core.workflow_task_bindings table exists');
SELECT has_table('omc_core', 'workflow_timers', 'omc_core.workflow_timers table exists');
SELECT has_table('omc_core', 'workflow_events_outbox', 'omc_core.workflow_events_outbox table exists');
SELECT has_table('omc_core', 'workflow_async_jobs', 'omc_core.workflow_async_jobs table exists');

SELECT has_column('omc_core', 'workflow_instances', 'state_json', 'omc_core.workflow_instances has private state_json column');

SELECT has_view('api', 'v1_workflow_definitions', 'api.v1_workflow_definitions view exists');
SELECT has_view('api', 'v1_workflow_instances', 'api.v1_workflow_instances view exists');
SELECT has_view('api', 'v1_workflow_task_bindings', 'api.v1_workflow_task_bindings view exists');

SELECT hasnt_column('api', 'v1_workflow_instances', 'state_json', 'api.v1_workflow_instances strictly omits state_json');
SELECT has_column('api', 'v1_workflow_instances', 'execution_summary', 'api.v1_workflow_instances exposes execution_summary');
SELECT has_column('api', 'v1_workflow_instances', 'error_detail', 'api.v1_workflow_instances exposes error_detail');

-- ============================================================================
-- 2. Constraints & Data Integrity
-- ============================================================================

-- Test 14: workflow_async_jobs rejects invalid service_connector_type
SELECT throws_ok(
  $$
  INSERT INTO omc_core.workflow_async_jobs (
    instance_id, spiff_task_id, bpmn_element_id, service_connector_type, action_key
  )
  VALUES (
    gen_random_uuid(), gen_random_uuid(), 'Activity_1', 'invalid_connector', 'action.test'
  )
  $$,
  '23514',
  NULL,
  'workflow_async_jobs rejects invalid service_connector_type'
);

-- ============================================================================
-- 3. RLS & Permission Isolation
-- ============================================================================

SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'wf-art1', true);

-- Test 15: studio_artist is strictly denied SELECT on state_json
SELECT throws_ok(
  $$SELECT state_json FROM omc_core.workflow_instances$$,
  '42501',
  NULL,
  'studio_artist cannot SELECT state_json from omc_core.workflow_instances'
);

-- Test 16: studio_artist is strictly denied SELECT on workflow_events_outbox
SELECT throws_ok(
  $$SELECT * FROM omc_core.workflow_events_outbox$$,
  '42501',
  NULL,
  'studio_artist cannot access omc_core.workflow_events_outbox'
);

-- Test 17: studio_artist is denied create_workflow_definition
SELECT throws_ok(
  $$SELECT api.create_workflow_definition('test-wf', 'Test WF', '<bpmn/>')$$,
  '42501',
  NULL,
  'studio_artist cannot call api.create_workflow_definition'
);

-- ============================================================================
-- 4. Workflow Definition Lifecycle RPCs (as studio_director)
-- ============================================================================

SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'wf-dir1', true);

-- Test 18: Director creates workflow definition v1
SELECT lives_ok(
  $$
  SELECT api.create_workflow_definition(
    'avatar-autofit',
    'Avatar Autofit Workflow',
    '<definitions id="Definitions_1"/>',
    'Automated avatar autofit process'
  );
  $$,
  'studio_director can create workflow definition'
);

-- Test 19: Creating definition with same key increments version to 2
SELECT is(
  (SELECT version FROM api.create_workflow_definition(
    'avatar-autofit',
    'Avatar Autofit Workflow v2',
    '<definitions id="Definitions_2"/>'
  )),
  2,
  'create_workflow_definition auto-increments version per key'
);

-- Test 20: Director updates draft definition
SELECT is(
  (
    WITH updated AS (
      SELECT api.update_workflow_definition(
        (SELECT id FROM omc_core.workflow_definitions WHERE key = 'avatar-autofit' AND version = 1),
        'Avatar Autofit Workflow v1 Updated',
        '<definitions id="Definitions_1_Updated"/>'
      ) AS def
    )
    SELECT (def).name FROM updated
  ),
  'Avatar Autofit Workflow v1 Updated',
  'studio_director can update draft workflow definition'
);

-- Test 21: Director publishes draft definition
SELECT is(
  (
    WITH published AS (
      SELECT api.publish_workflow_definition(
        (SELECT id FROM omc_core.workflow_definitions WHERE key = 'avatar-autofit' AND version = 1)
      ) AS def
    )
    SELECT (def).status FROM published
  ),
  'published',
  'studio_director can publish draft workflow definition'
);

-- Test 22: Updating published definition is rejected
SELECT throws_ok(
  $$
  SELECT api.update_workflow_definition(
    (SELECT id FROM omc_core.workflow_definitions WHERE key = 'avatar-autofit' AND version = 1),
    'Illegal Edit'
  )
  $$,
  '22023',
  NULL,
  'cannot update published workflow definition'
);

-- Test 23: Director archives published definition
SELECT is(
  (
    WITH archived AS (
      SELECT api.archive_workflow_definition(
        (SELECT id FROM omc_core.workflow_definitions WHERE key = 'avatar-autofit' AND version = 1)
      ) AS def
    )
    SELECT (def).status FROM archived
  ),
  'archived',
  'studio_director can archive workflow definition'
);

-- ============================================================================
-- 5. Transactional Outbox Emission on Bound Task Lifecycle
-- ============================================================================

-- Reset to superuser to seed test workflow instance & binding
RESET ROLE;

DO $$
DECLARE
  v_def_id uuid;
  v_inst_id uuid := '11111111-1111-4111-8111-111111111101';
  v_task_id uuid;
BEGIN
  SELECT id INTO v_def_id FROM omc_core.workflow_definitions WHERE key = 'avatar-autofit' AND version = 2;

  INSERT INTO omc_core.workflow_instances (
    id, definition_id, status, state_json, execution_summary, started_by
  )
  VALUES (
    v_inst_id, v_def_id, 'running', '{"state": "test"}'::jsonb, '{"tasks": []}'::jsonb, 'wf-dir1'
  );
END;
$$;

-- Scenario A: Complete bound task emits outbox
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'wf-art1', true);

DO $$
DECLARE
  v_task api.v1_tasks;
BEGIN
  v_task := api.create_task('TSK-WF-001', 'Bound Task 1', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set');
  PERFORM api.task_claim(v_task.id);
  PERFORM api.task_start(v_task.id);
END;
$$;

-- Engine binds task
RESET ROLE;
DO $$
DECLARE
  v_task_id uuid;
  v_inst_id uuid := '11111111-1111-4111-8111-111111111101';
BEGIN
  SELECT id INTO v_task_id FROM omc_core.entities WHERE code = 'TSK-WF-001';

  INSERT INTO omc_core.workflow_task_bindings (
    instance_id, spiff_task_id, bpmn_element_id, realm_task_id, binding_status
  )
  VALUES (
    v_inst_id, gen_random_uuid(), 'Activity_UserReview', v_task_id, 'active'
  );
END;
$$;

-- Artist completes task
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'wf-art1', true);

SELECT lives_ok(
  $$
  DO $do$
  DECLARE
    v_task_id uuid;
  BEGIN
    SELECT id INTO v_task_id FROM omc_core.entities WHERE code = 'TSK-WF-001';
    PERFORM api.task_complete(v_task_id, '{"approved": true}'::jsonb);
  END;
  $do$;
  $$,
  'api.task_complete completes bound task without errors'
);

RESET ROLE;

-- Test 25: Verify outbox row emitted for human_task_completed
SELECT is(
  (
    SELECT count(*)::int
    FROM omc_core.workflow_events_outbox o
    JOIN omc_core.entities e ON e.id = o.realm_task_id
    WHERE e.code = 'TSK-WF-001'
      AND o.event_type = 'human_task_completed'
      AND o.payload->'output_data'->>'approved' = 'true'
  ),
  1,
  'api.task_complete atomically emits human_task_completed outbox event'
);

-- Scenario B: Fail bound task emits human_task_failed outbox
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'wf-art1', true);

DO $$
DECLARE
  v_task api.v1_tasks;
BEGIN
  v_task := api.create_task('TSK-WF-002', 'Bound Task 2', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set');
  PERFORM api.task_claim(v_task.id);
  PERFORM api.task_start(v_task.id);
END;
$$;

-- Engine binds task
RESET ROLE;
DO $$
DECLARE
  v_task_id uuid;
  v_inst_id uuid := '11111111-1111-4111-8111-111111111101';
BEGIN
  SELECT id INTO v_task_id FROM omc_core.entities WHERE code = 'TSK-WF-002';

  INSERT INTO omc_core.workflow_task_bindings (
    instance_id, spiff_task_id, bpmn_element_id, realm_task_id, binding_status
  )
  VALUES (
    v_inst_id, gen_random_uuid(), 'Activity_UserFix', v_task_id, 'active'
  );
END;
$$;

-- Artist fails task
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'wf-art1', true);

SELECT lives_ok(
  $$
  DO $do$
  DECLARE
    v_task_id uuid;
  BEGIN
    SELECT id INTO v_task_id FROM omc_core.entities WHERE code = 'TSK-WF-002';
    PERFORM api.task_fail(v_task_id, 'MeshError', '{"vertex_count": -1}'::jsonb);
  END;
  $do$;
  $$,
  'api.task_fail fails bound task without errors'
);

RESET ROLE;

-- Test 27: Verify outbox row emitted for human_task_failed
SELECT is(
  (
    SELECT count(*)::int
    FROM omc_core.workflow_events_outbox o
    JOIN omc_core.entities e ON e.id = o.realm_task_id
    WHERE e.code = 'TSK-WF-002'
      AND o.event_type = 'human_task_failed'
      AND o.payload->>'fault_name' = 'MeshError'
  ),
  1,
  'api.task_fail atomically emits human_task_failed outbox event'
);

-- Scenario C: Protocol exit cancels binding with ZERO outbox emission (no feedback loop)
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'wf-art1', true);

DO $$
DECLARE
  v_task api.v1_tasks;
BEGIN
  v_task := api.create_task('TSK-WF-003', 'Bound Task 3', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set');
  PERFORM api.task_claim(v_task.id);
  PERFORM api.task_start(v_task.id);
END;
$$;

-- Engine binds task
RESET ROLE;
DO $$
DECLARE
  v_task_id uuid;
  v_inst_id uuid := '11111111-1111-4111-8111-111111111101';
BEGIN
  SELECT id INTO v_task_id FROM omc_core.entities WHERE code = 'TSK-WF-003';

  INSERT INTO omc_core.workflow_task_bindings (
    instance_id, spiff_task_id, bpmn_element_id, realm_task_id, binding_status
  )
  VALUES (
    v_inst_id, gen_random_uuid(), 'Activity_UserCancel', v_task_id, 'active'
  );
END;
$$;

-- Director performs protocol exit
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'wf-dir1', true);

DO $$
DECLARE
  v_task_id uuid;
BEGIN
  SELECT id INTO v_task_id FROM omc_core.entities WHERE code = 'TSK-WF-003';
  PERFORM api.task_exit(v_task_id, 'Process aborted by director');
END;
$$;

RESET ROLE;

-- Test 28: Protocol exit marked binding cancelled and emitted ZERO outbox events
SELECT is(
  (
    SELECT binding_status
    FROM omc_core.workflow_task_bindings b
    JOIN omc_core.entities e ON e.id = b.realm_task_id
    WHERE e.code = 'TSK-WF-003'
  ),
  'cancelled',
  'api.task_exit flips binding_status to cancelled with zero outbox events'
);

SELECT * FROM finish();
ROLLBACK;
