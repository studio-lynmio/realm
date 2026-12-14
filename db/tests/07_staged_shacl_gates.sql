BEGIN;
SELECT plan(15);

-- Seed test participants
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by)
VALUES
  ('66666666-6666-4666-8666-666666666601', 'participant', 'PRT-GATE-ADMIN', 'Gate Admin', 'active', 'admin-1'),
  ('66666666-6666-4666-8666-666666666602', 'participant', 'PRT-GATE-ART', 'Gate Artist', 'active', 'admin-1');

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, oidc_sub, role_tier)
VALUES
  ('66666666-6666-4666-8666-666666666601', 'participant', 'admin', 'gate-admin', 'studio_admin'),
  ('66666666-6666-4666-8666-666666666602', 'participant', 'artist', 'gate-artist', 'studio_artist');

SET LOCAL ROLE studio_admin;
SELECT set_config('jwt.claims.sub', 'gate-admin', true);

-- Context for test assets
SELECT api.create_context('CTX-GATE-TEST', 'Gate Test Context', 'project');

-- ============================================================================
-- Section 1: Unblocked Early Transitions (draft -> in_progress)
-- ============================================================================

SELECT api.create_asset(
  'AST-GATE-UNBLOCKED', 'Unblocked Concept', 'concept_art',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-GATE-TEST'),
  p_custom_data => '{}'::jsonb
);

-- draft -> in_progress remains completely unblocked with empty custom_attrs
SELECT lives_ok(
  $$ SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-UNBLOCKED'), 'in_progress') $$,
  'draft -> in_progress transition remains unblocked without gate requirements'
);

SELECT is(
  (SELECT status FROM api.v1_assets WHERE code = 'AST-GATE-UNBLOCKED'),
  'in_progress',
  'asset successfully entered in_progress'
);

-- ============================================================================
-- Section 2: Gate on concept_art -> approved (requires revision_tag)
-- ============================================================================

SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-UNBLOCKED'), 'in_review');

-- in_review -> approved without revision_tag must fail
SELECT throws_ok(
  $$ SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-UNBLOCKED'), 'approved') $$,
  '23514',
  NULL,
  'concept_art -> approved fails when revision_tag is missing'
);

-- Add revision_tag to custom_data
SELECT api.update_asset(
  (SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-UNBLOCKED'),
  p_custom_data => '{"revision_tag": "rev-1"}'::jsonb
);

-- in_review -> approved with revision_tag succeeds
SELECT lives_ok(
  $$ SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-UNBLOCKED'), 'approved') $$,
  'concept_art -> approved succeeds when revision_tag is present'
);

SELECT is(
  (SELECT status FROM api.v1_assets WHERE code = 'AST-GATE-UNBLOCKED'),
  'approved',
  'concept_art status is now approved'
);

-- ============================================================================
-- Section 3: Gate on character -> published (usd_prim_path + OUTPUT_OF edge)
-- ============================================================================

SELECT api.create_asset(
  'AST-GATE-CHAR', 'Hero Gate Character', 'character',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-GATE-TEST'),
  p_custom_data => '{"poly_budget": 50000}'::jsonb
);

SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-CHAR'), 'in_progress');
SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-CHAR'), 'in_review');
SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-CHAR'), 'approved');

-- 1. approved -> published without usd_prim_path fails schema check
SELECT throws_ok(
  $$ SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-CHAR'), 'published') $$,
  '23514',
  NULL,
  'character -> published fails when usd_prim_path is missing'
);

-- Update custom_data with usd_prim_path
SELECT api.update_asset(
  (SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-CHAR'),
  p_custom_data => '{"poly_budget": 50000, "usd_prim_path": "/chars/hero.usd"}'::jsonb
);

-- 2. approved -> published with usd_prim_path but WITHOUT OUTPUT_OF fails relationship check
SELECT throws_ok(
  $$ SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-CHAR'), 'published') $$,
  '23514',
  NULL,
  'character -> published fails when required OUTPUT_OF relationship is missing'
);

-- Create modeling task and link via OUTPUT_OF
SELECT api.create_task(
  'TSK-GATE-CHAR-MOD', 'Hero Character Modeling',
  p_has_task_functional_class => 'https://lynmio.com/ontology/create_set',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-GATE-TEST')
);

SELECT api.link_entities(
  (SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-CHAR'),
  (SELECT id FROM api.v1_tasks WHERE code = 'TSK-GATE-CHAR-MOD'),
  'OUTPUT_OF'
);

-- 3. approved -> published with usd_prim_path AND OUTPUT_OF succeeds
SELECT lives_ok(
  $$ SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-CHAR'), 'published') $$,
  'character -> published succeeds when usd_prim_path and OUTPUT_OF edge are satisfied'
);

SELECT is(
  (SELECT status FROM api.v1_assets WHERE code = 'AST-GATE-CHAR'),
  'published',
  'character status is now published'
);

-- ============================================================================
-- Section 4: Gate on distribution_package -> approved (release_version & checksum_verified)
-- ============================================================================

SELECT api.create_asset(
  'AST-GATE-PKG', 'Master Feature Delivery', 'distribution_package',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-GATE-TEST'),
  p_custom_data => '{}'::jsonb
);

SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-PKG'), 'in_progress');
SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-PKG'), 'in_review');

-- in_review -> approved without release_version and checksum_verified fails
SELECT throws_ok(
  $$ SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-PKG'), 'approved') $$,
  '23514',
  NULL,
  'distribution_package -> approved fails when required fields are missing'
);

-- Update with checksum_verified = false (must fail const: true)
SELECT api.update_asset(
  (SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-PKG'),
  p_custom_data => '{"release_version": "v1.0.0", "checksum_verified": false}'::jsonb
);

SELECT throws_ok(
  $$ SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-PKG'), 'approved') $$,
  '23514',
  NULL,
  'distribution_package -> approved fails when checksum_verified is false'
);

-- Update with checksum_verified = true
SELECT api.update_asset(
  (SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-PKG'),
  p_custom_data => '{"release_version": "v1.0.0", "checksum_verified": true}'::jsonb
);

SELECT lives_ok(
  $$ SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-GATE-PKG'), 'approved') $$,
  'distribution_package -> approved succeeds when release_version is provided and checksum_verified = true'
);

SELECT is(
  (SELECT status FROM api.v1_assets WHERE code = 'AST-GATE-PKG'),
  'approved',
  'distribution_package status is now approved'
);

-- ============================================================================
-- Section 5: WS-HumanTask api.task_complete stage gate enforcement
-- ============================================================================

-- Reset role to superuser to insert stage gate
RESET ROLE;

-- Add a stage gate for conform_finish tasks entering completed
INSERT INTO omc_core.stage_gate_schemas (
  entity_kind, subtype, target_status, schema_json, require_output_of, description
)
VALUES (
  'task', 'conform_finish', 'completed',
  '{"type": "object", "required": ["pipeline_step"], "properties": {"pipeline_step": {"type": "string"}}}'::json,
  false,
  'conform_finish tasks require pipeline_step in custom_attrs upon completion'
)
ON CONFLICT (entity_kind, subtype, target_status) DO UPDATE
SET schema_json = EXCLUDED.schema_json, require_output_of = EXCLUDED.require_output_of;

-- Switch to admin to create task
SET LOCAL ROLE studio_admin;
SELECT set_config('jwt.claims.sub', 'gate-admin', true);

-- Create a conform_finish task (defaults to ready status, open to all artists)
SELECT api.create_task(
  'TSK-GATE-CONFORM',
  'Conform Finish Task',
  p_has_task_functional_class => 'https://lynmio.com/ontology/conform_finish',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-GATE-TEST')
);

-- Switch to artist to claim/start task
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'gate-artist', true);

SELECT api.task_claim((SELECT id FROM api.v1_tasks WHERE code = 'TSK-GATE-CONFORM'));
SELECT api.task_start((SELECT id FROM api.v1_tasks WHERE code = 'TSK-GATE-CONFORM'));

-- 1. api.task_complete without pipeline_step must fail with ERRCODE = 23514
SELECT throws_ok(
  $$ SELECT api.task_complete((SELECT id FROM api.v1_tasks WHERE code = 'TSK-GATE-CONFORM')) $$,
  '23514',
  NULL,
  'api.task_complete fails when conform_finish task custom_attrs lacks pipeline_step'
);

-- Update task custom_data with pipeline_step
SELECT api.update_task(
  (SELECT id FROM api.v1_tasks WHERE code = 'TSK-GATE-CONFORM'),
  p_custom_data => '{"pipeline_step": "final_conform_v1"}'::jsonb
);

-- 2. api.task_complete with pipeline_step succeeds
SELECT lives_ok(
  $$ SELECT api.task_complete((SELECT id FROM api.v1_tasks WHERE code = 'TSK-GATE-CONFORM')) $$,
  'api.task_complete succeeds when conform_finish task satisfies stage gate'
);

SELECT * FROM finish();
ROLLBACK;
