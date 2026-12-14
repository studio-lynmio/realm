BEGIN;
SELECT plan(23);

-- Seed test entities as superuser (realm)
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by, notes)
VALUES
  ('33333333-3333-4333-8333-333333333301', 'context', 'CTX-DOC1', 'Doc Test Context', 'active', 'director-1', ''),
  ('33333333-3333-4333-8333-333333333302', 'task', 'TSK-DOC1', 'Doc Test Task', 'ready', 'artist-1', 'Initial task notes to promote'),
  ('33333333-3333-4333-8333-333333333303', 'participant', 'PRT-DOC1', 'Artist 1', 'active', 'admin-1', ''),
  ('33333333-3333-4333-8333-333333333304', 'participant', 'PRT-DOC2', 'Artist 2', 'active', 'admin-1', '');

INSERT INTO omc_core.contexts (entity_id, entity_kind, context_type)
VALUES
  ('33333333-3333-4333-8333-333333333301', 'context', 'project');

INSERT INTO omc_core.tasks (entity_id, entity_kind, has_task_functional_class, context_id)
VALUES
  ('33333333-3333-4333-8333-333333333302', 'task', 'https://lynmio.com/ontology/create_set', '33333333-3333-4333-8333-333333333301');

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, oidc_sub, role_tier)
VALUES
  ('33333333-3333-4333-8333-333333333303', 'participant', 'artist', 'artist-1', 'studio_artist'),
  ('33333333-3333-4333-8333-333333333304', 'participant', 'artist', 'artist-2', 'studio_artist');

-- 1-2: studio_anon permissions
SET LOCAL ROLE studio_anon;
SELECT set_config('jwt.claims.sub', '', true);

SELECT throws_ok(
  $$SELECT api.create_document('Anon Page')$$,
  '42501',
  NULL,
  'studio_anon cannot create document'
);

SELECT throws_ok(
  $$SELECT api.update_document_content('33333333-3333-4333-8333-333333333301', 'Hacked')$$,
  '42501',
  NULL,
  'studio_anon cannot update document content'
);

-- 3-10: studio_artist create, update, optimistic lock, other artist isolation
RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-1', true);

SELECT lives_ok(
  $$SELECT api.create_document('Artist 1 Root Page', 'DOC-ROOT1', 'page', NULL, '33333333-3333-4333-8333-333333333301', '📄', '[{"type":"paragraph"}]'::jsonb, '# Root Page')$$,
  'studio_artist can create root document'
);

SELECT lives_ok(
  $$SELECT api.create_document('Artist 1 Child Page', 'DOC-CHILD1', 'page', (SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), '33333333-3333-4333-8333-333333333301', '📑', '[]'::jsonb, '')$$,
  'studio_artist can create child document'
);

SELECT is(
  (SELECT parent_doc_id FROM api.v1_documents WHERE code = 'DOC-CHILD1'),
  (SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'),
  'child document references parent_doc_id'
);

-- Update content
SELECT lives_ok(
  $$SELECT api.update_document_content((SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), 'Root Page Updated', '[{"type":"heading"}]'::jsonb, '# Updated Heading', '🎯', now())$$,
  'studio_artist can update own document content'
);

-- Optimistic lock failure with past expected_updated_at
SELECT throws_ok(
  $$SELECT api.update_document_content((SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), 'Conflict Edit', '[]'::jsonb, '', NULL, now() - interval '1 hour')$$,
  '40001',
  NULL,
  'optimistic lock conflict raises 40001'
);

-- Another artist collaboration allowed
SELECT set_config('jwt.claims.sub', 'artist-2', true);

SELECT lives_ok(
  $$SELECT api.update_document_content((SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), 'Collaborative Edit By Artist 2')$$,
  'studio_artist can collaboratively update team document created by another artist'
);

-- studio_anon is blocked from updating
SELECT set_config('role', 'studio_anon', true);
SELECT throws_ok(
  $$SELECT api.update_document_content((SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), 'Anon Hijack')$$,
  '42501',
  NULL,
  'studio_anon cannot update document'
);

-- Switch back to studio_artist / artist-1
SELECT set_config('role', 'studio_artist', true);
SELECT set_config('jwt.claims.sub', 'artist-1', true);

-- 11-14: Hierarchy & Cycle detection in api.move_document
SELECT lives_ok(
  $$SELECT api.create_document('Artist 1 Subchild Page', 'DOC-SUB1', 'page', (SELECT id FROM api.v1_documents WHERE code = 'DOC-CHILD1'), '33333333-3333-4333-8333-333333333301')$$,
  'studio_artist can create subchild document'
);

-- Cannot move document into itself
SELECT throws_ok(
  $$SELECT api.move_document((SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), (SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), 100.0)$$,
  '22023',
  NULL,
  'cannot move document into itself'
);

-- Cannot move document into its own descendant (DOC-ROOT1 -> DOC-SUB1 is a cycle)
SELECT throws_ok(
  $$SELECT api.move_document((SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), (SELECT id FROM api.v1_documents WHERE code = 'DOC-SUB1'), 100.0)$$,
  '22023',
  NULL,
  'cycle detection prevents moving document into descendant'
);

-- Legal move: move DOC-SUB1 to root level
SELECT lives_ok(
  $$SELECT api.move_document((SELECT id FROM api.v1_documents WHERE code = 'DOC-SUB1'), NULL, 2000.0)$$,
  'can move document to root level'
);

SELECT is(
  (SELECT parent_doc_id FROM api.v1_documents WHERE code = 'DOC-SUB1'),
  NULL,
  'moved document parent_doc_id is now NULL'
);

-- 15-17: Mention synchronization
SELECT lives_ok(
  $$SELECT api.sync_document_mentions((SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), ARRAY['33333333-3333-4333-8333-333333333302'::uuid])$$,
  'can sync document mentions'
);

SELECT is(
  (SELECT count(*)::int FROM omc_core.relationships WHERE source_id = (SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1') AND relationship_type = 'REFERENCES'),
  1,
  'document has 1 REFERENCES relationship'
);

-- Sync with empty array removes REFERENCES
SELECT lives_ok(
  $$SELECT api.sync_document_mentions((SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), ARRAY[]::uuid[])$$,
  'can sync empty document mentions'
);

SELECT is(
  (SELECT count(*)::int FROM omc_core.relationships WHERE source_id = (SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1') AND relationship_type = 'REFERENCES'),
  0,
  'document mentions removed on empty sync'
);

-- 18-20: Promote entity notes to document
SELECT lives_ok(
  $$SELECT api.promote_entity_notes_to_document('33333333-3333-4333-8333-333333333302')$$,
  'can promote task notes to document'
);

SELECT is(
  (SELECT count(*)::int FROM omc_core.relationships r
   JOIN api.v1_documents d ON d.id = r.source_id
   WHERE r.target_id = '33333333-3333-4333-8333-333333333302'
     AND r.relationship_type = 'DOCUMENTS'
     AND r.metadata->>'promoted_from' = 'entity_notes'),
  1,
  'promoted document has DOCUMENTS relationship with metadata'
);

SELECT is(
  (SELECT notes FROM omc_core.entities WHERE id = '33333333-3333-4333-8333-333333333302'),
  '',
  'entity notes cleared after promotion'
);

-- 21-22: Status transitions
SELECT lives_ok(
  $$SELECT api.transition_entity_status((SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), 'archived')$$,
  'artist can transition own document status to archived'
);

SELECT throws_ok(
  $$SELECT api.transition_entity_status((SELECT id FROM api.v1_documents WHERE code = 'DOC-ROOT1'), 'invalid_status')$$,
  '22023',
  NULL,
  'invalid document status transition raises 22023'
);

ROLLBACK;
