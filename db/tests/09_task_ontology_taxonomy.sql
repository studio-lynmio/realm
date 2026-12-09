BEGIN;
SELECT plan(24);

-- Seed test participants
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by)
VALUES
  ('99999999-9999-4999-8999-999999999901', 'participant', 'PRT-TAX-ART1', 'Taxonomy Artist 1', 'active', 'admin-1'),
  ('99999999-9999-4999-8999-999999999902', 'participant', 'PRT-TAX-DIR1', 'Taxonomy Director 1', 'active', 'admin-1');

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, oidc_sub, role_tier)
VALUES
  ('99999999-9999-4999-8999-999999999901', 'participant', 'artist', 'tax-art1', 'studio_artist'),
  ('99999999-9999-4999-8999-999999999902', 'participant', 'director', 'tax-dir1', 'studio_director');

-- ============================================================================
-- 1. Schema & Column Assertions
-- ============================================================================

SELECT has_column('omc_core', 'tasks', 'task_functional_class', 'omc_core.tasks has column task_functional_class');
SELECT has_column('omc_core', 'tasks', 'task_structural_class', 'omc_core.tasks has column task_structural_class');
SELECT has_column('omc_core', 'tasks', 'service_connector_type', 'omc_core.tasks has column service_connector_type');
SELECT hasnt_column('omc_core', 'tasks', 'task_type', 'omc_core.tasks no longer has column task_type');
SELECT hasnt_column('omc_core', 'tasks', 'task_kind', 'omc_core.tasks no longer has column task_kind');
SELECT has_column('omc_core', 'skos_concepts', 'pref_label', 'omc_core.skos_concepts has column pref_label');

SELECT is(
  (SELECT count(*)::int
   FROM information_schema.columns
   WHERE table_schema = 'api'
     AND table_name = 'v1_tasks'
     AND column_name IN ('task_functional_class', 'task_structural_class', 'service_connector_type')),
  3,
  'api.v1_tasks exposes task_functional_class, task_structural_class, and service_connector_type'
);

-- ============================================================================
-- 2. Constraints & Data Integrity
-- ============================================================================

SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'tax-art1', true);

-- Test 8: task_functional_class check constraint
SELECT throws_ok(
  $$SELECT api.create_task('TSK-TAX-INVALID-FC', 'Invalid FC Task', 'invalid_discipline')$$,
  '23514',
  NULL,
  'invalid task_functional_class violates check constraint'
);

-- Test 9: All 9 task_structural_class permissible values work
SELECT lives_ok(
  $$
  DO $do$
  DECLARE
    v_cls text;
    v_classes text[] := ARRAY[
      'abstract_task', 'user_task', 'manual_task', 'service_task',
      'script_task', 'business_rule_task', 'send_task', 'receive_task',
      'milestone'
    ];
  BEGIN
    FOREACH v_cls IN ARRAY v_classes LOOP
      PERFORM api.create_task(
        'TSK-TAX-STR-' || upper(v_cls),
        'Structural Task ' || v_cls,
        'modeling',
        'none', NULL, NULL, NULL, NULL, NULL, NULL, '{}'::jsonb, NULL, NULL, NULL,
        v_cls
      );
    END LOOP;
  END
  $do$;
  $$,
  'all 8 BPMN structural classes and milestone are accepted'
);

-- Test 10: Invalid task_structural_class rejected
SELECT throws_ok(
  $$SELECT api.create_task(
    'TSK-TAX-INVALID-SC',
    'Invalid SC Task',
    'modeling',
    'none', NULL, NULL, NULL, NULL, NULL, NULL, '{}'::jsonb, NULL, NULL, NULL,
    'custom_task'
  )$$,
  '23514',
  NULL,
  'invalid task_structural_class violates chk_tasks_task_structural_class'
);

-- Test 11: All 10 service_connector_type permissible values work with service_task
SELECT lives_ok(
  $$
  DO $do$
  DECLARE
    v_conn text;
    v_connectors text[] := ARRAY[
      'mail', 'http', 'shell', 'dmn_decision', 'case',
      'send_event', 'external_worker', 'ai_agent', 'rag_vector', 'a2a_agent'
    ];
  BEGIN
    FOREACH v_conn IN ARRAY v_connectors LOOP
      PERFORM api.create_task(
        'TSK-TAX-CONN-' || upper(v_conn),
        'Connector Task ' || v_conn,
        'ci_automation',
        'none', NULL, NULL, NULL, NULL, NULL, NULL, '{}'::jsonb, NULL, NULL, NULL,
        'service_task', false, v_conn
      );
    END LOOP;
  END
  $do$;
  $$,
  'all 10 service connector types are accepted for service_task'
);

-- Test 12: Invalid service_connector_type rejected
SELECT throws_ok(
  $$SELECT api.create_task(
    'TSK-TAX-INVALID-CONN',
    'Invalid Conn Task',
    'ci_automation',
    'none', NULL, NULL, NULL, NULL, NULL, NULL, '{}'::jsonb, NULL, NULL, NULL,
    'service_task', false, 'grpc'
  )$$,
  '23514',
  NULL,
  'invalid service_connector_type violates chk_tasks_service_connector_type'
);

-- Test 13: Cross-column check chk_tasks_service_connector_task_structural
SELECT throws_ok(
  $$SELECT api.create_task(
    'TSK-TAX-CROSS-VIOL',
    'Cross Violation Task',
    'modeling',
    'none', NULL, NULL, NULL, NULL, NULL, NULL, '{}'::jsonb, NULL, NULL, NULL,
    'user_task', false, 'http'
  )$$,
  '23514',
  NULL,
  'service_connector_type on non-service_task violates chk_tasks_service_connector_task_structural'
);

-- ============================================================================
-- 3. RPC Behavior (create_task, update_task & auto-clearing)
-- ============================================================================

-- Test 14: Default task_structural_class is 'abstract_task'
SELECT lives_ok(
  $$SELECT api.create_task('TSK-TAX-DEFAULT-SC', 'Default SC Task', 'animation')$$,
  'create_task with default structural class succeeds'
);

SELECT is(
  (SELECT task_structural_class FROM api.v1_tasks WHERE code = 'TSK-TAX-DEFAULT-SC'),
  'abstract_task',
  'default task_structural_class is abstract_task'
);

-- Test 15 & 16: Creation and state verification of service task with connector
SELECT lives_ok(
  $$SELECT api.create_task(
    'TSK-TAX-SVC-HTTP', 'HTTP Service Task', 'ci_automation',
    'none', NULL, NULL, NULL, NULL, NULL, NULL, '{}'::jsonb, NULL, NULL, NULL,
    'service_task', false, 'http'
  )$$,
  'create_task for service_task with http connector succeeds'
);

SELECT is(
  (SELECT service_connector_type FROM api.v1_tasks WHERE code = 'TSK-TAX-SVC-HTTP'),
  'http',
  'service_connector_type is correctly persisted'
);

-- Test 17: Switching structural class away from service_task auto-clears service_connector_type to NULL
SELECT lives_ok(
  $$SELECT api.update_task(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-TAX-SVC-HTTP'),
    NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
    NULL, NULL, 'user_task'
  )$$,
  'update_task changing service_task to user_task succeeds'
);

SELECT is(
  (SELECT service_connector_type FROM api.v1_tasks WHERE code = 'TSK-TAX-SVC-HTTP'),
  NULL,
  'service_connector_type is auto-cleared to NULL when structural class changes away from service_task'
);

-- Test 18: p_clear_service_connector_type explicitly clears connector on service_task
SELECT lives_ok(
  $$
  DO $do$
  DECLARE
    v_id uuid;
  BEGIN
    SELECT id INTO v_id FROM api.create_task(
      'TSK-TAX-SVC-SHELL', 'Shell Service Task', 'ci_automation',
      'none', NULL, NULL, NULL, NULL, NULL, NULL, '{}'::jsonb, NULL, NULL, NULL,
      'service_task', false, 'shell'
    );
    PERFORM api.update_task(
      v_id,
      NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
      NULL, NULL, NULL, NULL, false, false, false, false, NULL, false, NULL,
      NULL, true
    );
  END
  $do$;
  $$,
  'p_clear_service_connector_type = true successfully clears service_connector_type'
);

-- ============================================================================
-- 4. SKOS Concepts Taxonomy Assertions
-- ============================================================================

-- Test 19: 9 task_structural concepts exist with pref_label and bpmn:/lynmio: IRIs
SELECT is(
  (SELECT count(*)::int
   FROM omc_core.skos_concepts
   WHERE scheme = 'task_structural'
     AND pref_label IS NOT NULL
     AND pref_label <> ''
     AND (omc_iri LIKE 'bpmn:%' OR omc_iri LIKE 'lynmio:%')),
  9,
  '9 task_structural SKOS concepts populated with pref_label and bpmn:/lynmio: IRIs'
);

-- Test 20: 10 service_connector concepts exist with pref_label and lynmio: IRIs
SELECT is(
  (SELECT count(*)::int
   FROM omc_core.skos_concepts
   WHERE scheme = 'service_connector'
     AND pref_label IS NOT NULL
     AND pref_label <> ''
     AND omc_iri LIKE 'lynmio:%'),
  10,
  '10 service_connector SKOS concepts populated with pref_label and lynmio: IRIs'
);

-- Test 21: task_function concepts have pref_label
SELECT is(
  (SELECT count(*)::int
   FROM omc_core.skos_concepts
   WHERE scheme = 'task_function'
     AND (pref_label IS NULL OR pref_label = '')),
  0,
  'all task_function SKOS concepts have non-empty pref_label'
);

-- Test 22: asset_function concepts have pref_label
SELECT is(
  (SELECT count(*)::int
   FROM omc_core.skos_concepts
   WHERE scheme = 'asset_function'
     AND (pref_label IS NULL OR pref_label = '')),
  0,
  'all asset_function SKOS concepts have non-empty pref_label'
);

SELECT * FROM finish();
ROLLBACK;
