-- migrate:up
-- Phase 2: omc_meta, workflow, and app schemas + SKOS concept registry + validation schemas + WS-HumanTask 1.1 transition rules

CREATE SCHEMA IF NOT EXISTS omc_meta;
CREATE SCHEMA IF NOT EXISTS workflow;
CREATE SCHEMA IF NOT EXISTS app;

-- 1. omc_meta.skos_concepts (docs/standards/naming-conventions.md §6.1)
CREATE TABLE IF NOT EXISTS omc_meta.skos_concepts (
  concept_iri text PRIMARY KEY,
  scheme_iri text NOT NULL,
  exact_match_iri text,
  notation text,
  curie text,
  pref_label text NOT NULL,
  CONSTRAINT uq_skos_scheme_concept UNIQUE (scheme_iri, concept_iri)
);

CREATE INDEX IF NOT EXISTS idx_skos_concepts_scheme_iri
  ON omc_meta.skos_concepts (scheme_iri);

-- 2. omc_meta.validation_schemas (Draft 2020-12 JSON Schema registry)
CREATE TABLE IF NOT EXISTS omc_meta.validation_schemas (
  entity_type text NOT NULL,
  jsonld_context_iri text NOT NULL,
  schema_json jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, jsonld_context_iri),
  CONSTRAINT chk_validation_schema_valid CHECK (
    public.jsonschema_is_valid(schema_json::json)
  )
);

-- 3. workflow.task_transition_rules (docs/standards/naming-conventions.md §6.2)
-- Strictly inside workflow schema; NO ui_placement, group, actionScope, scope, or is_human_ui_visible.
CREATE TABLE IF NOT EXISTS workflow.task_transition_rules (
  from_status_scheme_iri text NOT NULL DEFAULT 'https://lynmio.com/ontology/TaskStatusScheme'
    CHECK (from_status_scheme_iri = 'https://lynmio.com/ontology/TaskStatusScheme'),
  from_status_iri text NOT NULL,
  to_status_scheme_iri text NOT NULL DEFAULT 'https://lynmio.com/ontology/TaskStatusScheme'
    CHECK (to_status_scheme_iri = 'https://lynmio.com/ontology/TaskStatusScheme'),
  to_status_iri text NOT NULL,
  operation_code text NOT NULL,
  actor_kind text NOT NULL CHECK (actor_kind IN ('human', 'system')),
  requires_skipable boolean NOT NULL DEFAULT false,
  PRIMARY KEY (from_status_iri, operation_code, actor_kind),
  CONSTRAINT fk_ttr_from_status FOREIGN KEY (from_status_scheme_iri, from_status_iri)
    REFERENCES omc_meta.skos_concepts (scheme_iri, concept_iri),
  CONSTRAINT fk_ttr_to_status FOREIGN KEY (to_status_scheme_iri, to_status_iri)
    REFERENCES omc_meta.skos_concepts (scheme_iri, concept_iri)
);

-- Seed all 94 canonical Full-IRI SKOS concepts from ontology/generated/skos-concepts.json
INSERT INTO omc_meta.skos_concepts (concept_iri, scheme_iri, exact_match_iri, notation, curie, pref_label)
VALUES
  ('https://lynmio.com/ontology/fc_animated_storyboard', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'artwork.animatedStoryboard', 'lynmio:fc_animated_storyboard', 'Animated Storyboard'),
  ('https://lynmio.com/ontology/fc_concept_art', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'artwork.conceptArt', 'lynmio:fc_concept_art', 'Concept Art'),
  ('https://lynmio.com/ontology/fc_storyboard', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'artwork.storyboard', 'lynmio:fc_storyboard', 'Storyboard'),
  ('https://lynmio.com/ontology/fc_artwork', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'artwork', 'lynmio:fc_artwork', 'Artwork'),
  ('https://lynmio.com/ontology/fc_audio_mix', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'audio.mix', 'lynmio:fc_audio_mix', 'Audio Mix'),
  ('https://lynmio.com/ontology/fc_audio_track', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'audio.track', 'lynmio:fc_audio_track', 'Audio Track'),
  ('https://lynmio.com/ontology/fc_capture', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'capture', 'lynmio:fc_capture', 'Capture'),
  ('https://lynmio.com/ontology/fc_cg_model', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'cgModel', 'lynmio:fc_cg_model', 'CG Model'),
  ('https://lynmio.com/ontology/fc_cg_point_cloud', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'cgPointCloud', 'lynmio:fc_cg_point_cloud', 'CG Point Cloud'),
  ('https://lynmio.com/ontology/fc_cg_rig', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'cgRig', 'lynmio:fc_cg_rig', 'CG Rig'),
  ('https://lynmio.com/ontology/fc_cg_volume', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'cgVolume', 'lynmio:fc_cg_volume', 'CG Volume'),
  ('https://lynmio.com/ontology/fc_color_cdl', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'color.cdl', 'lynmio:fc_color_cdl', 'Color CDL'),
  ('https://lynmio.com/ontology/fc_color_lut', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'color.lut', 'lynmio:fc_color_lut', 'Color LUT'),
  ('https://lynmio.com/ontology/fc_costume', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'costume', 'lynmio:fc_costume', 'Costume'),
  ('https://lynmio.com/ontology/fc_creative_reference_material', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'creativeReferenceMaterial', 'lynmio:fc_creative_reference_material', 'Creative Reference Material'),
  ('https://lynmio.com/ontology/fc_map', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'map', 'lynmio:fc_map', 'Map'),
  ('https://lynmio.com/ontology/fc_shader', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'material.shader', 'lynmio:fc_shader', 'Shader'),
  ('https://lynmio.com/ontology/fc_material', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'material', 'lynmio:fc_material', 'Material'),
  ('https://lynmio.com/ontology/fc_production_character', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'productionCharacter', 'lynmio:fc_production_character', 'Production Character'),
  ('https://lynmio.com/ontology/fc_production_prop', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'productionProp', 'lynmio:fc_production_prop', 'Production Prop'),
  ('https://lynmio.com/ontology/fc_production_set_dressing', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'productionSetDressing', 'lynmio:fc_production_set_dressing', 'Production Set Dressing'),
  ('https://lynmio.com/ontology/fc_proxy', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'proxy', 'lynmio:fc_proxy', 'Proxy'),
  ('https://lynmio.com/ontology/fc_script', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'script', 'lynmio:fc_script', 'Script'),
  ('https://lynmio.com/ontology/fc_animation_shot', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'shot.animation', 'lynmio:fc_animation_shot', 'Animation Shot'),
  ('https://lynmio.com/ontology/fc_editorial_shot', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'shot.editorial', 'lynmio:fc_editorial_shot', 'Editorial Shot'),
  ('https://lynmio.com/ontology/fc_vfx_shot', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'shot.vfx', 'lynmio:fc_vfx_shot', 'VFX Shot'),
  ('https://lynmio.com/ontology/fc_shot', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'shot', 'lynmio:fc_shot', 'Shot'),
  ('https://lynmio.com/ontology/fc_technical_reference_material', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'technicalReferenceMaterial', 'lynmio:fc_technical_reference_material', 'Technical Reference Material'),
  ('https://lynmio.com/ontology/fc_udim_tile', 'https://lynmio.com/ontology/AssetFunctionalClassScheme', NULL, 'udimTile', 'lynmio:fc_udim_tile', 'UDIM Tile'),
  ('https://lynmio.com/ontology/sc_asset_group', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'assetGroup', 'lynmio:sc_asset_group', 'Asset Group'),
  ('https://lynmio.com/ontology/sc_digital_audio', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'digital.audio', 'lynmio:sc_digital_audio', 'Digital Audio'),
  ('https://lynmio.com/ontology/sc_digital_audio_visual', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'digital.audioVisual', 'lynmio:sc_digital_audio_visual', 'Digital Audio-Visual'),
  ('https://lynmio.com/ontology/sc_digital_data', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'digital.data', 'lynmio:sc_digital_data', 'Digital Data'),
  ('https://lynmio.com/ontology/sc_digital_document', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'digital.document', 'lynmio:sc_digital_document', 'Digital Document'),
  ('https://lynmio.com/ontology/sc_digital_image', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'digital.image', 'lynmio:sc_digital_image', 'Digital Image'),
  ('https://lynmio.com/ontology/sc_digital_image_sequence', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'digital.imageSequence', 'lynmio:sc_digital_image_sequence', 'Digital Image Sequence'),
  ('https://lynmio.com/ontology/sc_digital_moving_image', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'digital.movingImage', 'lynmio:sc_digital_moving_image', 'Digital Moving Image'),
  ('https://lynmio.com/ontology/sc_digital_point_cloud', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'digital.pointCloud', 'lynmio:sc_digital_point_cloud', 'Digital Point Cloud'),
  ('https://lynmio.com/ontology/sc_digital_procedural', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'digital.procedural', 'lynmio:sc_digital_procedural', 'Digital Procedural'),
  ('https://lynmio.com/ontology/sc_digital_structured_document', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'digital.structuredDocument', 'lynmio:sc_digital_structured_document', 'Digital Structured Document'),
  ('https://lynmio.com/ontology/sc_digital_volume', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'digital.volume', 'lynmio:sc_digital_volume', 'Digital Volume'),
  ('https://lynmio.com/ontology/sc_geometry', 'https://lynmio.com/ontology/AssetStructuralClassScheme', NULL, 'geometry', 'lynmio:sc_geometry', 'Geometry'),
  ('https://lynmio.com/ontology/concept_context', 'https://lynmio.com/ontology/ContextTypeScheme', NULL, 'concept', 'lynmio:concept_context', 'Concept Context'),
  ('https://lynmio.com/ontology/narrative_scene_context', 'https://lynmio.com/ontology/ContextTypeScheme', NULL, 'narrative.scene', 'lynmio:narrative_scene_context', 'Narrative Scene Context'),
  ('https://lynmio.com/ontology/narrative_context', 'https://lynmio.com/ontology/ContextTypeScheme', NULL, 'narrative', 'lynmio:narrative_context', 'Narrative Context'),
  ('https://lynmio.com/ontology/editorial_sequence_context', 'https://lynmio.com/ontology/ContextTypeScheme', NULL, 'production.editorialSequence', 'lynmio:editorial_sequence_context', 'Editorial Sequence Context'),
  ('https://lynmio.com/ontology/production_scene_context', 'https://lynmio.com/ontology/ContextTypeScheme', NULL, 'production.scene', 'lynmio:production_scene_context', 'Production Scene Context'),
  ('https://lynmio.com/ontology/production_context', 'https://lynmio.com/ontology/ContextTypeScheme', NULL, 'production', 'lynmio:production_context', 'Production Context'),
  ('https://lynmio.com/ontology/shoot_day_context', 'https://lynmio.com/ontology/ContextTypeScheme', NULL, 'shootDay', 'lynmio:shoot_day_context', 'Shoot Day Context'),
  ('https://lynmio.com/ontology/a2a_agent', 'https://lynmio.com/ontology/ServiceTaskImplementationScheme', NULL, 'a2a_agent', 'lynmio:a2a_agent', 'A2A Agent Task'),
  ('https://lynmio.com/ontology/ai_agent', 'https://lynmio.com/ontology/ServiceTaskImplementationScheme', NULL, 'ai_agent', 'lynmio:ai_agent', 'AI Agent Task'),
  ('https://lynmio.com/ontology/case', 'https://lynmio.com/ontology/ServiceTaskImplementationScheme', NULL, 'case', 'lynmio:case', 'Case Task'),
  ('https://lynmio.com/ontology/dmn_decision', 'https://lynmio.com/ontology/ServiceTaskImplementationScheme', NULL, 'dmn_decision', 'lynmio:dmn_decision', 'DMN / Decision Task'),
  ('https://lynmio.com/ontology/external_worker', 'https://lynmio.com/ontology/ServiceTaskImplementationScheme', NULL, 'external_worker', 'lynmio:external_worker', 'External Worker Task'),
  ('https://lynmio.com/ontology/http', 'https://lynmio.com/ontology/ServiceTaskImplementationScheme', NULL, 'http', 'lynmio:http', 'HTTP Task'),
  ('https://lynmio.com/ontology/mail', 'https://lynmio.com/ontology/ServiceTaskImplementationScheme', NULL, 'mail', 'lynmio:mail', 'Mail Task'),
  ('https://lynmio.com/ontology/rag_vector', 'https://lynmio.com/ontology/ServiceTaskImplementationScheme', NULL, 'rag_vector', 'lynmio:rag_vector', 'RAG / Vector DB Task'),
  ('https://lynmio.com/ontology/send_event', 'https://lynmio.com/ontology/ServiceTaskImplementationScheme', NULL, 'send_event', 'lynmio:send_event', 'Send Event Task'),
  ('https://lynmio.com/ontology/shell', 'https://lynmio.com/ontology/ServiceTaskImplementationScheme', NULL, 'shell', 'lynmio:shell', 'Shell Task'),
  ('https://lynmio.com/ontology/capture_technical_reference_material', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'capture_technical_reference_material', 'lynmio:capture_technical_reference_material', 'Capture Technical Reference Material'),
  ('https://lynmio.com/ontology/conform_finish', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'conform_finish', 'lynmio:conform_finish', 'Conform & Finish'),
  ('https://lynmio.com/ontology/create_editorial_dailies', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'create_editorial_dailies', 'lynmio:create_editorial_dailies', 'Create Editorial Dailies'),
  ('https://lynmio.com/ontology/create_set', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'create_set', 'lynmio:create_set', 'Create Set'),
  ('https://lynmio.com/ontology/create_titles', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'create_titles', 'lynmio:create_titles', 'Create Titles'),
  ('https://lynmio.com/ontology/create_visual_effects', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'create_visual_effects', 'lynmio:create_visual_effects', 'Create Visual Effects'),
  ('https://lynmio.com/ontology/develop_creative_style', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'develop_creative_style', 'lynmio:develop_creative_style', 'Develop Creative Style'),
  ('https://lynmio.com/ontology/distribute', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'distribute', 'lynmio:distribute', 'Distribute'),
  ('https://lynmio.com/ontology/edit', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'edit', 'lynmio:edit', 'Edit'),
  ('https://lynmio.com/ontology/maintain_continuity', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'maintain_continuity', 'lynmio:maintain_continuity', 'Maintain Continuity'),
  ('https://lynmio.com/ontology/perform_scene', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'perform_scene', 'lynmio:perform_scene', 'Perform Scene'),
  ('https://lynmio.com/ontology/previsualize', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'previsualize', 'lynmio:previsualize', 'Previsualize'),
  ('https://lynmio.com/ontology/shoot', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'shoot', 'lynmio:shoot', 'Shoot'),
  ('https://lynmio.com/ontology/write_script', 'https://lynmio.com/ontology/TaskFunctionalClassScheme', NULL, 'write_script', 'lynmio:write_script', 'Write Script'),
  ('https://lynmio.com/ontology/task_status_completed', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'completed', 'lynmio:task_status_completed', 'Completed'),
  ('https://lynmio.com/ontology/task_status_created', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'created', 'lynmio:task_status_created', 'Created'),
  ('https://lynmio.com/ontology/task_status_error', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'error', 'lynmio:task_status_error', 'Error'),
  ('https://lynmio.com/ontology/task_status_exited', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'exited', 'lynmio:task_status_exited', 'Exited'),
  ('https://lynmio.com/ontology/task_status_failed', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'failed', 'lynmio:task_status_failed', 'Failed'),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'in_progress', 'lynmio:task_status_in_progress', 'In Progress'),
  ('https://lynmio.com/ontology/task_status_obsolete', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'obsolete', 'lynmio:task_status_obsolete', 'Obsolete'),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'ready', 'lynmio:task_status_ready', 'Ready'),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'reserved', 'lynmio:task_status_reserved', 'Reserved'),
  ('https://lynmio.com/ontology/task_status_suspended_in_progress', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'suspended_in_progress', 'lynmio:task_status_suspended_in_progress', 'Suspended (In Progress)'),
  ('https://lynmio.com/ontology/task_status_suspended_ready', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'suspended_ready', 'lynmio:task_status_suspended_ready', 'Suspended (Ready)'),
  ('https://lynmio.com/ontology/task_status_suspended_reserved', 'https://lynmio.com/ontology/TaskStatusScheme', NULL, 'suspended_reserved', 'lynmio:task_status_suspended_reserved', 'Suspended (Reserved)'),
  ('https://lynmio.com/ontology/abstract_task', 'https://lynmio.com/ontology/TaskTypeScheme', NULL, 'abstract_task', 'lynmio:abstract_task', 'Abstract Task'),
  ('https://lynmio.com/ontology/business_rule_task', 'https://lynmio.com/ontology/TaskTypeScheme', NULL, 'business_rule_task', 'lynmio:business_rule_task', 'Business Rule Task'),
  ('https://lynmio.com/ontology/manual_task', 'https://lynmio.com/ontology/TaskTypeScheme', NULL, 'manual_task', 'lynmio:manual_task', 'Manual Task'),
  ('https://lynmio.com/ontology/milestone', 'https://lynmio.com/ontology/TaskTypeScheme', NULL, 'milestone', 'lynmio:milestone', 'Milestone'),
  ('https://lynmio.com/ontology/receive_task', 'https://lynmio.com/ontology/TaskTypeScheme', NULL, 'receive_task', 'lynmio:receive_task', 'Receive Task'),
  ('https://lynmio.com/ontology/script_task', 'https://lynmio.com/ontology/TaskTypeScheme', NULL, 'script_task', 'lynmio:script_task', 'Script Task'),
  ('https://lynmio.com/ontology/send_task', 'https://lynmio.com/ontology/TaskTypeScheme', NULL, 'send_task', 'lynmio:send_task', 'Send Task'),
  ('https://lynmio.com/ontology/service_task', 'https://lynmio.com/ontology/TaskTypeScheme', NULL, 'service_task', 'lynmio:service_task', 'Service Task'),
  ('https://lynmio.com/ontology/user_task', 'https://lynmio.com/ontology/TaskTypeScheme', NULL, 'user_task', 'lynmio:user_task', 'User Task')
ON CONFLICT (concept_iri) DO UPDATE SET
  scheme_iri = EXCLUDED.scheme_iri,
  notation = EXCLUDED.notation,
  curie = EXCLUDED.curie,
  pref_label = EXCLUDED.pref_label;

-- Seed canonical WS-HumanTask 1.1 transition rules (canonical names: exit, error, suspend, suspend_until, approve_review, reject_review)
INSERT INTO workflow.task_transition_rules (from_status_iri, to_status_iri, operation_code, actor_kind, requires_skipable)
VALUES
  -- Initial -> Active
  ('https://lynmio.com/ontology/task_status_created', 'https://lynmio.com/ontology/task_status_ready', 'activate', 'system', false),
  ('https://lynmio.com/ontology/task_status_created', 'https://lynmio.com/ontology/task_status_reserved', 'nominate', 'human', false),
  ('https://lynmio.com/ontology/task_status_created', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false),
  ('https://lynmio.com/ontology/task_status_created', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false),

  -- Ready
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_reserved', 'claim', 'human', false),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_in_progress', 'start', 'human', false),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_suspended_ready', 'suspend', 'human', false),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_suspended_ready', 'suspend_until', 'human', false),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_obsolete', 'skip', 'human', true),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false),
  ('https://lynmio.com/ontology/task_status_ready', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false),

  -- Reserved
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_in_progress', 'start', 'human', false),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_ready', 'release', 'human', false),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_reserved', 'delegate', 'human', false),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_ready', 'forward', 'human', false),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_suspended_reserved', 'suspend', 'human', false),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_suspended_reserved', 'suspend_until', 'human', false),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_obsolete', 'skip', 'human', true),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false),
  ('https://lynmio.com/ontology/task_status_reserved', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false),

  -- In Progress
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_reserved', 'stop', 'human', false),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_ready', 'release', 'human', false),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_reserved', 'delegate', 'human', false),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_suspended_in_progress', 'suspend', 'human', false),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_suspended_in_progress', 'suspend_until', 'human', false),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_completed', 'complete', 'human', false),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_completed', 'approve_review', 'human', false),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_failed', 'reject_review', 'human', false),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_failed', 'fail', 'human', false),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_obsolete', 'skip', 'human', true),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false),
  ('https://lynmio.com/ontology/task_status_in_progress', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false),

  -- Suspended -> Active
  ('https://lynmio.com/ontology/task_status_suspended_ready', 'https://lynmio.com/ontology/task_status_ready', 'resume', 'human', false),
  ('https://lynmio.com/ontology/task_status_suspended_ready', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false),
  ('https://lynmio.com/ontology/task_status_suspended_ready', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false),

  ('https://lynmio.com/ontology/task_status_suspended_reserved', 'https://lynmio.com/ontology/task_status_reserved', 'resume', 'human', false),
  ('https://lynmio.com/ontology/task_status_suspended_reserved', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false),
  ('https://lynmio.com/ontology/task_status_suspended_reserved', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false),

  ('https://lynmio.com/ontology/task_status_suspended_in_progress', 'https://lynmio.com/ontology/task_status_in_progress', 'resume', 'human', false),
  ('https://lynmio.com/ontology/task_status_suspended_in_progress', 'https://lynmio.com/ontology/task_status_exited', 'exit', 'system', false),
  ('https://lynmio.com/ontology/task_status_suspended_in_progress', 'https://lynmio.com/ontology/task_status_error', 'error', 'system', false)
ON CONFLICT (from_status_iri, operation_code, actor_kind) DO UPDATE SET
  to_status_iri = EXCLUDED.to_status_iri,
  requires_skipable = EXCLUDED.requires_skipable;

-- Least-privilege grants
REVOKE ALL ON SCHEMA omc_meta, workflow, app FROM PUBLIC;
GRANT USAGE ON SCHEMA omc_meta, workflow, app TO studio_anon, studio_artist, studio_director, studio_admin;

REVOKE ALL ON ALL TABLES IN SCHEMA omc_meta, workflow FROM PUBLIC, studio_anon, studio_artist, studio_director, studio_admin;
GRANT SELECT ON omc_meta.skos_concepts, omc_meta.validation_schemas TO studio_anon, studio_artist, studio_director, studio_admin;
GRANT SELECT ON workflow.task_transition_rules TO studio_artist, studio_director, studio_admin;
GRANT INSERT, UPDATE, DELETE ON omc_meta.skos_concepts, omc_meta.validation_schemas, workflow.task_transition_rules TO studio_admin;
