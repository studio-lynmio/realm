BEGIN;
SELECT plan(47);

-- Seed test participants
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by)
VALUES
  ('33333333-3333-4333-8333-333333333301', 'participant', 'PRT-LENS-ADMIN', 'Lens Admin', 'active', 'admin-1'),
  ('33333333-3333-4333-8333-333333333302', 'participant', 'PRT-LENS-ART', 'Lens Artist', 'active', 'admin-1');

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, oidc_sub, role_tier)
VALUES
  ('33333333-3333-4333-8333-333333333301', 'participant', 'admin', 'lens-admin', 'studio_admin'),
  ('33333333-3333-4333-8333-333333333302', 'participant', 'artist', 'lens-artist', 'studio_artist');

-- Seed entities requiring direct omc_core access (as superuser)
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by, custom_data)
VALUES
  ('44444444-4444-4444-8444-444444444401', 'distribution_channel', 'DC-POST-YT', 'YouTube Main', 'live', 'admin-1', '{}'::jsonb),
  ('55555555-5555-4555-8555-555555555501', 'task', 'TSK-RND-SVC', 'Nightly Build Service', 'ready', 'admin-1', '{"task_functional_class": "ci_automation"}'::jsonb);

INSERT INTO omc_core.distribution_channels (entity_id, channel_type, platform, channel_url, target_region)
VALUES ('44444444-4444-4444-8444-444444444401', 'streaming_platform', 'youtube', 'https://youtube.com', 'global');

INSERT INTO omc_core.tasks (entity_id, has_task_type)
VALUES ('55555555-5555-4555-8555-555555555501', 'https://lynmio.com/ontology/service_task');

-- Set role to studio_admin
SET LOCAL ROLE studio_admin;
SELECT set_config('jwt.claims.sub', 'lens-admin', true);

-- 1: Lens definitions registered and sorted
SELECT is(
  (SELECT count(*)::int FROM api.v1_lens_definitions),
  8,
  '8 enabled lenses registered in api.v1_lens_definitions (5 core + 3 extensible)'
);

-- ============================================================================
-- Section 1: 5 Core Lenses (Context, Asset, Task)
-- ============================================================================

-- Creative Development (narrative_scene, script, writing)
SELECT api.create_context('CTX-CD-SCENE', 'Opening Scene', 'narrative_scene');
SELECT api.create_asset(
  'AST-CD-SCRIPT', 'Draft Script', 'script',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-CD-SCENE'),
  p_custom_data => '{"revision_tag": "rev-A"}'::jsonb
);
SELECT api.create_task(
  'TSK-CD-WRITE', 'Screenplay Writing',
  p_custom_data => '{"task_functional_class": "writing"}'::jsonb,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-CD-SCENE')
);

SELECT is(
  (SELECT lens_keys FROM api.v1_contexts WHERE code = 'CTX-CD-SCENE'),
  ARRAY['creative_development']::text[],
  'narrative_scene context has creative_development lens'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_assets WHERE code = 'AST-CD-SCRIPT'),
  ARRAY['creative_development']::text[],
  'script asset has creative_development lens'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-CD-WRITE'),
  ARRAY['creative_development']::text[],
  'writing task has creative_development lens'
);

-- Asset Creation (character, modeling, container context)
SELECT api.create_context('CTX-AC-PROJ', 'Asset Library Project', 'project');
SELECT api.create_asset(
  'AST-AC-CHAR', 'Hero Character Rig', 'character',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-AC-PROJ')
);
SELECT api.create_task(
  'TSK-AC-MODEL', 'Character Modeling',
  p_custom_data => '{"task_functional_class": "modeling"}'::jsonb,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-AC-PROJ')
);

SELECT is(
  (SELECT lens_keys FROM api.v1_assets WHERE code = 'AST-AC-CHAR'),
  ARRAY['asset_creation']::text[],
  'character asset has asset_creation lens'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-AC-MODEL'),
  ARRAY['asset_creation']::text[],
  'modeling task has asset_creation lens'
);

SELECT is(
  (SELECT 'asset_creation' = ANY(lens_keys) FROM api.v1_contexts WHERE code = 'CTX-AC-PROJ'),
  true,
  'project context containing production_asset resolves asset_creation lens'
);

-- Shot Creation (shot, render_output, lighting)
SELECT api.create_context('CTX-SC-SHOT', 'Shot 010', 'shot');
SELECT api.create_asset(
  'AST-SC-PLATE', 'Render Beauty Pass', 'render_output',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-SC-SHOT')
);
SELECT api.create_task(
  'TSK-SC-LIGHT', 'Shot Lighting',
  p_custom_data => '{"task_functional_class": "lighting"}'::jsonb,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-SC-SHOT')
);

SELECT is(
  (SELECT lens_keys FROM api.v1_contexts WHERE code = 'CTX-SC-SHOT'),
  ARRAY['shot_creation']::text[],
  'shot context has shot_creation lens'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_assets WHERE code = 'AST-SC-PLATE'),
  ARRAY['shot_creation']::text[],
  'render_output asset has shot_creation lens'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-SC-LIGHT'),
  ARRAY['shot_creation']::text[],
  'lighting task has shot_creation lens'
);

-- Post Production (editorial_sequence, editorial_cut, editorial, distribution_channel)
SELECT api.create_context('CTX-PP-SEQ', 'Reel 1 Conformed Cut', 'editorial_sequence');
SELECT api.create_asset(
  'AST-PP-CUT', 'Picture Lock Cut', 'editorial_cut',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-PP-SEQ')
);
SELECT api.create_task(
  'TSK-PP-EDIT', 'Offline Editorial',
  p_custom_data => '{"task_functional_class": "editorial"}'::jsonb,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-PP-SEQ')
);

SELECT is(
  (SELECT lens_keys FROM api.v1_contexts WHERE code = 'CTX-PP-SEQ'),
  ARRAY['post_production']::text[],
  'editorial_sequence context has post_production lens'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_assets WHERE code = 'AST-PP-CUT'),
  ARRAY['post_production']::text[],
  'editorial_cut asset has post_production lens'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-PP-EDIT'),
  ARRAY['post_production']::text[],
  'editorial task has post_production lens'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_distribution_channels WHERE code = 'DC-POST-YT'),
  ARRAY['post_production']::text[],
  'distribution_channel entity has post_production lens'
);

-- R&D (pipeline_tool, tool_dev, service_task)
SELECT api.create_asset('AST-RND-TOOL', 'Publish TD Tool', 'pipeline_tool');
SELECT api.create_task('TSK-RND-DEV', 'Develop Tool', p_custom_data => '{"task_functional_class": "tool_dev"}'::jsonb);

SELECT is(
  (SELECT lens_keys FROM api.v1_assets WHERE code = 'AST-RND-TOOL'),
  ARRAY['rnd']::text[],
  'pipeline_tool asset has rnd lens'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-RND-DEV'),
  ARRAY['rnd']::text[],
  'tool_dev task has rnd lens'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-RND-SVC'),
  ARRAY['rnd']::text[],
  'ci_automation service_task has rnd lens'
);

-- ============================================================================
-- Section 2: Extensible omc:Infrastructure & Hard Isolation Negative Assertions
-- ============================================================================

SELECT api.create_context('CTX-INFRA-WEB', 'Studio Web Portal', 'web_property');
SELECT api.create_context('CTX-INFRA-CLUSTER', 'Render Farm K8s', 'compute_cluster');

SELECT api.create_asset(
  'AST-INFRA-WEB', 'Web Landing Page Bundle', 'web_asset',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-INFRA-WEB')
);
SELECT api.create_asset(
  'AST-INFRA-MANIFEST', 'Cluster Helm Values', 'cluster_manifest',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-INFRA-CLUSTER')
);

SELECT api.create_task(
  'TSK-INFRA-WEB', 'Nginx Ingress Maintenance',
  p_custom_data => '{"task_functional_class": "web_maintenance"}'::jsonb,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-INFRA-WEB')
);
SELECT api.create_task(
  'TSK-INFRA-SRV', 'Worker Node Patching',
  p_custom_data => '{"task_functional_class": "server_ops"}'::jsonb,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-INFRA-CLUSTER')
);

SELECT is(
  (SELECT lens_keys FROM api.v1_contexts WHERE code = 'CTX-INFRA-WEB'),
  ARRAY['infra:web_ops']::text[],
  'web_property context routes to infra:web_ops'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_contexts WHERE code = 'CTX-INFRA-CLUSTER'),
  ARRAY['infra:cluster_ops']::text[],
  'compute_cluster context routes to infra:cluster_ops'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_assets WHERE code = 'AST-INFRA-WEB'),
  ARRAY['infra:web_ops']::text[],
  'web_asset in web_property context routes to infra:web_ops'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_assets WHERE code = 'AST-INFRA-MANIFEST'),
  ARRAY['infra:cluster_ops']::text[],
  'cluster_manifest in compute_cluster context routes to infra:cluster_ops'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-INFRA-WEB'),
  ARRAY['infra:web_ops']::text[],
  'web_maintenance task routes to infra:web_ops'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-INFRA-SRV'),
  ARRAY['infra:cluster_ops']::text[],
  'server_ops task routes to infra:cluster_ops'
);

-- Hard Isolation Negative Assertions:
SELECT is(
  (SELECT 'post_production' = ANY(lens_keys) FROM api.v1_tasks WHERE code = 'TSK-INFRA-WEB'),
  false,
  'web_maintenance NEVER leaks into post_production'
);

SELECT is(
  (SELECT 'post_production' = ANY(lens_keys) FROM api.v1_tasks WHERE code = 'TSK-INFRA-SRV'),
  false,
  'server_ops NEVER leaks into post_production'
);

SELECT is(
  (SELECT 'post_production' = ANY(lens_keys) FROM api.v1_assets WHERE code = 'AST-INFRA-WEB'),
  false,
  'web_asset NEVER leaks into post_production'
);

SELECT is(
  (SELECT 'post_production' = ANY(lens_keys) FROM api.v1_assets WHERE code = 'AST-INFRA-MANIFEST'),
  false,
  'cluster_manifest NEVER leaks into post_production'
);

SELECT is(
  (SELECT 'creative_development' = ANY(lens_keys) FROM api.v1_tasks WHERE code = 'TSK-INFRA-WEB'),
  false,
  'web_maintenance NEVER leaks into creative_development'
);

SELECT is(
  (SELECT 'shot_creation' = ANY(lens_keys) FROM api.v1_tasks WHERE code = 'TSK-INFRA-SRV'),
  false,
  'server_ops NEVER leaks into shot_creation'
);

-- Studio Ops Infrastructure Lens (Audit Finding 1 & Regression)
SELECT api.create_context('CTX-INFRA-OPS', 'Studio IT Ops', 'studio_ops_system');
SELECT api.create_task(
  'TSK-INFRA-OPS', 'Audit Studio Backup',
  p_custom_data => '{"task_functional_class": "backup_security"}'::jsonb,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-INFRA-OPS')
);

SELECT is(
  (SELECT lens_keys FROM api.v1_contexts WHERE code = 'CTX-INFRA-OPS'),
  ARRAY['infra:studio_ops']::text[],
  'studio_ops_system context has infra:studio_ops lens'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-INFRA-OPS'),
  ARRAY['infra:studio_ops']::text[],
  'backup_security task in studio_ops_system has infra:studio_ops lens'
);

SELECT is(
  (SELECT 'post_production' = ANY(lens_keys) OR 'creative_development' = ANY(lens_keys) FROM api.v1_tasks WHERE code = 'TSK-INFRA-OPS'),
  false,
  'studio ops task does NOT leak into post_production or creative_development'
);

-- ============================================================================
-- Section 3: Compositing Routing Split (Shot vs Editorial)
-- ============================================================================

SELECT api.create_task(
  'TSK-COMP-SHOT', 'Shot Nuke Comp',
  p_custom_data => '{"task_functional_class": "compositing"}'::jsonb,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-SC-SHOT')
);
SELECT api.create_task(
  'TSK-COMP-EDIT', 'Conform Online Comp',
  p_custom_data => '{"task_functional_class": "compositing"}'::jsonb,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-PP-SEQ')
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-COMP-SHOT'),
  ARRAY['shot_creation']::text[],
  'compositing task in shot context routes to shot_creation'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-COMP-EDIT'),
  ARRAY['post_production']::text[],
  'compositing task in editorial context routes to post_production'
);

SELECT is(
  (SELECT 'post_production' = ANY(lens_keys) FROM api.v1_tasks WHERE code = 'TSK-COMP-SHOT'),
  false,
  'shot compositing task does NOT contain post_production'
);

SELECT is(
  (SELECT 'shot_creation' = ANY(lens_keys) FROM api.v1_tasks WHERE code = 'TSK-COMP-EDIT'),
  false,
  'editorial compositing task does NOT contain shot_creation'
);

-- Editorial sequence nested under sequence (nearest-ancestor routing regression)
SELECT api.create_context(
  'CTX-COMP-NESTED-ED', 'Nested Editorial Cut', 'editorial_sequence',
  p_parent_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-SC-SEQ')
);

SELECT api.create_task(
  'TSK-COMP-NESTED', 'Nested Conform Comp',
  p_custom_data => '{"task_functional_class": "compositing"}'::jsonb,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-COMP-NESTED-ED')
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-COMP-NESTED'),
  ARRAY['post_production']::text[],
  'compositing task in editorial_sequence nested under sequence routes to post_production (nearest ancestor wins)'
);

-- ============================================================================
-- Section 4: Review Task Inheritance via DERIVED_FROM & PART_OF
-- ============================================================================

-- Review task derived from shot lighting task
SELECT api.create_task('TSK-REV-SHOT', 'Review Shot Lighting', p_custom_data => '{"is_review": true}'::jsonb);
SELECT api.link_entities(
  (SELECT id FROM api.v1_tasks WHERE code = 'TSK-REV-SHOT'),
  (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SC-LIGHT'),
  'DERIVED_FROM'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-REV-SHOT'),
  ARRAY['shot_creation']::text[],
  'review task inherits shot_creation from DERIVED_FROM upstream task'
);

-- Review task derived from editorial cut task
SELECT api.create_task('TSK-REV-EDIT', 'Review Conform Cut', p_custom_data => '{"is_review": true}'::jsonb);
SELECT api.link_entities(
  (SELECT id FROM api.v1_tasks WHERE code = 'TSK-REV-EDIT'),
  (SELECT id FROM api.v1_tasks WHERE code = 'TSK-PP-EDIT'),
  'DERIVED_FROM'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-REV-EDIT'),
  ARRAY['post_production']::text[],
  'review task inherits post_production from DERIVED_FROM upstream task'
);

-- Review subtask part of parent writing task
SELECT api.create_task('TSK-REV-SCRIPT', 'Review Screenplay Notes', p_custom_data => '{"is_review": true}'::jsonb);
SELECT api.link_entities(
  (SELECT id FROM api.v1_tasks WHERE code = 'TSK-REV-SCRIPT'),
  (SELECT id FROM api.v1_tasks WHERE code = 'TSK-CD-WRITE'),
  'PART_OF'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-REV-SCRIPT'),
  ARRAY['creative_development']::text[],
  'review task inherits creative_development from PART_OF parent task'
);

-- ============================================================================
-- Section 5: Document Propagation via DOCUMENTS Edge & Context Fallback
-- ============================================================================

SELECT api.create_document('Creative Brief', 'DOC-CD-BRIEF', 'spec');
SELECT api.link_entities(
  (SELECT id FROM api.v1_documents WHERE code = 'DOC-CD-BRIEF'),
  (SELECT id FROM api.v1_assets WHERE code = 'AST-CD-SCRIPT'),
  'DOCUMENTS'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_documents WHERE code = 'DOC-CD-BRIEF'),
  ARRAY['creative_development']::text[],
  'document documenting script entity propagates creative_development'
);

-- Multi-lens documenting document (Creative Dev + R&D)
SELECT api.create_document('Bridge Spec', 'DOC-MULTI-SPEC', 'spec');
SELECT api.link_entities(
  (SELECT id FROM api.v1_documents WHERE code = 'DOC-MULTI-SPEC'),
  (SELECT id FROM api.v1_assets WHERE code = 'AST-CD-SCRIPT'),
  'DOCUMENTS'
);
SELECT api.link_entities(
  (SELECT id FROM api.v1_documents WHERE code = 'DOC-MULTI-SPEC'),
  (SELECT id FROM api.v1_assets WHERE code = 'AST-RND-TOOL'),
  'DOCUMENTS'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_documents WHERE code = 'DOC-MULTI-SPEC'),
  ARRAY['creative_development', 'rnd']::text[],
  'document documenting both script and pipeline_tool propagates union of lenses'
);

-- Document with no DOCUMENTS edges falls back to context_id
SELECT api.create_document(
  'Shot Notes Doc', 'DOC-FALLBACK-CTX', 'meeting_note',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-SC-SHOT')
);

SELECT is(
  (SELECT lens_keys FROM api.v1_documents WHERE code = 'DOC-FALLBACK-CTX'),
  ARRAY['shot_creation']::text[],
  'document without DOCUMENTS relationships falls back to context_id lens'
);

-- ============================================================================
-- Section 6: R&D Multi-Membership via OUTPUT_OF / INPUT_TO
-- ============================================================================

-- Procedural generator asset inside shot
SELECT api.create_asset(
  'AST-RND-PROC', 'City Scatter Asset', 'procedural_asset',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-SC-SHOT')
);

-- Task inside shot producing the procedural asset
SELECT api.create_task(
  'TSK-SHOT-PROC', 'Procedural City Gen',
  p_custom_data => '{"task_functional_class": "lighting"}'::jsonb,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-SC-SHOT')
);

SELECT api.link_entities(
  (SELECT id FROM api.v1_assets WHERE code = 'AST-RND-PROC'),
  (SELECT id FROM api.v1_tasks WHERE code = 'TSK-SHOT-PROC'),
  'OUTPUT_OF'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-SHOT-PROC'),
  ARRAY['rnd', 'shot_creation']::text[],
  'lighting task producing procedural_asset inside shot context contains BOTH rnd and shot_creation'
);

-- ============================================================================
-- Section 7: Parallel Creative Development Independent Statuses
-- ============================================================================

SELECT api.create_asset(
  'AST-CD-CONCEPT', 'Hero Concept Art', 'concept_art',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-CD-SCENE')
);

SELECT api.create_asset(
  'AST-CD-STORY', 'Keyframe Storyboard', 'storyboard',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-CD-SCENE')
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_assets WHERE code IN ('AST-CD-SCRIPT', 'AST-CD-CONCEPT', 'AST-CD-STORY')),
  3,
  'parallel creative development assets (script, concept_art, storyboard) coexist under narrative_scene'
);

-- Transition script through draft -> in_progress -> in_review -> approved without affecting concept or storyboard
SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-CD-SCRIPT'), 'in_progress');
SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-CD-SCRIPT'), 'in_review');
SELECT api.transition_entity_status((SELECT id FROM api.v1_assets WHERE code = 'AST-CD-SCRIPT'), 'approved');

SELECT is(
  (SELECT status FROM api.v1_assets WHERE code = 'AST-CD-SCRIPT'),
  'approved',
  'script transitions to approved'
);

SELECT is(
  (SELECT array_agg(status ORDER BY code) FROM api.v1_assets WHERE code IN ('AST-CD-CONCEPT', 'AST-CD-STORY')),
  ARRAY['draft', 'draft']::text[],
  'concept_art and storyboard statuses remain draft independently'
);

SELECT * FROM finish();
ROLLBACK;
