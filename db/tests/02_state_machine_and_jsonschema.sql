BEGIN;
SELECT plan(23);

-- Create asset & task as studio_artist
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-sm', true);

SELECT lives_ok(
  $$SELECT api.create_asset('AST-SM1', 'SM Asset')$$,
  'artist creates asset'
);

SELECT lives_ok(
  $$SELECT api.create_task('TSK-SM1', 'SM Task', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set')$$,
  'artist creates task in ready'
);

-- 3: CreativeWork creation & JSON-LD validation
SELECT lives_ok(
  $$SELECT api.create_creative_work('CW-SM1', 'SM CreativeWork')$$,
  'artist creates creative_work'
);

-- 4: pg_jsonschema rejects invalid extra_properties via RPC
SELECT throws_ok(
  $$SELECT api.create_asset('AST-BADJSON', 'Bad JSON Asset', '', NULL, NULL, 'omc:Asset', '{"label": 123}'::jsonb)$$,
  '23514',
  NULL,
  'api.create_asset rejects extra_properties violating pg_jsonschema'
);

-- 5: pg_jsonschema check constraint rejects invalid extra_properties on direct table insert
RESET ROLE;
SELECT throws_ok(
  $$
    INSERT INTO omc_core.entities (id, entity_kind, code, name, extra_properties, created_by)
    VALUES ('22222222-2222-4222-8222-222222222201', 'asset', 'AST-TRIGBAD', 'Trig Bad', '{"label": 123}'::jsonb, 'realm');
  $$,
  '23514',
  NULL,
  'check constraint rejects extra_properties violating pg_jsonschema'
);

-- 11-14: create_task with p_parent_task_id creates PART_OF relationship and PROV-O activity, or throws P0002
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-sm', true);

SELECT lives_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-SUB1',
    p_name => 'Subtask 1',
    p_priority => 2,
    p_parent_task_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SM1'),
    p_has_task_functional_class => 'https://lynmio.com/ontology/create_set'
  )$$,
  'artist creates subtask with p_parent_task_id'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_relationships r
   JOIN api.v1_tasks child ON child.id = r.source_id
   JOIN api.v1_tasks parent ON parent.id = r.target_id
   WHERE child.code = 'TSK-SUB1'
     AND parent.code = 'TSK-SM1'
     AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'),
  1,
  'isAssetComponentOf relationship is created atomically for subtask'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_prov_activities pa
   JOIN api.v1_tasks child ON child.id = pa.entity_id
   WHERE child.code = 'TSK-SUB1'
     AND pa.activity_type = 'relationship_link'
     AND pa.payload->>'predicate_iri' = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'),
  1,
  'PROV-O relationship_link activity is recorded for subtask'
);

SELECT throws_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-BADPARENT',
    p_name => 'Bad Parent Subtask',
    p_priority => 2,
    p_parent_task_id => '99999999-9999-4999-8999-999999999999'::uuid,
    p_has_task_functional_class => 'https://lynmio.com/ontology/create_set'
  )$$,
  'P0002',
  NULL,
  'api.create_task throws P0002 when p_parent_task_id does not exist'
);

-- 15-18: api.move_task re-parents, updates sort_order, blocks cycles (22023), and blocks unauthorized artist (42501)
SELECT throws_ok(
  $$SELECT api.move_task(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SM1'),
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SUB1'),
    500
  )$$,
  '22023',
  NULL,
  'api.move_task rejects moving parent task under its descendant'
);

SELECT is(
  (SELECT (api.move_task(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SUB1'),
    NULL,
    250.5
  )).sort_order),
  250.5::double precision,
  'api.move_task promotes subtask to top-level and updates sort_order'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_relationships r
   JOIN api.v1_tasks child ON child.id = r.source_id
   WHERE child.code = 'TSK-SUB1' AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'),
  0,
  'api.move_task removes old isAssetComponentOf edge when p_new_parent_task_id is NULL'
);

SELECT set_config('jwt.claims.sub', 'artist-other', true);
SELECT throws_ok(
  $$SELECT api.move_task((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SM1'), NULL, 100)$$,
  '42501',
  NULL,
  'api.move_task rejects unauthorized artist'
);

-- 19-22: api.set_entity_archived toggles archived_at without altering status, and blocks unauthorized artist
SELECT throws_ok(
  $$SELECT api.set_entity_archived((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SM1'), true)$$,
  '42501',
  NULL,
  'api.set_entity_archived rejects unauthorized artist'
);

SELECT set_config('jwt.claims.sub', 'artist-sm', true);
SELECT is(
  (SELECT (api.set_entity_archived((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SM1'), true)).archived_at IS NOT NULL),
  true,
  'api.set_entity_archived sets archived_at for authorized owner'
);

SELECT is(
  (SELECT has_task_status FROM api.v1_tasks WHERE code = 'TSK-SM1'),
  'https://lynmio.com/ontology/task_status_ready',
  'api.set_entity_archived preserves workflow has_task_status'
);

SELECT is(
  (SELECT (api.set_entity_archived((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SM1'), false)).archived_at IS NULL),
  true,
  'api.set_entity_archived clears archived_at on unarchive'
);

-- 23-26: api.soft_delete_entity cascades PART_OF descendants, logs PROV-O soft_delete, and blocks unauthorized artist
SELECT lives_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-DEL-CHILD',
    p_name => 'Child To Cascade Delete',
    p_priority => 2,
    p_parent_task_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SM1'),
    p_has_task_functional_class => 'https://lynmio.com/ontology/create_set'
  )$$,
  'artist creates child task under TSK-SM1 for cascade delete test'
);

SELECT set_config('jwt.claims.sub', 'artist-other', true);
SELECT throws_ok(
  $$SELECT api.soft_delete_entity((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SM1'))$$,
  '42501',
  NULL,
  'api.soft_delete_entity rejects unauthorized artist'
);

SELECT set_config('jwt.claims.sub', 'artist-sm', true);
SELECT is(
  (SELECT api.soft_delete_entity((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SM1'))),
  true,
  'api.soft_delete_entity soft-deletes task and descendants for authorized owner'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_tasks WHERE code IN ('TSK-SM1', 'TSK-DEL-CHILD')),
  0,
  'api.soft_delete_entity hides both parent and cascaded child from api.v1_tasks'
);

-- 20-21: negative priority rejected by chk_tasks_priority_non_negative
SELECT throws_ok(
  $$SELECT api.create_task('TSK-SM-NEGPRIO', 'Negative Priority', -1)$$,
  '23514',
  NULL,
  'negative integer priority is rejected with 23514'
);

SELECT is(
  (SELECT (api.create_task('TSK-SM2', 'SM Task 2', 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, 'https://lynmio.com/ontology/abstract_task', NULL, 'https://lynmio.com/ontology/create_set')).priority),
  0,
  'WS-HumanTask integer priority 0 (highest) is persisted'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
