BEGIN;
SELECT plan(44);

-- Seed test participants
INSERT INTO omc_core.entities (id, entity_kind, code, name, created_by)
VALUES
  ('33333333-3333-4333-8333-333333333301', 'participant', 'PRT-LENS-ADMIN', 'Lens Admin', 'admin-1'),
  ('33333333-3333-4333-8333-333333333302', 'participant', 'PRT-LENS-ART', 'Lens Artist', 'admin-1');

INSERT INTO omc_core.participants (entity_id, entity_kind, oidc_sub, role_tier)
VALUES
  ('33333333-3333-4333-8333-333333333301', 'participant', 'lens-admin', 'studio_admin'),
  ('33333333-3333-4333-8333-333333333302', 'participant', 'lens-artist', 'studio_artist');

-- Seed entities requiring direct omc_core access (as superuser)
INSERT INTO omc_core.entities (id, entity_kind, code, name, created_by, custom_data)
VALUES
  ('55555555-5555-4555-8555-555555555501', 'task', 'TSK-RND-SVC', 'Nightly Build Service', 'admin-1', '{"task_functional_class": "ci_automation"}'::jsonb);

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
SELECT api.create_context('CTX-CD-SCENE', 'Opening Scene', '', NULL, '{"hasContextType": "https://lynmio.com/ontology/narrative_scene"}'::jsonb);
SELECT api.create_asset(
  'AST-CD-SCRIPT', 'Draft Script', '', NULL,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-CD-SCENE'),
  p_extra_properties => '{"hasAssetFunctionalClass": "https://lynmio.com/ontology/fc_script"}'::jsonb,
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
SELECT api.create_context('CTX-AC-PROJ', 'Asset Library Project', '', NULL, '{"hasContextType": "https://lynmio.com/ontology/project"}'::jsonb);
SELECT api.create_asset(
  'AST-AC-CHAR', 'Hero Character Rig', '', NULL,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-AC-PROJ'),
  p_extra_properties => '{"hasAssetFunctionalClass": "https://lynmio.com/ontology/fc_production_character"}'::jsonb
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
SELECT api.create_context('CTX-SC-SHOT', 'Shot 010', '', NULL, '{"hasContextType": "https://lynmio.com/ontology/shot"}'::jsonb);
SELECT api.create_asset(
  'AST-SC-PLATE', 'Render Beauty Pass', '', NULL,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-SC-SHOT'),
  p_extra_properties => '{"hasAssetFunctionalClass": "https://lynmio.com/ontology/fc_render_output"}'::jsonb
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

-- Post Production (editorial_sequence, editorial_cut, editorial)
SELECT api.create_context('CTX-PP-SEQ', 'Reel 1 Conformed Cut', '', NULL, '{"hasContextType": "https://lynmio.com/ontology/editorial_sequence"}'::jsonb);
SELECT api.create_asset(
  'AST-PP-CUT', 'Picture Lock Cut', '', NULL,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-PP-SEQ'),
  p_extra_properties => '{"hasAssetFunctionalClass": "https://lynmio.com/ontology/fc_post_editorial_cut"}'::jsonb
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

-- R&D (pipeline_tool, tool_dev, service_task)
SELECT api.create_asset('AST-RND-TOOL', 'Publish TD Tool', '', NULL, NULL, 'omc:Asset', '{"hasAssetFunctionalClass": "https://lynmio.com/ontology/fc_rd_tool"}'::jsonb);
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

SELECT api.create_context('CTX-INFRA-WEB', 'Studio Web Portal', '', NULL, '{"hasContextType": "https://lynmio.com/ontology/web_property"}'::jsonb);
SELECT api.create_context('CTX-INFRA-CLUSTER', 'Render Farm K8s', '', NULL, '{"hasContextType": "https://lynmio.com/ontology/compute_cluster"}'::jsonb);

SELECT api.create_asset(
  'AST-INFRA-WEB', 'Web Landing Page Bundle', '', NULL,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-INFRA-WEB'),
  p_extra_properties => '{"hasAssetFunctionalClass": "https://lynmio.com/ontology/fc_infra_web_asset"}'::jsonb
);
SELECT api.create_asset(
  'AST-INFRA-MANIFEST', 'Cluster Helm Values', '', NULL,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-INFRA-CLUSTER'),
  p_extra_properties => '{"hasAssetFunctionalClass": "https://lynmio.com/ontology/fc_infra_cluster_manifest"}'::jsonb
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
SELECT api.create_context('CTX-INFRA-OPS', 'Studio IT Ops', '', NULL, '{"hasContextType": "https://lynmio.com/ontology/studio_ops_system"}'::jsonb);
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
  'CTX-COMP-NESTED-ED', 'Nested Editorial Cut', '',
  p_parent_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-SC-SEQ'),
  p_extra_properties => '{"hasContextType": "https://lynmio.com/ontology/editorial_sequence"}'::jsonb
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
  'https://movielabs.com/omc/rdf/schema/v2.8#isDerivationOf'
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
  'https://movielabs.com/omc/rdf/schema/v2.8#isDerivationOf'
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
  'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-REV-SCRIPT'),
  ARRAY['creative_development']::text[],
  'review task inherits creative_development from PART_OF parent task'
);

-- ============================================================================
-- Section 5: Document Propagation via DOCUMENTS Edge & Context Fallback
-- ============================================================================

SELECT api.create_document('Creative Brief', 'DOC-CD-BRIEF');
SELECT api.link_entities(
  (SELECT id FROM api.v1_documents WHERE code = 'DOC-CD-BRIEF'),
  (SELECT id FROM api.v1_assets WHERE code = 'AST-CD-SCRIPT'),
  'http://purl.org/dc/terms/subject'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_documents WHERE code = 'DOC-CD-BRIEF'),
  ARRAY['creative_development']::text[],
  'document documenting script entity propagates creative_development'
);

-- Multi-lens documenting document (Creative Dev + R&D)
SELECT api.create_document('Bridge Spec', 'DOC-MULTI-SPEC');
SELECT api.link_entities(
  (SELECT id FROM api.v1_documents WHERE code = 'DOC-MULTI-SPEC'),
  (SELECT id FROM api.v1_assets WHERE code = 'AST-CD-SCRIPT'),
  'http://purl.org/dc/terms/subject'
);
SELECT api.link_entities(
  (SELECT id FROM api.v1_documents WHERE code = 'DOC-MULTI-SPEC'),
  (SELECT id FROM api.v1_assets WHERE code = 'AST-RND-TOOL'),
  'http://purl.org/dc/terms/subject'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_documents WHERE code = 'DOC-MULTI-SPEC'),
  ARRAY['creative_development', 'rnd']::text[],
  'document documenting both script and pipeline_tool propagates union of lenses'
);

-- Document with no DOCUMENTS edges falls back to context_id
SELECT api.create_document(
  'Shot Notes Doc', 'DOC-FALLBACK-CTX',
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-SC-SHOT')
);

SELECT is(
  (SELECT lens_keys FROM api.v1_documents WHERE code = 'DOC-FALLBACK-CTX'),
  ARRAY['shot_creation']::text[],
  'document without dcterms:subject relationships falls back to hasContext lens'
);

-- ============================================================================
-- Section 6: R&D Multi-Membership via prov:wasGeneratedBy
-- ============================================================================

-- Procedural generator asset inside shot
SELECT api.create_asset(
  'AST-RND-PROC', 'City Scatter Asset', '', NULL,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-SC-SHOT'),
  p_extra_properties => '{"hasAssetFunctionalClass": "https://lynmio.com/ontology/fc_rd_procedural_asset"}'::jsonb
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
  'http://www.w3.org/ns/prov#wasGeneratedBy'
);

SELECT is(
  (SELECT lens_keys FROM api.v1_tasks WHERE code = 'TSK-SHOT-PROC'),
  ARRAY['rnd', 'shot_creation']::text[],
  'lighting task producing procedural_asset inside shot context contains BOTH rnd and shot_creation'
);

-- ============================================================================
-- Section 7: Parallel Creative Development Coexistence
-- ============================================================================

SELECT api.create_asset(
  'AST-CD-CONCEPT', 'Hero Concept Art', '', NULL,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-CD-SCENE'),
  p_extra_properties => '{"hasAssetFunctionalClass": "https://lynmio.com/ontology/fc_concept_art"}'::jsonb
);

SELECT api.create_asset(
  'AST-CD-STORY', 'Keyframe Storyboard', '', NULL,
  p_context_id => (SELECT id FROM api.v1_contexts WHERE code = 'CTX-CD-SCENE'),
  p_extra_properties => '{"hasAssetFunctionalClass": "https://lynmio.com/ontology/fc_storyboard"}'::jsonb
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_assets WHERE code IN ('AST-CD-SCRIPT', 'AST-CD-CONCEPT', 'AST-CD-STORY')),
  3,
  'parallel creative development assets (script, concept_art, storyboard) coexist under narrative_scene'
);

SELECT * FROM finish();
ROLLBACK;
