BEGIN;
SELECT plan(34);

-- Seed test entities as superuser (realm)
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'asset', 'AST-OWNED', 'Owned Asset', 'draft', 'artist-1'),
  ('11111111-1111-4111-8111-111111111102', 'asset', 'AST-OTHER', 'Other Asset', 'draft', 'artist-2'),
  ('11111111-1111-4111-8111-111111111103', 'asset', 'AST-DELETED', 'Deleted Asset', 'archived', 'admin-1'),
  ('11111111-1111-4111-8111-111111111104', 'participant', 'PRT-ART1', 'Artist 1', 'active', 'admin-1'),
  ('11111111-1111-4111-8111-111111111105', 'participant', 'PRT-DIR1', 'Director 1', 'active', 'admin-1');

UPDATE omc_core.entities
SET deleted_at = now()
WHERE id = '11111111-1111-4111-8111-111111111103';

INSERT INTO omc_core.assets (entity_id, entity_kind, asset_type)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'asset', 'character'),
  ('11111111-1111-4111-8111-111111111102', 'asset', 'prop'),
  ('11111111-1111-4111-8111-111111111103', 'asset', 'prop');

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, oidc_sub, role_tier)
VALUES
  ('11111111-1111-4111-8111-111111111104', 'participant', 'artist', 'artist-1', 'studio_artist'),
  ('11111111-1111-4111-8111-111111111105', 'participant', 'director', 'director-1', 'studio_director');

-- 1-3: studio_anon cannot write or read private participant columns
SET LOCAL ROLE studio_anon;
SELECT set_config('jwt.claims.sub', '', true);

SELECT throws_ok(
  $$SELECT api.create_asset('AST-ANON', 'Anon Asset', 'character')$$,
  '42501',
  NULL,
  'studio_anon cannot execute api.create_asset'
);

SELECT throws_ok(
  $$SELECT email FROM omc_core.participants LIMIT 1$$,
  '42501',
  NULL,
  'studio_anon cannot select participants.email'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_assets WHERE code = 'AST-DELETED'),
  0,
  'studio_anon cannot see soft-deleted assets'
);

-- 4-8: studio_artist can create asset, update own asset, but not other asset or context
RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-1', true);

SELECT lives_ok(
  $$SELECT api.create_asset('AST-ART1', 'Artist 1 Asset', 'character', 'desc', 'blender', NULL, NULL, NULL, NULL, '{}'::jsonb, '{"poly_budget": 1000}'::jsonb)$$,
  'studio_artist can create asset'
);

SELECT lives_ok(
  $$SELECT api.update_asset('11111111-1111-4111-8111-111111111101', 'Owned Asset Renamed')$$,
  'studio_artist can update own asset'
);

SELECT throws_ok(
  $$SELECT api.update_asset('11111111-1111-4111-8111-111111111102', 'Hijack Other Asset')$$,
  '42501',
  NULL,
  'studio_artist cannot update another artist asset'
);

SELECT throws_ok(
  $$SELECT api.create_context('CTX-ART', 'Artist Context', 'project')$$,
  '42501',
  NULL,
  'studio_artist cannot create context'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_assets WHERE code = 'AST-DELETED'),
  0,
  'studio_artist cannot see soft-deleted assets'
);

-- 9-10: studio_director can create context and update any asset
RESET ROLE;
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);

SELECT lives_ok(
  $$SELECT api.create_context('CTX-DIR1', 'Director Project', 'project')$$,
  'studio_director can create context'
);

SELECT lives_ok(
  $$SELECT api.update_asset('11111111-1111-4111-8111-111111111102', 'Director Updated Asset')$$,
  'studio_director can update any asset'
);

-- 11-12: studio_admin can see soft-deleted assets and update contexts
RESET ROLE;
SET LOCAL ROLE studio_admin;
SELECT set_config('jwt.claims.sub', 'admin-1', true);

SELECT is(
  (SELECT count(*)::int FROM api.v1_assets WHERE code = 'AST-DELETED'),
  1,
  'studio_admin can see soft-deleted assets'
);

SELECT throws_ok(
  $$INSERT INTO omc_core.entities (entity_kind, code, name, status, created_by) VALUES ('asset', 'AST-RAW', 'Raw', 'draft', 'admin-1')$$,
  '42501',
  NULL,
  'direct table INSERT on omc_core.entities is blocked even for studio_admin'
);

-- 13-15: ASSIGNED_TO relationship privilege escalation regression
RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-1', true);

SELECT throws_ok(
  $$SELECT api.link_entities('11111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111104', 'ASSIGNED_TO')$$,
  '42501',
  NULL,
  'studio_artist cannot create ASSIGNED_TO relationship to escalate privileges'
);

RESET ROLE;
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);

SELECT lives_ok(
  $$SELECT api.link_entities('11111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111104', 'ASSIGNED_TO')$$,
  'studio_director can assign asset to artist via ASSIGNED_TO'
);

RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-1', true);

SELECT lives_ok(
  $$SELECT api.update_asset('11111111-1111-4111-8111-111111111102', 'Assigned Artist Updated')$$,
  'assigned studio_artist can update asset after director assigns ASSIGNED_TO'
);

-- 16-23: SDD 001 Stage 1 (OmniFocus dates, p_clear_*, task_structural_class, paused status)
RESET ROLE;
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);

SELECT lives_ok(
  $$SELECT api.create_task(
    'TSK-OMNI-1',
    'OmniFocus Task',
    'high',
    NULL,
    NULL,
    NULL,
    '2026-12-20T18:00:00Z'::timestamptz,
    4,
    NULL,
    NULL,
    '2026-12-10T09:00:00Z'::timestamptz,
    '2026-12-12T09:00:00Z'::timestamptz,
    false,
    'https://lynmio.com/ontology/milestone',
    NULL,
    'https://lynmio.com/ontology/perform_scene'
  )$$,
  'create_task persists defer_until, planned_at, and has_task_type'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_tasks WHERE code = 'TSK-OMNI-1' AND has_task_type = 'https://lynmio.com/ontology/milestone' AND defer_until IS NOT NULL AND planned_at IS NOT NULL),
  1,
  'api.v1_tasks exposes defer_until, planned_at, and has_task_type'
);

SELECT lives_ok(
  $$SELECT api.update_task(
    p_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-OMNI-1'),
    p_clear_defer_until => true,
    p_clear_planned_at => true,
    p_clear_due_at => true
  )$$,
  'update_task clears defer_until, planned_at, and due_at via p_clear_* flags'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_tasks WHERE code = 'TSK-OMNI-1' AND defer_until IS NULL AND planned_at IS NULL AND due_at IS NULL),
  1,
  'cleared dates are NULL in api.v1_tasks'
);

SELECT throws_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-OMNI-BAD-DATE',
    p_name => 'Bad Defer Date',
    p_priority => 'medium',
    p_due_at => '2026-12-10T09:00:00Z'::timestamptz,
    p_defer_until => '2026-12-15T09:00:00Z'::timestamptz,
    p_has_task_functional_class => 'https://lynmio.com/ontology/perform_scene'
  )$$,
  '23514',
  NULL,
  'defer_until > due_at violates chk_tasks_defer_before_due'
);

SELECT throws_ok(
  $$SELECT api.create_task(
    p_code => 'TSK-OMNI-BAD-KIND',
    p_name => 'Bad Task Kind',
    p_priority => 'medium',
    p_has_task_type => 'https://lynmio.com/ontology/invalid_structural_class',
    p_has_task_functional_class => 'https://lynmio.com/ontology/perform_scene'
  )$$,
  '23503',
  NULL,
  'invalid has_task_type violates SKOS foreign key'
);

SELECT lives_ok(
  $$
  DO $do$
  DECLARE
    v_task_id uuid := (SELECT id FROM api.v1_tasks WHERE code = 'TSK-OMNI-1');
  BEGIN
    PERFORM api.task_start(v_task_id);
    PERFORM api.task_suspend(v_task_id);
    PERFORM api.task_resume(v_task_id);
  END
  $do$;
  $$,
  'task transitions start -> suspend -> resume succeed'
);

SELECT is(
  (SELECT count(*)::int
   FROM omc_core.prov_activities
   WHERE entity_id = (SELECT id FROM api.v1_tasks WHERE code = 'TSK-OMNI-1')
     AND activity_type = 'status_transition'
     AND payload->>'operation' = 'suspend'),
  1,
  'prov_activities records status_transition to suspended_in_progress'
);

SELECT is(
  (SELECT (api.create_task('TSK-PRIO-DEFAULT', 'Default Priority Task')).priority),
  'none',
  'create_task defaults priority to none when omitted'
);

SELECT is(
  (SELECT (api.update_task(
    p_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-OMNI-1'),
    p_priority => 'none'
  )).priority),
  'none',
  'update_task can set priority back to none'
);

SELECT is(
  (SELECT jsonb_array_length((api.set_entity_external_links(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-OMNI-1'),
    '[{"id":"ext-1","url":"https://notion.so/test","label":"Notion"}]'::jsonb
  )).external_links)),
  1,
  'set_entity_external_links persists external_links jsonb array'
);

SELECT is(
  (SELECT (api.move_context(
    (api.create_context('CTX-MV-CHILD', 'Move Child', 'episode')).id,
    (api.create_context('CTX-MV-PARENT', 'Move Parent', 'project')).id,
    500
  )).sort_order),
  500::double precision,
  'move_context updates parent_context_id and sort_order'
);

SELECT is(
  (SELECT count(*)::int
   FROM omc_core.relationships
   WHERE source_id = (SELECT id FROM api.v1_contexts WHERE code = 'CTX-MV-CHILD')
     AND target_id = (SELECT id FROM api.v1_contexts WHERE code = 'CTX-MV-PARENT')
     AND relationship_type = 'PART_OF'),
  1,
  'move_context syncs PART_OF relationship'
);

SELECT throws_ok(
  $$SELECT api.move_context(
    (SELECT id FROM api.v1_contexts WHERE code = 'CTX-MV-PARENT'),
    (SELECT id FROM api.v1_contexts WHERE code = 'CTX-MV-CHILD'),
    250
  )$$,
  '22023',
  NULL,
  'move_context rejects moving parent under its descendant'
);

SELECT is(
  (SELECT (api.update_task(
    p_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-OMNI-1'),
    p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-MV-PARENT')
  )).context_id),
  (SELECT id FROM api.v1_contexts WHERE code = 'CTX-MV-PARENT'),
  'update_task assigns context_id'
);

SELECT is(
  (SELECT (api.update_task(
    p_id => (SELECT id FROM api.v1_tasks WHERE code = 'TSK-OMNI-1'),
    p_clear_context_id => true
  )).context_id),
  NULL::uuid,
  'update_task clears context_id when p_clear_context_id is true'
);

SELECT is(
  (SELECT (api.set_entity_notes(
    (SELECT id FROM api.v1_tasks WHERE code = 'TSK-OMNI-1'),
    E'# Heading\n- [x] Done'
  )).notes),
  E'# Heading\n- [x] Done',
  'set_entity_notes persists markdown notes text'
);

SELECT is(
  (SELECT (payload->'changes'->'priority'->>'to')
   FROM omc_core.prov_activities
   WHERE entity_id = (SELECT id FROM api.v1_tasks WHERE code = 'TSK-OMNI-1')
     AND activity_type = 'update'
     AND payload->'changes' ? 'priority'
   ORDER BY started_at DESC
   LIMIT 1),
  'none',
  'update_task records field-level priority diff in prov_activities.payload.changes'
);

SELECT is(
  (SELECT (api.upsert_view_config(
    'opm:all_tasks',
    '{"groupBy":"context","viewMode":"outliner"}'::jsonb,
    true
  )).autosave),
  true,
  'upsert_view_config persists scope view config and autosave flag'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
