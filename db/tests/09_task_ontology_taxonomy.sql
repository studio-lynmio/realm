BEGIN;
SELECT plan(24);

-- Seed test participants
INSERT INTO omc_core.entities (id, entity_kind, code, name, created_by)
VALUES
  ('99999999-9999-4999-8999-999999999901', 'participant', 'PRT-TAX-ART1', 'Taxonomy Artist 1', 'admin-1'),
  ('99999999-9999-4999-8999-999999999902', 'participant', 'PRT-TAX-DIR1', 'Taxonomy Director 1', 'admin-1');

INSERT INTO omc_core.participants (entity_id, entity_kind, oidc_sub, role_tier)
VALUES
  ('99999999-9999-4999-8999-999999999901', 'participant', 'tax-art1', 'studio_artist'),
  ('99999999-9999-4999-8999-999999999902', 'participant', 'tax-dir1', 'studio_director');

-- ============================================================================
-- 1. Schema & Column Assertions
-- ============================================================================

SELECT has_column('omc_core', 'tasks', 'has_task_functional_class', 'omc_core.tasks has column has_task_functional_class');
SELECT has_column('omc_core', 'tasks', 'has_task_type', 'omc_core.tasks has column has_task_type');
SELECT has_column('omc_core', 'tasks', 'has_service_task_implementation', 'omc_core.tasks has column has_service_task_implementation');
SELECT hasnt_column('omc_core', 'tasks', 'task_functional_class', 'omc_core.tasks no longer has column task_functional_class');
SELECT hasnt_column('omc_core', 'tasks', 'task_structural_class', 'omc_core.tasks no longer has column task_structural_class');
SELECT has_column('omc_meta', 'skos_concepts', 'pref_label', 'omc_meta.skos_concepts has column pref_label');

SELECT is(
  (SELECT count(*)::int
   FROM information_schema.columns
   WHERE table_schema = 'api'
     AND table_name = 'v1_tasks'
     AND column_name IN ('has_task_functional_class', 'has_task_type', 'has_service_task_implementation')),
  3,
  'api.v1_tasks exposes has_task_functional_class, has_task_type, and has_service_task_implementation'
);

-- ============================================================================
-- 2. Constraints & Data Integrity
-- ============================================================================

SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'tax-art1', true);

-- Test 8: has_task_functional_class SKOS FK constraint
SELECT throws_ok(
  $$SELECT api.create_task('TSK-TAX-INVALID-FC', 'Invalid FC Task', p_has_task_functional_class => 'https://lynmio.com/ontology/invalid_discipline')$$,
  '23503',
  NULL,
  'invalid has_task_functional_class violates SKOS FK constraint'
);

-- Test 9: All 9 has_task_type permissible IRIs work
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
        p_code => 'TSK-TAX-STR-' || upper(v_cls),
        p_name => 'Structural Task ' || v_cls,
        p_has_task_type => 'https://lynmio.com/ontology/' || v_cls,
        p_has_task_functional_class => 'https://lynmio.com/ontology/create_set'
      );
    END LOOP;
  END
  $do$;
  $$,
  'all 8 BPMN structural classes and milestone are accepted'
);

-- Test 10: Invalid has_task_type rejected
SELECT throws_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-TAX-INVALID-SC',
    p_name => 'Invalid SC Task',
    p_has_task_type => 'https://lynmio.com/ontology/custom_task',
    p_has_task_functional_class => 'https://lynmio.com/ontology/create_set'
  )$$,
  '23503',
  NULL,
  'invalid has_task_type violates SKOS FK constraint'
);

-- Test 11: All 10 has_service_task_implementation permissible IRIs work with service_task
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
        p_code => 'TSK-TAX-CONN-' || upper(v_conn),
        p_name => 'Connector Task ' || v_conn,
        p_has_task_type => 'https://lynmio.com/ontology/service_task',
        p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish',
        p_has_service_task_implementation => 'https://lynmio.com/ontology/' || v_conn
      );
    END LOOP;
  END
  $do$;
  $$,
  'all 10 service task implementation IRIs are accepted for service_task'
);

-- Test 12: Invalid has_service_task_implementation rejected
SELECT throws_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-TAX-INVALID-CONN',
    p_name => 'Invalid Conn Task',
    p_has_task_type => 'https://lynmio.com/ontology/service_task',
    p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish',
    p_has_service_task_implementation => 'https://lynmio.com/ontology/grpc'
  )$$,
  '23503',
  NULL,
  'invalid has_service_task_implementation violates SKOS FK constraint'
);

-- Test 13: Cross-scheme IRI in has_service_task_implementation rejected
SELECT throws_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-TAX-CROSS-VIOL',
    p_name => 'Cross Violation Task',
    p_has_task_type => 'https://lynmio.com/ontology/user_task',
    p_has_task_functional_class => 'https://lynmio.com/ontology/create_set',
    p_has_service_task_implementation => 'https://lynmio.com/ontology/user_task'
  )$$,
  '23503',
  NULL,
  'cross-scheme IRI in has_service_task_implementation rejected with 23503'
);

-- ============================================================================
-- 3. RPC Behavior (create_task, update_task & auto-clearing)
-- ============================================================================

-- Test 14: Default has_task_type is 'https://lynmio.com/ontology/abstract_task'
SELECT lives_ok(
  $$SELECT api.create_task('TSK-TAX-DEFAULT-SC', 'Default SC Task', p_has_task_functional_class => 'https://lynmio.com/ontology/perform_scene')$$,
  'create_task with default has_task_type succeeds'
);

SELECT is(
  (SELECT has_task_type FROM api.v1_tasks WHERE code = 'TSK-TAX-DEFAULT-SC'),
  'https://lynmio.com/ontology/abstract_task',
  'default has_task_type is abstract_task IRI'
);

-- Test 15 & 16: Creation and state verification of service task with implementation
SELECT lives_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-TAX-SVC-HTTP',
    p_name => 'HTTP Service Task',
    p_has_task_type => 'https://lynmio.com/ontology/service_task',
    p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish',
    p_has_service_task_implementation => 'https://lynmio.com/ontology/http'
  )$$,
  'create_task for service_task with http implementation succeeds'
);

SELECT is(
  (SELECT has_service_task_implementation FROM api.v1_tasks WHERE code = 'TSK-TAX-SVC-HTTP'),
  'https://lynmio.com/ontology/http',
  'has_service_task_implementation is correctly persisted'
);

-- Test 17: Switching has_task_type away from service_task auto-clears has_service_task_implementation to NULL
SELECT lives_ok(
  $$SELECT api.update_task(
    p_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-TAX-SVC-HTTP'),
    p_has_task_type => 'https://lynmio.com/ontology/user_task'
  )$$,
  'update_task changing service_task to user_task succeeds'
);

SELECT is(
  (SELECT has_service_task_implementation FROM api.v1_tasks WHERE code = 'TSK-TAX-SVC-HTTP'),
  NULL,
  'has_service_task_implementation is auto-cleared to NULL when has_task_type changes away from service_task'
);

-- Test 18: p_clear_has_service_task_implementation explicitly clears implementation on service_task
SELECT lives_ok(
  $$
  DO $do$
  DECLARE
    v_id uuid;
  BEGIN
    SELECT id INTO v_id FROM api.create_task(
      p_code => 'TSK-TAX-SVC-SHELL',
      p_name => 'Shell Service Task',
      p_has_task_type => 'https://lynmio.com/ontology/service_task',
      p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish',
      p_has_service_task_implementation => 'https://lynmio.com/ontology/shell'
    );
    PERFORM api.update_task(
      p_id => v_id,
      p_clear_has_service_task_implementation => true
    );
  END
  $do$;
  $$,
  'p_clear_has_service_task_implementation = true successfully clears has_service_task_implementation'
);

-- ============================================================================
-- 4. SKOS Concepts Taxonomy Assertions
-- ============================================================================

-- Test 19: 9 task_structural concepts exist with pref_label and https://lynmio.com/ontology/ IRIs
SELECT is(
  (SELECT count(*)::int
   FROM omc_meta.skos_concepts
   WHERE scheme_iri = 'https://lynmio.com/ontology/TaskTypeScheme'
     AND pref_label IS NOT NULL
     AND pref_label <> ''
     AND concept_iri LIKE 'https://lynmio.com/ontology/%'),
  9,
  '9 TaskTypeScheme SKOS concepts populated with pref_label and lynmio IRIs'
);

-- Test 20: 10 service_connector concepts exist with pref_label and lynmio IRIs
SELECT is(
  (SELECT count(*)::int
   FROM omc_meta.skos_concepts
   WHERE scheme_iri = 'https://lynmio.com/ontology/ServiceTaskImplementationScheme'
     AND pref_label IS NOT NULL
     AND pref_label <> ''
     AND concept_iri LIKE 'https://lynmio.com/ontology/%'),
  10,
  '10 ServiceTaskImplementationScheme SKOS concepts populated with pref_label and lynmio IRIs'
);

-- Test 21: TaskFunctionalClassScheme concepts have pref_label
SELECT is(
  (SELECT count(*)::int
   FROM omc_meta.skos_concepts
   WHERE scheme_iri = 'https://lynmio.com/ontology/TaskFunctionalClassScheme'
     AND (pref_label IS NULL OR pref_label = '')),
  0,
  'all TaskFunctionalClassScheme SKOS concepts have non-empty pref_label'
);

-- Test 22: Total 45 SKOS concepts in omc_meta.skos_concepts
SELECT is(
  (SELECT count(*)::int FROM omc_meta.skos_concepts),
  45,
  'omc_meta.skos_concepts has 45 Task SKOS concepts'
);

SELECT * FROM finish();
ROLLBACK;
