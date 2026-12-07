BEGIN;
SELECT plan(10);

-- Create asset & task as studio_artist
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-sm', true);

SELECT lives_ok(
  $$SELECT api.create_asset('AST-SM1', 'SM Asset', 'character')$$,
  'artist creates asset in draft'
);

SELECT lives_ok(
  $$SELECT api.create_task('TSK-SM1', 'SM Task', 'modeling')$$,
  'artist creates task in todo'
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

-- 9: pg_jsonschema rejects invalid custom_attrs via RPC
SELECT throws_ok(
  $$SELECT api.create_asset('AST-BADJSON', 'Bad JSON Asset', 'character', '', NULL, NULL, NULL, '{"poly_budget": -10}'::jsonb)$$,
  '23514',
  NULL,
  'api.create_asset rejects custom_attrs violating pg_jsonschema'
);

-- 10: pg_jsonschema constraint trigger rejects invalid custom_attrs on direct table insert
RESET ROLE;
SELECT throws_ok(
  $$
    INSERT INTO omc_core.entities (id, entity_kind, code, name, status, custom_attrs, created_by)
    VALUES ('22222222-2222-4222-8222-222222222201', 'asset', 'AST-TRIGBAD', 'Trig Bad', 'draft', '{"unknown_prop": true}'::jsonb, 'realm');
    INSERT INTO omc_core.assets (entity_id, entity_kind, asset_type)
    VALUES ('22222222-2222-4222-8222-222222222201', 'asset', 'character');
    SET CONSTRAINTS ALL IMMEDIATE;
  $$,
  '23514',
  NULL,
  'constraint trigger rejects custom_attrs violating pg_jsonschema'
);

SELECT * FROM finish();
ROLLBACK;
