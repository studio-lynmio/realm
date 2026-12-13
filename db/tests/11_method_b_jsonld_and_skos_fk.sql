BEGIN;
SELECT plan(33);

-- 1-2: Metadata registries populated
SELECT is(
  (SELECT count(*)::int FROM omc_meta.skos_concepts),
  94,
  'omc_meta.skos_concepts contains all 94 canonical Full-IRI concepts'
);

SELECT is(
  (SELECT count(*)::int FROM omc_meta.validation_schemas WHERE is_active = true),
  7,
  'omc_meta.validation_schemas contains all 7 active Draft 2020-12 schemas'
);

-- Seed valid parent entities for all 6 classes
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by)
VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'context', 'CTX-MB-1', 'Method B Context', 'active', 'admin-1'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'participant', 'PRT-MB-1', 'Method B Participant', 'active', 'admin-1'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'asset', 'AST-MB-1', 'Method B Asset', 'draft', 'admin-1'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'task', 'TSK-MB-1', 'Method B Task', 'ready', 'admin-1'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'document', 'DOC-MB-1', 'Method B Document', 'draft', 'admin-1'),
  ('aaaaaaaa-0000-4000-8000-000000000006', 'distribution_channel', 'DST-MB-1', 'Method B Channel', 'planned', 'admin-1'),
  ('aaaaaaaa-0000-4000-8000-000000000007', 'task', 'TSK-MB-BAD1', 'Bad Task 1', 'ready', 'admin-1'),
  ('aaaaaaaa-0000-4000-8000-000000000008', 'context', 'CTX-MB-BAD1', 'Bad Context 1', 'active', 'admin-1'),
  ('aaaaaaaa-0000-4000-8000-000000000009', 'asset', 'AST-MB-BAD1', 'Bad Asset 1', 'draft', 'admin-1'),
  ('aaaaaaaa-0000-4000-8000-000000000010', 'task', 'TSK-MB-BAD2', '', 'ready', 'admin-1');

INSERT INTO omc_core.contexts (entity_id, entity_kind, context_type, has_context_type)
VALUES ('aaaaaaaa-0000-4000-8000-000000000001', 'context', 'project', 'https://lynmio.com/ontology/production_context');

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, role_tier, oidc_sub)
VALUES ('aaaaaaaa-0000-4000-8000-000000000002', 'participant', 'artist', 'studio_artist', 'admin-1');

INSERT INTO omc_core.assets (entity_id, entity_kind, asset_type, has_asset_functional_class, has_asset_structural_class)
VALUES ('aaaaaaaa-0000-4000-8000-000000000003', 'asset', 'character', 'https://lynmio.com/ontology/fc_production_character', 'https://lynmio.com/ontology/sc_geometry');

INSERT INTO omc_core.tasks (entity_id, entity_kind, task_functional_class, task_structural_class, has_task_type, has_task_status)
VALUES ('aaaaaaaa-0000-4000-8000-000000000004', 'task', 'animation', 'abstract_task', 'https://lynmio.com/ontology/user_task', 'https://lynmio.com/ontology/task_status_ready');

INSERT INTO omc_core.documents (entity_id, entity_kind, doc_type)
VALUES ('aaaaaaaa-0000-4000-8000-000000000005', 'document', 'page');

INSERT INTO omc_core.distribution_channels (entity_id, entity_kind, channel_type, platform)
VALUES ('aaaaaaaa-0000-4000-8000-000000000006', 'distribution_channel', 'web_portal', 'YouTube');

-- 3-5: Cross-scheme SKOS composite FK rejections (SQLSTATE 23503)
SELECT throws_ok(
  $$INSERT INTO omc_core.tasks (entity_id, entity_kind, task_functional_class, task_structural_class, has_task_type, has_task_status)
    VALUES ('aaaaaaaa-0000-4000-8000-000000000007', 'task', 'animation', 'abstract_task',
            'https://lynmio.com/ontology/task_status_ready',
            'https://lynmio.com/ontology/task_status_ready')$$,
  '23503',
  NULL,
  'cross-scheme TaskStatusScheme IRI in tasks.has_task_type rejected with 23503'
);

SELECT throws_ok(
  $$INSERT INTO omc_core.contexts (entity_id, entity_kind, context_type, has_context_type)
    VALUES ('aaaaaaaa-0000-4000-8000-000000000008', 'context', 'project',
            'https://lynmio.com/ontology/user_task')$$,
  '23503',
  NULL,
  'cross-scheme TaskTypeScheme IRI in contexts.has_context_type rejected with 23503'
);

SELECT throws_ok(
  $$INSERT INTO omc_core.assets (entity_id, entity_kind, asset_type, has_asset_functional_class)
    VALUES ('aaaaaaaa-0000-4000-8000-000000000009', 'asset', 'character',
            'https://lynmio.com/ontology/sc_geometry')$$,
  '23503',
  NULL,
  'cross-scheme AssetStructuralClassScheme IRI in assets.has_asset_functional_class rejected with 23503'
);

-- 6-12: Single *_to_jsonld() helpers match api.v1_*.as_jsonld and strip NULL optional cols
SELECT is(
  (SELECT as_jsonld FROM api.v1_tasks WHERE id = 'aaaaaaaa-0000-4000-8000-000000000004'),
  (SELECT omc_core.task_to_jsonld(t) FROM omc_core.tasks t WHERE t.entity_id = 'aaaaaaaa-0000-4000-8000-000000000004'),
  'api.v1_tasks.as_jsonld matches omc_core.task_to_jsonld(t)'
);

SELECT is(
  (SELECT as_jsonld FROM api.v1_assets WHERE id = 'aaaaaaaa-0000-4000-8000-000000000003'),
  (SELECT omc_core.asset_to_jsonld(a) FROM omc_core.assets a WHERE a.entity_id = 'aaaaaaaa-0000-4000-8000-000000000003'),
  'api.v1_assets.as_jsonld matches omc_core.asset_to_jsonld(a)'
);

SELECT is(
  (SELECT as_jsonld FROM api.v1_contexts WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  (SELECT omc_core.context_to_jsonld(c) FROM omc_core.contexts c WHERE c.entity_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'api.v1_contexts.as_jsonld matches omc_core.context_to_jsonld(c)'
);

SELECT is(
  (SELECT as_jsonld FROM api.v1_participants WHERE id = 'aaaaaaaa-0000-4000-8000-000000000002'),
  (SELECT omc_core.participant_to_jsonld(p) FROM omc_core.participants p WHERE p.entity_id = 'aaaaaaaa-0000-4000-8000-000000000002'),
  'api.v1_participants.as_jsonld matches omc_core.participant_to_jsonld(p)'
);

SELECT is(
  (SELECT as_jsonld FROM api.v1_documents WHERE id = 'aaaaaaaa-0000-4000-8000-000000000005'),
  (SELECT omc_core.document_to_jsonld(d) FROM omc_core.documents d WHERE d.entity_id = 'aaaaaaaa-0000-4000-8000-000000000005'),
  'api.v1_documents.as_jsonld matches omc_core.document_to_jsonld(d)'
);

SELECT is(
  (SELECT as_jsonld FROM api.v1_distribution_channels WHERE id = 'aaaaaaaa-0000-4000-8000-000000000006'),
  (SELECT omc_core.distribution_channel_to_jsonld(dc) FROM omc_core.distribution_channels dc WHERE dc.entity_id = 'aaaaaaaa-0000-4000-8000-000000000006'),
  'api.v1_distribution_channels.as_jsonld matches omc_core.distribution_channel_to_jsonld(dc)'
);

SELECT ok(
  NOT ((SELECT (as_jsonld->'data'->0) FROM api.v1_tasks WHERE id = 'aaaaaaaa-0000-4000-8000-000000000004') ?| ARRAY['hasTaskFunctionalClass', 'hasServiceTaskImplementation', 'suspendUntil']),
  'NULL optional fixed columns are stripped from task_to_jsonld output'
);

-- 13-18: extra_properties hygiene & parent/child whole-row pg_jsonschema validation
SELECT throws_ok(
  $$UPDATE omc_core.entities
    SET extra_properties = '{"@context": "https://example.com"}'::jsonb
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000004'$$,
  '23514',
  NULL,
  'extra_properties containing @context rejected with 23514'
);

SELECT throws_ok(
  $$UPDATE omc_core.entities
    SET extra_properties = '{"isSkipable": true}'::jsonb
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000004'$$,
  '23514',
  NULL,
  'extra_properties containing promoted fixed-column key isSkipable rejected with 23514'
);

SELECT throws_ok(
  $$UPDATE omc_core.entities
    SET extra_properties = '{"used": "not-an-array"}'::jsonb
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000004'$$,
  '23514',
  NULL,
  'parent-only UPDATE with invalid extra_properties.used rejected immediately with 23514'
);

SELECT throws_ok(
  $$UPDATE omc_core.entities
    SET extra_properties = '{"dependsOn": 123}'::jsonb
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000004'$$,
  '23514',
  NULL,
  'parent-only UPDATE with invalid extra_properties.dependsOn rejected immediately with 23514'
);

SELECT throws_ok(
  $$UPDATE omc_core.entities
    SET name = ''
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000004'$$,
  '23514',
  NULL,
  'parent-only UPDATE setting name to empty string rejected immediately with 23514'
);

SELECT throws_ok(
  $$INSERT INTO omc_core.tasks (entity_id, entity_kind, task_functional_class, task_structural_class, has_task_type, has_task_status)
    VALUES ('aaaaaaaa-0000-4000-8000-000000000010', 'task', 'animation', 'abstract_task',
            'https://lynmio.com/ontology/user_task',
            'https://lynmio.com/ontology/task_status_ready')$$,
  '23514',
  NULL,
  'missing required label rejected by whole-row trigger with 23514'
);

-- 17-20: workflow.task_transition_rules constraints & hygiene
SELECT throws_ok(
  $$INSERT INTO workflow.task_transition_rules (from_status_iri, to_status_iri, operation_code, actor_kind)
    VALUES ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_reserved', 'bad_op', 'bot')$$,
  '23514',
  NULL,
  'workflow.task_transition_rules rejects invalid actor_kind with 23514'
);

SELECT throws_ok(
  $$INSERT INTO workflow.task_transition_rules (from_status_iri, to_status_iri, operation_code, actor_kind)
    VALUES ('https://lynmio.com/ontology/user_task', 'https://lynmio.com/ontology/task_status_reserved', 'bad_op', 'human')$$,
  '23503',
  NULL,
  'workflow.task_transition_rules rejects non-TaskStatusScheme IRI with 23503'
);

SELECT is(
  (SELECT count(DISTINCT operation_code)::int
   FROM workflow.task_transition_rules
   WHERE operation_code IN ('exit', 'error', 'suspend', 'suspend_until', 'approve_review', 'reject_review')),
  6,
  'workflow.task_transition_rules includes all 6 canonical WS-HumanTask operation names'
);

SELECT is(
  (SELECT count(*)::int
   FROM information_schema.columns
   WHERE table_schema = 'workflow'
     AND table_name = 'task_transition_rules'
     AND column_name IN ('ui_placement', 'group', 'actionScope', 'scope', 'is_human_ui_visible')),
  0,
  'workflow.task_transition_rules contains zero forbidden UI/legacy classification columns'
);

-- 21-27: 4-role RBAC checks on omc_meta, workflow, and api.v1_*
SET LOCAL ROLE studio_anon;
SELECT throws_ok(
  $$SELECT * FROM workflow.task_transition_rules LIMIT 1$$,
  '42501',
  NULL,
  'studio_anon cannot read workflow.task_transition_rules'
);
SELECT throws_ok(
  $$INSERT INTO omc_meta.skos_concepts (concept_iri, scheme_iri, pref_label) VALUES ('https://lynmio.com/ontology/x', 'https://lynmio.com/ontology/TaskTypeScheme', 'X')$$,
  '42501',
  NULL,
  'studio_anon cannot insert into omc_meta.skos_concepts'
);
SELECT ok(
  (SELECT count(*) FROM omc_meta.skos_concepts) = 94
  AND (SELECT as_jsonld FROM api.v1_tasks WHERE id = 'aaaaaaaa-0000-4000-8000-000000000004') IS NOT NULL,
  'studio_anon can read omc_meta.skos_concepts and api.v1_tasks.as_jsonld'
);

RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT ok(
  (SELECT count(*) FROM workflow.task_transition_rules) > 0,
  'studio_artist can read workflow.task_transition_rules'
);
SELECT throws_ok(
  $$INSERT INTO workflow.task_transition_rules (from_status_iri, to_status_iri, operation_code, actor_kind)
    VALUES ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_reserved', 'bad_artist', 'human')$$,
  '42501',
  NULL,
  'studio_artist cannot insert into workflow.task_transition_rules'
);

RESET ROLE;
SET LOCAL ROLE studio_director;
SELECT throws_ok(
  $$DELETE FROM omc_meta.validation_schemas WHERE entity_type = 'omc:Task'$$,
  '42501',
  NULL,
  'studio_director cannot delete from omc_meta.validation_schemas'
);

RESET ROLE;
SET LOCAL ROLE studio_admin;
SELECT ok(
  (SELECT count(*) FROM omc_meta.validation_schemas) = 7
  AND (SELECT count(*) FROM api.v1_tasks) >= 1,
  'studio_admin can read omc_meta.validation_schemas and api.v1_tasks'
);

-- 30-33: Phase 3 RPC Method B synchronization (create_task -> task_start -> task_exit)
SELECT set_config('jwt.claims.sub', 'admin-1', true);
WITH created AS (
  SELECT * FROM api.create_task(
    p_code => 'TSK-MB-RPC-1',
    p_name => 'Method B RPC Sync Task',
    p_task_functional_class => 'conform_finish',
    p_task_structural_class => 'user_task'
  )
)
SELECT ok(
  (SELECT status FROM created) = 'ready'
  AND (SELECT has_task_type FROM created) = 'https://lynmio.com/ontology/user_task'
  AND (SELECT has_task_status FROM created) = 'https://lynmio.com/ontology/task_status_ready'
  AND (SELECT has_task_functional_class FROM created) = 'https://lynmio.com/ontology/conform_finish',
  'api.create_task synchronizes has_task_type, has_task_status, and has_task_functional_class'
);

WITH started AS (
  SELECT * FROM api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-MB-RPC-1'))
)
SELECT ok(
  (SELECT status FROM started) = 'in_progress'
  AND (SELECT has_task_status FROM started) = 'https://lynmio.com/ontology/task_status_in_progress',
  'api.task_start synchronizes has_task_status to task_status_in_progress'
);

WITH exited AS (
  SELECT * FROM api.task_exit((SELECT id FROM api.v1_tasks WHERE code = 'TSK-MB-RPC-1'), 'pgTAP canonical exit')
)
SELECT ok(
  (SELECT status FROM exited) = 'exited'
  AND (SELECT has_task_status FROM exited) = 'https://lynmio.com/ontology/task_status_exited',
  'api.task_exit synchronizes has_task_status to task_status_exited'
);

SELECT is(
  (SELECT payload->>'operation'
   FROM omc_core.prov_activities
   WHERE entity_id = (SELECT id FROM api.v1_tasks WHERE code = 'TSK-MB-RPC-1')
     AND activity_type = 'status_transition'
     AND payload->>'to_status' = 'exited'
   LIMIT 1),
  'exit',
  'api.task_exit records canonical operation=exit in prov_activities'
);

SELECT * FROM finish();
ROLLBACK;
