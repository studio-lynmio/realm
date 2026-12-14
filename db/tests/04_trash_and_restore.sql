BEGIN;
SELECT plan(35);

-- ===========================================================================
-- Setup test participants and initial entities (as superuser realm)
-- ===========================================================================
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by, notes)
VALUES
  ('44444444-4444-4444-8444-444444444401', 'participant', 'PRT-ADM1', 'Admin One', 'active', 'system', ''),
  ('44444444-4444-4444-8444-444444444402', 'participant', 'PRT-DIR1', 'Director One', 'active', 'system', ''),
  ('44444444-4444-4444-8444-444444444403', 'participant', 'PRT-ART1', 'Artist One', 'active', 'system', ''),
  ('44444444-4444-4444-8444-444444444404', 'participant', 'PRT-ART2', 'Artist Two', 'active', 'system', '');

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, oidc_sub, role_tier)
VALUES
  ('44444444-4444-4444-8444-444444444401', 'participant', 'admin', 'admin-1', 'studio_admin'),
  ('44444444-4444-4444-8444-444444444402', 'participant', 'director', 'director-1', 'studio_director'),
  ('44444444-4444-4444-8444-444444444403', 'participant', 'artist', 'artist-1', 'studio_artist'),
  ('44444444-4444-4444-8444-444444444404', 'participant', 'artist', 'artist-2', 'studio_artist');

-- Seed a context for tasks/docs
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by)
VALUES ('44444444-4444-4444-8444-444444444410', 'context', 'CTX-TEST1', 'Trash Test Project', 'active', 'director-1');
INSERT INTO omc_core.contexts (entity_id, entity_kind, context_type)
VALUES ('44444444-4444-4444-8444-444444444410', 'context', 'project');

CREATE TEMP TABLE test_ids (
  code text PRIMARY KEY,
  id uuid NOT NULL
);

CREATE OR REPLACE FUNCTION test_count_deleted(VARIADIC p_codes text[])
RETURNS int
LANGUAGE sql
SECURITY DEFINER
SET search_path = omc_core, public, pg_temp
AS $$
  SELECT count(*)::int FROM omc_core.entities e
  JOIN test_ids t ON t.id = e.id
  WHERE t.code = ANY(p_codes) AND e.deleted_at IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION test_count_active(VARIADIC p_codes text[])
RETURNS int
LANGUAGE sql
SECURITY DEFINER
SET search_path = omc_core, public, pg_temp
AS $$
  SELECT count(*)::int FROM omc_core.entities e
  JOIN test_ids t ON t.id = e.id
  WHERE t.code = ANY(p_codes) AND e.deleted_at IS NULL;
$$;

GRANT EXECUTE ON FUNCTION test_count_deleted(VARIADIC text[]) TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION test_count_active(VARIADIC text[]) TO studio_artist, studio_director, studio_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON test_ids TO studio_artist, studio_director, studio_admin;

-- ===========================================================================
-- Test 1: Document 3-tier cascade soft delete & exact batch restore
-- ===========================================================================
RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-1', true);

INSERT INTO test_ids (code, id)
SELECT 'DOC-P', (api.create_document('Doc Parent', 'DOC-P', 'page', NULL, '44444444-4444-4444-8444-444444444410')).id;

INSERT INTO test_ids (code, id)
SELECT 'DOC-C1', (api.create_document('Doc Child 1', 'DOC-C1', 'page', (SELECT id FROM test_ids WHERE code = 'DOC-P'), '44444444-4444-4444-8444-444444444410')).id;

INSERT INTO test_ids (code, id)
SELECT 'DOC-C2', (api.create_document('Doc Child 2', 'DOC-C2', 'page', (SELECT id FROM test_ids WHERE code = 'DOC-P'), '44444444-4444-4444-8444-444444444410')).id;

INSERT INTO test_ids (code, id)
SELECT 'DOC-GC', (api.create_document('Doc Grandchild', 'DOC-GC', 'page', (SELECT id FROM test_ids WHERE code = 'DOC-C1'), '44444444-4444-4444-8444-444444444410')).id;

-- 1. Separately soft delete DOC-C2 first
SELECT lives_ok(
  $$SELECT api.soft_delete_entity((SELECT id FROM test_ids WHERE code = 'DOC-C2'))$$,
  'artist-1 can soft delete DOC-C2 individually'
);

-- 2. Soft delete DOC-P (cascades to DOC-C1 and DOC-GC)
SELECT lives_ok(
  $$SELECT api.soft_delete_entity((SELECT id FROM test_ids WHERE code = 'DOC-P'))$$,
  'artist-1 can soft delete DOC-P (cascading to DOC-C1 and DOC-GC)'
);

-- 3. Verify DOC-P, DOC-C1, DOC-GC all have deleted_at IS NOT NULL
SELECT is(
  test_count_deleted('DOC-P', 'DOC-C1', 'DOC-GC'),
  3,
  'DOC-P, DOC-C1, and DOC-GC are all soft deleted'
);

-- 4. Restore DOC-P
SELECT lives_ok(
  $$SELECT api.restore_entity((SELECT id FROM test_ids WHERE code = 'DOC-P'))$$,
  'artist-1 can restore DOC-P'
);

-- 5. Verify DOC-P, DOC-C1, DOC-GC are restored
SELECT is(
  test_count_active('DOC-P', 'DOC-C1', 'DOC-GC'),
  3,
  'DOC-P, DOC-C1, and DOC-GC are all restored'
);

-- 6. Verify previously deleted DOC-C2 is NOT resurrected
SELECT is(
  test_count_deleted('DOC-C2'),
  1,
  'DOC-C2 was not part of DOC-P batch and remains deleted'
);

-- ===========================================================================
-- Test 2: Context cascade soft delete & restore
-- ===========================================================================
RESET ROLE;
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);

INSERT INTO test_ids (code, id)
SELECT 'CTX-P', (api.create_context('CTX-P', 'Parent Context', 'project', NULL, 1, 100, 24)).id;

INSERT INTO test_ids (code, id)
SELECT 'CTX-C', (api.create_context('CTX-C', 'Child Context', 'sequence', (SELECT id FROM test_ids WHERE code = 'CTX-P'), 1, 100, 24)).id;

-- 7. Soft delete parent context
SELECT lives_ok(
  $$SELECT api.soft_delete_entity((SELECT id FROM test_ids WHERE code = 'CTX-P'))$$,
  'studio_director can soft delete CTX-P'
);

-- 8. Verify both parent and child context are soft deleted
SELECT is(
  test_count_deleted('CTX-P', 'CTX-C'),
  2,
  'Both CTX-P and CTX-C are soft deleted by cascade'
);

-- 9. Restore parent context
SELECT lives_ok(
  $$SELECT api.restore_entity((SELECT id FROM test_ids WHERE code = 'CTX-P'))$$,
  'studio_director can restore CTX-P'
);

-- 10. Verify both are restored
SELECT is(
  test_count_active('CTX-P', 'CTX-C'),
  2,
  'Both CTX-P and CTX-C are restored'
);

-- ===========================================================================
-- Test 3: Orphan parent protection
-- ===========================================================================
RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-1', true);

-- Re-delete DOC-P (which cascades to DOC-C1 and DOC-GC)
SELECT api.soft_delete_entity((SELECT id FROM test_ids WHERE code = 'DOC-P'));

-- 11. Restore DOC-C1 with restore_ancestors = false (default)
SELECT is(
  (SELECT api.restore_entity((SELECT id FROM test_ids WHERE code = 'DOC-C1'), false)->>'detached_from_deleted_parent'),
  'true',
  'DOC-C1 restored with detached_from_deleted_parent = true'
);

-- 12. DOC-C1 parent_doc_id must be severed (now NULL)
SELECT is(
  (SELECT parent_doc_id FROM omc_core.documents WHERE entity_id = (SELECT id FROM test_ids WHERE code = 'DOC-C1')),
  NULL,
  'DOC-C1 parent_doc_id is severed to NULL'
);

-- 13. DOC-P remains deleted
SELECT is(
  test_count_deleted('DOC-P'),
  1,
  'DOC-P remains deleted'
);

-- Now test restore_ancestors = true:
INSERT INTO test_ids (code, id)
SELECT 'DOC-P2', (api.create_document('Doc Parent 2', 'DOC-P2', 'page', NULL, '44444444-4444-4444-8444-444444444410')).id;

INSERT INTO test_ids (code, id)
SELECT 'DOC-C3', (api.create_document('Doc Child 3', 'DOC-C3', 'page', (SELECT id FROM test_ids WHERE code = 'DOC-P2'), '44444444-4444-4444-8444-444444444410')).id;

SELECT api.soft_delete_entity((SELECT id FROM test_ids WHERE code = 'DOC-P2'));

-- 14. Restore DOC-C3 with restore_ancestors = true
SELECT lives_ok(
  $$SELECT api.restore_entity((SELECT id FROM test_ids WHERE code = 'DOC-C3'), true)$$,
  'restore DOC-C3 with restore_ancestors = true succeeds'
);

-- 15. Both DOC-C3 and DOC-P2 are restored
SELECT is(
  test_count_active('DOC-C3', 'DOC-P2'),
  2,
  'Both DOC-C3 and DOC-P2 are restored when restore_ancestors = true'
);

-- ===========================================================================
-- Test 4: Batch soft delete and batch restore
-- ===========================================================================
INSERT INTO test_ids (code, id)
SELECT 'TSK-B1', (api.create_task('TSK-B1', 'Batch Task 1', 'none', NULL, '44444444-4444-4444-8444-444444444410', NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, 'https://lynmio.com/ontology/abstract_task', NULL, 'https://lynmio.com/ontology/create_set')).id;

INSERT INTO test_ids (code, id)
SELECT 'TSK-B2', (api.create_task('TSK-B2', 'Batch Task 2', 'none', NULL, '44444444-4444-4444-8444-444444444410', NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, 'https://lynmio.com/ontology/abstract_task', NULL, 'https://lynmio.com/ontology/create_set')).id;

-- 16. Batch soft delete
SELECT lives_ok(
  $$SELECT api.soft_delete_entities(ARRAY[
    (SELECT id FROM test_ids WHERE code = 'TSK-B1'),
    (SELECT id FROM test_ids WHERE code = 'TSK-B2')
  ])$$,
  'api.soft_delete_entities successfully deletes batch of tasks'
);

-- 17. Verify both tasks soft-deleted
SELECT is(
  test_count_deleted('TSK-B1', 'TSK-B2'),
  2,
  'Both tasks in batch are soft deleted'
);

-- 18. Batch restore
SELECT lives_ok(
  $$SELECT api.restore_entities(ARRAY[
    (SELECT id FROM test_ids WHERE code = 'TSK-B1'),
    (SELECT id FROM test_ids WHERE code = 'TSK-B2')
  ])$$,
  'api.restore_entities successfully restores batch of tasks'
);

-- 19. Verify both tasks restored
SELECT is(
  test_count_active('TSK-B1', 'TSK-B2'),
  2,
  'Both tasks in batch are restored'
);

-- 20. Atomic rollback on permission failure
-- Artist-1 attempts to delete an entity created by director-1 that artist-1 has no permission to delete
SELECT throws_ok(
  $$SELECT api.soft_delete_entities(ARRAY[
    (SELECT id FROM test_ids WHERE code = 'TSK-B1'),
    '44444444-4444-4444-8444-444444444410'::uuid -- Context CTX-TEST1 requires director
  ])$$,
  '42501',
  NULL,
  'soft_delete_entities throws 42501 if any item lacks permission'
);

-- 21. Verify TSK-B1 was NOT deleted (atomic rollback)
SELECT is(
  test_count_active('TSK-B1'),
  1,
  'TSK-B1 remains untouched due to atomic rollback'
);

-- Idempotent batch restore with parent and child passed together (and duplicate IDs)
INSERT INTO test_ids (code, id)
SELECT 'DOC-IP', (api.create_document('Idemp Parent', 'DOC-IP', 'page', NULL, '44444444-4444-4444-8444-444444444410')).id;

INSERT INTO test_ids (code, id)
SELECT 'DOC-IC', (api.create_document('Idemp Child', 'DOC-IC', 'page', (SELECT id FROM test_ids WHERE code = 'DOC-IP'), '44444444-4444-4444-8444-444444444410')).id;

SELECT api.soft_delete_entities(ARRAY[
  (SELECT id FROM test_ids WHERE code = 'DOC-IP'),
  (SELECT id FROM test_ids WHERE code = 'DOC-IC')
]);

SELECT lives_ok(
  $$SELECT api.restore_entities(ARRAY[
    (SELECT id FROM test_ids WHERE code = 'DOC-IP'),
    (SELECT id FROM test_ids WHERE code = 'DOC-IC'),
    (SELECT id FROM test_ids WHERE code = 'DOC-IP')
  ])$$,
  'api.restore_entities succeeds without P0002 when parent, child, and duplicate IDs are passed together'
);

SELECT is(
  test_count_active('DOC-IP', 'DOC-IC'),
  2,
  'Both parent and child are restored active'
);

-- Reverse order restore: [child, parent] preserves parent_doc_id link
INSERT INTO test_ids (code, id)
SELECT 'DOC-REV-P', (api.create_document('Rev Parent', 'DOC-REV-P', 'page', NULL, '44444444-4444-4444-8444-444444444410')).id;

INSERT INTO test_ids (code, id)
SELECT 'DOC-REV-C', (api.create_document('Rev Child', 'DOC-REV-C', 'page', (SELECT id FROM test_ids WHERE code = 'DOC-REV-P'), '44444444-4444-4444-8444-444444444410')).id;

SELECT api.soft_delete_entities(ARRAY[
  (SELECT id FROM test_ids WHERE code = 'DOC-REV-P'),
  (SELECT id FROM test_ids WHERE code = 'DOC-REV-C')
]);

SELECT is(
  (SELECT (api.restore_entities(ARRAY[
    (SELECT id FROM test_ids WHERE code = 'DOC-REV-C'),
    (SELECT id FROM test_ids WHERE code = 'DOC-REV-P')
  ], false)->>'detached_from_deleted_parent')::boolean),
  false,
  'Reverse order restore preserves link without detachment'
);

SELECT is(
  (SELECT parent_doc_id FROM omc_core.documents WHERE entity_id = (SELECT id FROM test_ids WHERE code = 'DOC-REV-C')),
  (SELECT id FROM test_ids WHERE code = 'DOC-REV-P'),
  'DOC-REV-C parent_doc_id is still DOC-REV-P'
);

-- ===========================================================================
-- Test 5: Trash visibility & Purge permissions
-- ===========================================================================
-- Delete TSK-B1 as artist-1
SELECT api.soft_delete_entity((SELECT id FROM test_ids WHERE code = 'TSK-B1'));

-- Artist-2 deletes their own task
RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-2', true);

INSERT INTO test_ids (code, id)
SELECT 'TSK-A2', (api.create_task('TSK-A2', 'Artist 2 Task', 'none', NULL, '44444444-4444-4444-8444-444444444410', NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, 'https://lynmio.com/ontology/abstract_task', NULL, 'https://lynmio.com/ontology/create_set')).id;

SELECT api.soft_delete_entity((SELECT id FROM test_ids WHERE code = 'TSK-A2'));

-- 22. Artist-2 sees TSK-A2 in trash
SELECT is(
  (SELECT count(*)::int FROM api.list_trash_entities() WHERE code = 'TSK-A2'),
  1,
  'Artist-2 sees their own deleted task in trash'
);

-- 23. Artist-2 does NOT see Artist-1's TSK-B1 in trash
SELECT is(
  (SELECT count(*)::int FROM api.list_trash_entities() WHERE code = 'TSK-B1'),
  0,
  'Artist-2 cannot see Artist-1 deleted task in trash'
);

-- 24. Director sees both
RESET ROLE;
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);
SELECT is(
  (SELECT count(*)::int FROM api.list_trash_entities() WHERE code IN ('TSK-B1', 'TSK-A2')),
  2,
  'studio_director can view all deleted entities in trash'
);

-- 25. De-noising check: DOC-P was re-deleted above. DOC-GC was cascaded under it.
-- DOC-GC should not appear at top-level list_trash_entities
SELECT is(
  (SELECT count(*)::int FROM api.list_trash_entities() WHERE code = 'DOC-GC'),
  0,
  'Cascade child DOC-GC does not appear in top-level trash list'
);

-- 26. Parent DOC-P has cascade_child_count >= 1
SELECT is(
  (SELECT (cascade_child_count >= 1) FROM api.list_trash_entities() WHERE code = 'DOC-P'),
  true,
  'Parent DOC-P has positive cascade_child_count'
);

-- Accurate cascade_child_count after partial restore
INSERT INTO test_ids (code, id)
SELECT 'DOC-ACC-P', (api.create_document('Acc Parent', 'DOC-ACC-P', 'page', NULL, '44444444-4444-4444-8444-444444444410')).id;

INSERT INTO test_ids (code, id)
SELECT 'DOC-ACC-C1', (api.create_document('Acc Child 1', 'DOC-ACC-C1', 'page', (SELECT id FROM test_ids WHERE code = 'DOC-ACC-P'), '44444444-4444-4444-8444-444444444410')).id;

INSERT INTO test_ids (code, id)
SELECT 'DOC-ACC-C2', (api.create_document('Acc Child 2', 'DOC-ACC-C2', 'page', (SELECT id FROM test_ids WHERE code = 'DOC-ACC-P'), '44444444-4444-4444-8444-444444444410')).id;

SELECT api.soft_delete_entity((SELECT id FROM test_ids WHERE code = 'DOC-ACC-P'));

SELECT api.restore_entity((SELECT id FROM test_ids WHERE code = 'DOC-ACC-C1'), false);

SELECT is(
  (SELECT cascade_child_count FROM api.list_trash_entities() WHERE code = 'DOC-ACC-P'),
  1,
  'Acc Parent DOC-ACC-P has cascade_child_count = 1 after one child was restored'
);

-- 27. Purge permission: Artist is blocked (42501)
RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-1', true);
SELECT throws_ok(
  $$SELECT api.purge_entity((SELECT id FROM test_ids WHERE code = 'TSK-B1'))$$,
  '42501',
  NULL,
  'studio_artist cannot purge entity'
);

-- 28. Purge permission: Director is blocked (42501)
RESET ROLE;
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);
SELECT throws_ok(
  $$SELECT api.purge_entity((SELECT id FROM test_ids WHERE code = 'TSK-B1'))$$,
  '42501',
  NULL,
  'studio_director cannot purge entity'
);

-- 29. Admin cannot purge entity that is NOT soft-deleted (22023)
RESET ROLE;
SET LOCAL ROLE studio_admin;
SELECT set_config('jwt.claims.sub', 'admin-1', true);
SELECT throws_ok(
  $$SELECT api.purge_entity((SELECT id FROM test_ids WHERE code = 'TSK-B2'))$$,
  '22023',
  NULL,
  'cannot purge entity that is not soft deleted first'
);

-- 30. Admin can successfully purge soft-deleted entity
SELECT lives_ok(
  $$SELECT api.purge_entity((SELECT id FROM test_ids WHERE code = 'TSK-B1'))$$,
  'studio_admin can successfully purge soft deleted entity'
);

SELECT * FROM finish();
ROLLBACK;
