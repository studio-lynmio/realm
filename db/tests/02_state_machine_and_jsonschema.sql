BEGIN;
SELECT plan(29);

-- Create asset & task as studio_artist
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-sm', true);

SELECT lives_ok(
  $$SELECT api.create_asset('AST-SM1', 'SM Asset', 'character')$$,
  'artist creates asset in draft'
);

SELECT lives_ok(
  $$SELECT api.create_task('TSK-SM1', 'SM Task', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set')$$,
  'artist creates task in ready'
);

-- 3: Artist can move own asset draft -> in_progress -> in_review
SELECT is(
  (SELECT (api.transition_entity_status(
    (SELECT id FROM api.v1_assets WHERE code = 'AST-SM1'),
    'in_progress',
    'start modeling'
  )).status),
  'in_progress',
  'artist transitions own asset draft -> in_progress'
);

-- 4: Illegal transition draft/in_progress -> published is rejected
SELECT throws_ok(
  $$SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-SM1'), 'published', 'skip review')$$,
  '22023',
  NULL,
  'invalid asset transition in_progress -> published is rejected'
);

-- 5: Artist cannot approve asset (in_review -> approved requires director)
SELECT lives_ok(
  $$SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-SM1'), 'in_review', 'ready for review')$$,
  'artist submits own asset to in_review'
);

SELECT throws_ok(
  $$SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-SM1'), 'approved', 'self approve')$$,
  '42501',
  NULL,
  'artist cannot approve asset'
);

-- 7: Director can approve asset and PROV-O activity is recorded
RESET ROLE;
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-sm', true);

SELECT is(
  (SELECT (api.transition_entity_status(
    (SELECT id FROM api.v1_assets WHERE code = 'AST-SM1'),
    'approved',
    'looks good'
  )).status),
  'approved',
  'director transitions asset in_review -> approved'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_prov_activities
   WHERE entity_id = (SELECT id FROM api.v1_assets WHERE code = 'AST-SM1')
     AND activity_type = 'status_transition'
     AND payload->>'to_status' = 'approved'
     AND actor_sub = 'director-sm'),
  1,
  'PROV-O status_transition activity is recorded with actor_sub and payload'
);

-- 9: pg_jsonschema rejects invalid extra_properties via RPC
SELECT throws_ok(
  $$SELECT api.create_asset('AST-BADJSON', 'Bad JSON Asset', 'character', '', NULL, NULL, NULL, NULL, NULL, '{"label": 123}'::jsonb)$$,
  '23514',
  NULL,
  'api.create_asset rejects extra_properties violating pg_jsonschema'
);

-- 10: pg_jsonschema check constraint rejects invalid extra_properties on direct table insert
RESET ROLE;
SELECT throws_ok(
  $$
    INSERT INTO omc_core.entities (id, entity_kind, code, name, status, extra_properties, created_by)
    VALUES ('22222222-2222-4222-8222-222222222201', 'asset', 'AST-TRIGBAD', 'Trig Bad', 'draft', '{"label": 123}'::jsonb, 'realm');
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
    p_priority => 'medium',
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
     AND r.relationship_type = 'PART_OF'),
  1,
  'PART_OF relationship is created atomically for subtask'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_prov_activities pa
   JOIN api.v1_tasks child ON child.id = pa.entity_id
   WHERE child.code = 'TSK-SUB1'
     AND pa.activity_type = 'relationship_link'
     AND pa.payload->>'relationship_type' = 'PART_OF'),
  1,
  'PROV-O relationship_link activity is recorded for subtask'
);

SELECT throws_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-BADPARENT',
    p_name => 'Bad Parent Subtask',
    p_priority => 'medium',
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
   WHERE child.code = 'TSK-SUB1' AND r.relationship_type = 'PART_OF'),
  0,
  'api.move_task removes old PART_OF edge when p_new_parent_task_id is NULL'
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
  (SELECT status FROM api.v1_tasks WHERE code = 'TSK-SM1'),
  'ready',
  'api.set_entity_archived preserves workflow status'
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
    p_priority => 'medium',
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

-- 27-28: Task status is read-only via api.transition_entity_status (42501)
SELECT lives_ok(
  $$SELECT api.create_task('TSK-SM2', 'SM Task 2', p_has_task_functional_class => 'https://lynmio.com/ontology/create_set')$$,
  'artist creates task 2'
);

SELECT throws_ok(
  $$SELECT api.transition_entity_status((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SM2'), 'completed', 'finish task')$$,
  '42501',
  NULL,
  'api.transition_entity_status rejects task transition with 42501'
);

SELECT throws_ok(
  $$SELECT api.transition_entity_status((SELECT id FROM api.v1_tasks WHERE code = 'TSK-SM2'), 'inbox', 'legacy status')$$,
  '42501',
  NULL,
  'api.transition_entity_status rejects any task transition with 42501'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
