-- migrate:up

-- 1. Expand CHECK constraints on contexts, assets, and tasks
ALTER TABLE omc_core.contexts
  DROP CONSTRAINT IF EXISTS contexts_context_type_check;

ALTER TABLE omc_core.contexts
  ADD CONSTRAINT contexts_context_type_check CHECK (
    context_type IN (
      'project', 'episode', 'sequence', 'shot', 'virtual_stage',
      'narrative_arc', 'narrative_scene', 'editorial_sequence', 'reel',
      'web_property', 'compute_cluster', 'studio_ops_system'
    )
  );

ALTER TABLE omc_core.assets
  DROP CONSTRAINT IF EXISTS assets_asset_type_check;

ALTER TABLE omc_core.assets
  ADD CONSTRAINT assets_asset_type_check CHECK (
    asset_type IN (
      'character', 'prop', 'environment', 'rig', 'lookdev', 'texture', 'groom',
      'animation_clip', 'camera_rig', 'fx_cache', 'render_output',
      'editorial_cut', 'audio_stem', 'printmaster', 'distribution_package',
      'script', 'concept_art', 'storyboard', 'animatic', 'reference_pack', 'narrative_element',
      'pipeline_tool', 'procedural_asset', 'shader_library', 'pipeline_config',
      'web_asset', 'cluster_manifest', 'infra_runbook_asset'
    )
  );

ALTER TABLE omc_core.tasks
  DROP CONSTRAINT IF EXISTS tasks_task_type_check;

ALTER TABLE omc_core.tasks
  ADD CONSTRAINT tasks_task_type_check CHECK (
    task_type IN (
      'modeling', 'rigging', 'lookdev',
      'layout', 'animation', 'mocap_cleanup', 'lighting', 'fx', 'rendering',
      'writing', 'concept_design', 'storyboarding', 'previs',
      'editorial', 'conform_finish', 'titles_graphics', 'audio_post', 'dailies_packaging', 'distribution',
      'tool_dev', 'pipeline_td', 'shader_rd', 'ci_automation',
      'web_maintenance', 'server_ops', 'backup_security',
      'compositing', 'review'
    )
  );

-- 2. Create omc_core.skos_concepts
CREATE TABLE IF NOT EXISTS omc_core.skos_concepts (
  scheme text NOT NULL CHECK (scheme IN ('asset_function', 'task_function')),
  concept_id text NOT NULL,
  broader_id text NULL,
  omc_iri text NULL,
  default_lens_key text NULL,
  ancestor_ids text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (scheme, concept_id),
  CONSTRAINT fk_skos_concepts_broader
    FOREIGN KEY (scheme, broader_id)
    REFERENCES omc_core.skos_concepts (scheme, concept_id)
    ON DELETE CASCADE
);

CREATE OR REPLACE FUNCTION omc_core.trg_materialize_skos_ancestor_ids()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_curr text;
  v_next text;
  v_ancestors text[];
  v_visited text[];
BEGIN
  v_ancestors := ARRAY[NEW.concept_id];
  v_visited := ARRAY[NEW.concept_id];
  v_curr := NEW.broader_id;

  WHILE v_curr IS NOT NULL LOOP
    IF v_curr = ANY(v_visited) THEN
      RAISE EXCEPTION 'Cycle detected in skos_concepts: scheme %, concept_id %', NEW.scheme, NEW.concept_id;
    END IF;

    v_visited := array_append(v_visited, v_curr);
    v_ancestors := array_append(v_ancestors, v_curr);

    SELECT broader_id INTO v_next
    FROM omc_core.skos_concepts
    WHERE scheme = NEW.scheme AND concept_id = v_curr;

    v_curr := v_next;
  END LOOP;

  NEW.ancestor_ids := v_ancestors;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_skos_concepts_ancestor_ids ON omc_core.skos_concepts;
CREATE TRIGGER trg_skos_concepts_ancestor_ids
  BEFORE INSERT OR UPDATE OF broader_id, concept_id
  ON omc_core.skos_concepts
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_materialize_skos_ancestor_ids();

CREATE OR REPLACE FUNCTION omc_core.trg_propagate_skos_ancestor_ids()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.broader_id IS DISTINCT FROM NEW.broader_id THEN
    UPDATE omc_core.skos_concepts
    SET broader_id = broader_id
    WHERE scheme = NEW.scheme AND broader_id = NEW.concept_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_skos_concepts_propagate ON omc_core.skos_concepts;
CREATE TRIGGER trg_skos_concepts_propagate
  AFTER UPDATE OF broader_id
  ON omc_core.skos_concepts
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_propagate_skos_ancestor_ids();

CREATE INDEX IF NOT EXISTS idx_skos_concepts_ancestor_ids
  ON omc_core.skos_concepts USING gin (ancestor_ids);

-- RLS & Grants for skos_concepts
ALTER TABLE omc_core.skos_concepts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_skos_concepts_select ON omc_core.skos_concepts;
CREATE POLICY p_skos_concepts_select ON omc_core.skos_concepts
  FOR SELECT TO studio_anon, studio_artist, studio_director, studio_admin
  USING (true);

GRANT SELECT ON omc_core.skos_concepts
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- Seed skos_concepts
INSERT INTO omc_core.skos_concepts (scheme, concept_id, broader_id, omc_iri, default_lens_key)
VALUES
  ('asset_function', 'creative_dev_asset', NULL, 'omc:CreativeWork', 'creative_development'),
  ('asset_function', 'infra_asset', NULL, 'omc:Infrastructure', NULL),
  ('asset_function', 'post_deliverable_asset', NULL, 'omc:Deliverable', 'post_production'),
  ('asset_function', 'production_asset', NULL, 'omc:Asset', 'asset_creation'),
  ('asset_function', 'rd_tool_asset', NULL, 'omc:Software', 'rnd'),
  ('asset_function', 'shot_output_asset', NULL, 'omc:Asset', 'shot_creation'),
  ('asset_function', 'animatic', 'creative_dev_asset', 'omc:AnimatedStoryboard', 'creative_development'),
  ('asset_function', 'animation_clip', 'shot_output_asset', 'omc:AnimationShot', 'shot_creation'),
  ('asset_function', 'audio_stem', 'post_deliverable_asset', 'omc:AudioComposition', 'post_production'),
  ('asset_function', 'camera_rig', 'shot_output_asset', 'omc:Camera', 'shot_creation'),
  ('asset_function', 'character', 'production_asset', 'omc:Depiction', 'asset_creation'),
  ('asset_function', 'cluster_manifest', 'infra_asset', 'lynmio:ClusterManifest', NULL),
  ('asset_function', 'concept_art', 'creative_dev_asset', 'omc:ConceptArt', 'creative_development'),
  ('asset_function', 'distribution_package', 'post_deliverable_asset', 'omc:DistributionPackage', 'post_production'),
  ('asset_function', 'editorial_cut', 'post_deliverable_asset', 'omc:EditorialSequence', 'post_production'),
  ('asset_function', 'environment', 'production_asset', 'omc:ProductionLocation', 'asset_creation'),
  ('asset_function', 'fx_cache', 'shot_output_asset', 'omc:SimulationCache', 'shot_creation'),
  ('asset_function', 'groom', 'production_asset', 'omc:CGAssembly', 'asset_creation'),
  ('asset_function', 'infra_runbook_asset', 'infra_asset', 'lynmio:InfraAsset', NULL),
  ('asset_function', 'lookdev', 'production_asset', 'omc:Material', 'asset_creation'),
  ('asset_function', 'narrative_element', 'creative_dev_asset', 'omc:NarrativeContextComponent', 'creative_development'),
  ('asset_function', 'pipeline_config', 'rd_tool_asset', 'omc:ConfigurationFile', 'rnd'),
  ('asset_function', 'pipeline_tool', 'rd_tool_asset', 'omc:Software', 'rnd'),
  ('asset_function', 'printmaster', 'post_deliverable_asset', 'omc:Printmaster', 'post_production'),
  ('asset_function', 'procedural_asset', 'rd_tool_asset', 'omc:ProceduralAsset', 'rnd'),
  ('asset_function', 'prop', 'production_asset', 'omc:ProductionProp', 'asset_creation'),
  ('asset_function', 'reference_pack', 'creative_dev_asset', 'omc:CreativeReferenceMaterial', 'creative_development'),
  ('asset_function', 'render_output', 'shot_output_asset', 'omc:ImageSequence', 'shot_creation'),
  ('asset_function', 'rig', 'production_asset', 'omc:CG_Rig', 'asset_creation'),
  ('asset_function', 'script', 'creative_dev_asset', 'omc:Script', 'creative_development'),
  ('asset_function', 'shader_library', 'rd_tool_asset', 'omc:MaterialLibrary', 'rnd'),
  ('asset_function', 'storyboard', 'creative_dev_asset', 'omc:Storyboard', 'creative_development'),
  ('asset_function', 'texture', 'production_asset', 'omc:Map', 'asset_creation'),
  ('asset_function', 'web_asset', 'infra_asset', 'lynmio:WebAsset', NULL),
  ('task_function', 'asset_creation_task', NULL, 'omc:Task', 'asset_creation'),
  ('task_function', 'creative_dev_task', NULL, 'omc:CreativeWork', 'creative_development'),
  ('task_function', 'cross_cutting_task', NULL, 'omc:Task', NULL),
  ('task_function', 'infra_ops_task', NULL, 'omc:Infrastructure', NULL),
  ('task_function', 'post_production_task', NULL, 'omc:Task', 'post_production'),
  ('task_function', 'rd_engineering_task', NULL, 'omc:Task', 'rnd'),
  ('task_function', 'shot_creation_task', NULL, 'omc:Task', 'shot_creation'),
  ('task_function', 'animation', 'shot_creation_task', 'omc:Animate', 'shot_creation'),
  ('task_function', 'audio_post', 'post_production_task', 'omc:MixAudio', 'post_production'),
  ('task_function', 'backup_security', 'infra_ops_task', 'lynmio:AuditInfrastructure', NULL),
  ('task_function', 'ci_automation', 'rd_engineering_task', 'lynmio:BuildAutomation', 'rnd'),
  ('task_function', 'compositing', 'cross_cutting_task', 'omc:Composite', NULL),
  ('task_function', 'concept_design', 'creative_dev_task', 'omc:DevelopCreativeStyle', 'creative_development'),
  ('task_function', 'conform_finish', 'post_production_task', 'omc:ConformFinish', 'post_production'),
  ('task_function', 'dailies_packaging', 'post_production_task', 'omc:CreateEditorialDalies', 'post_production'),
  ('task_function', 'distribution', 'post_production_task', 'omc:Distribute', 'post_production'),
  ('task_function', 'editorial', 'post_production_task', 'omc:Edit', 'post_production'),
  ('task_function', 'fx', 'shot_creation_task', 'omc:CreateVisualEffects', 'shot_creation'),
  ('task_function', 'layout', 'shot_creation_task', 'omc:Layout', 'shot_creation'),
  ('task_function', 'lighting', 'shot_creation_task', 'omc:Light', 'shot_creation'),
  ('task_function', 'lookdev', 'asset_creation_task', 'omc:DevelopLook', 'asset_creation'),
  ('task_function', 'mocap_cleanup', 'shot_creation_task', 'omc:ProcessCapture', 'shot_creation'),
  ('task_function', 'modeling', 'asset_creation_task', 'omc:CreateCGModel', 'asset_creation'),
  ('task_function', 'pipeline_td', 'rd_engineering_task', 'lynmio:PipelineEngineering', 'rnd'),
  ('task_function', 'previs', 'creative_dev_task', 'omc:Previsualize', 'creative_development'),
  ('task_function', 'rendering', 'shot_creation_task', 'omc:Render', 'shot_creation'),
  ('task_function', 'review', 'cross_cutting_task', 'omc:Review', NULL),
  ('task_function', 'rigging', 'asset_creation_task', 'omc:Rig', 'asset_creation'),
  ('task_function', 'server_ops', 'infra_ops_task', 'lynmio:OperateComputeCluster', NULL),
  ('task_function', 'shader_rd', 'rd_engineering_task', 'lynmio:ShaderResearch', 'rnd'),
  ('task_function', 'storyboarding', 'creative_dev_task', 'omc:Previsualize', 'creative_development'),
  ('task_function', 'titles_graphics', 'post_production_task', 'omc:CreateTitles', 'post_production'),
  ('task_function', 'tool_dev', 'rd_engineering_task', 'lynmio:DevelopPipelineTool', 'rnd'),
  ('task_function', 'web_maintenance', 'infra_ops_task', 'lynmio:MaintainWebProperty', NULL),
  ('task_function', 'writing', 'creative_dev_task', 'omc:WriteScript', 'creative_development')
ON CONFLICT (scheme, concept_id) DO UPDATE
SET broader_id = EXCLUDED.broader_id,
    omc_iri = EXCLUDED.omc_iri,
    default_lens_key = EXCLUDED.default_lens_key;

-- 3. Create omc_core.lens_definitions
CREATE TABLE IF NOT EXISTS omc_core.lens_definitions (
  lens_key text PRIMARY KEY,
  display_name text NOT NULL,
  group_kind text NOT NULL CHECK (group_kind IN ('core', 'extensible')),
  anchor_omc_class text NOT NULL,
  context_types text[] NOT NULL DEFAULT '{}',
  sort_order int NOT NULL DEFAULT 100,
  is_enabled boolean NOT NULL DEFAULT true
);

-- RLS & Grants for lens_definitions
ALTER TABLE omc_core.lens_definitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_lens_definitions_select ON omc_core.lens_definitions;
CREATE POLICY p_lens_definitions_select ON omc_core.lens_definitions
  FOR SELECT TO studio_anon, studio_artist, studio_director, studio_admin
  USING (true);

GRANT SELECT ON omc_core.lens_definitions
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- Seed lens_definitions
INSERT INTO omc_core.lens_definitions (
  lens_key, display_name, group_kind, anchor_omc_class, context_types, sort_order, is_enabled
)
VALUES
  ('creative_development', 'Creative Development', 'core', 'omc:NarrativeContext', ARRAY['narrative_arc', 'narrative_scene'], 10, true),
  ('asset_creation', 'Asset Creation', 'core', 'omc:Asset', ARRAY[]::text[], 20, true),
  ('shot_creation', 'Shot Creation', 'core', 'omc:ProductionSceneContext', ARRAY['sequence', 'shot', 'virtual_stage'], 30, true),
  ('post_production', 'Post Production', 'core', 'omc:EditorialSequenceContext', ARRAY['editorial_sequence', 'reel'], 40, true),
  ('rnd', 'R&D', 'core', 'omc:Software', ARRAY[]::text[], 50, true),
  ('infra:web_ops', 'Web Ops', 'extensible', 'lynmio:WebProperty', ARRAY['web_property'], 100, true),
  ('infra:cluster_ops', 'Cluster Ops', 'extensible', 'lynmio:ComputeCluster', ARRAY['compute_cluster'], 110, true)
ON CONFLICT (lens_key) DO UPDATE
SET display_name = EXCLUDED.display_name,
    group_kind = EXCLUDED.group_kind,
    anchor_omc_class = EXCLUDED.anchor_omc_class,
    context_types = EXCLUDED.context_types,
    sort_order = EXCLUDED.sort_order,
    is_enabled = EXCLUDED.is_enabled;

-- migrate:down

DROP TABLE IF EXISTS omc_core.lens_definitions CASCADE;
DROP TABLE IF EXISTS omc_core.skos_concepts CASCADE;
DROP FUNCTION IF EXISTS omc_core.trg_materialize_skos_ancestor_ids() CASCADE;
DROP FUNCTION IF EXISTS omc_core.trg_propagate_skos_ancestor_ids() CASCADE;

ALTER TABLE omc_core.contexts
  DROP CONSTRAINT IF EXISTS contexts_context_type_check;

ALTER TABLE omc_core.contexts
  ADD CONSTRAINT contexts_context_type_check CHECK (
    context_type IN ('project', 'episode', 'sequence', 'shot', 'virtual_stage')
  );

ALTER TABLE omc_core.assets
  DROP CONSTRAINT IF EXISTS assets_asset_type_check;

ALTER TABLE omc_core.assets
  ADD CONSTRAINT assets_asset_type_check CHECK (
    asset_type IN (
      'character', 'prop', 'environment', 'rig', 'lookdev', 'texture', 'groom',
      'animation_clip', 'camera_rig', 'fx_cache', 'render_output',
      'audio_stem', 'distribution_package'
    )
  );

ALTER TABLE omc_core.tasks
  DROP CONSTRAINT IF EXISTS tasks_task_type_check;

ALTER TABLE omc_core.tasks
  ADD CONSTRAINT tasks_task_type_check CHECK (
    task_type IN (
      'modeling', 'rigging', 'lookdev', 'layout', 'animation', 'mocap_cleanup',
      'lighting', 'fx', 'rendering', 'compositing', 'review', 'distribution'
    )
  );
