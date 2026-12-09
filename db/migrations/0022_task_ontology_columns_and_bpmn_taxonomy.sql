-- migrate:up

-- ----------------------------------------------------------------------------
-- 1. Tasks Table Schema Migration
-- ----------------------------------------------------------------------------

-- Rename legacy column names to ontology SSOT
ALTER TABLE omc_core.tasks RENAME COLUMN task_type TO task_functional_class;
ALTER TABLE omc_core.tasks RENAME COLUMN task_kind TO task_structural_class;

-- Drop legacy check constraints
ALTER TABLE omc_core.tasks DROP CONSTRAINT IF EXISTS tasks_task_type_check;
ALTER TABLE omc_core.tasks DROP CONSTRAINT IF EXISTS chk_tasks_task_kind;

-- Update column default and add service_connector_type BEFORE running UPDATE
-- so ALTER TABLE does not collide with pending deferred trigger events (SQLSTATE 55006)
ALTER TABLE omc_core.tasks ALTER COLUMN task_structural_class SET DEFAULT 'abstract_task';

-- Add service_connector_type column
ALTER TABLE omc_core.tasks ADD COLUMN IF NOT EXISTS service_connector_type text NULL;

-- Column-level GRANT SELECT on service_connector_type
GRANT SELECT (service_connector_type) ON omc_core.tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- Replace trg_validate_custom_attrs() BEFORE UPDATE so deferred trigger flush
-- references NEW.task_functional_class instead of the renamed NEW.task_type
CREATE OR REPLACE FUNCTION omc_core.trg_validate_custom_attrs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = omc_core, public, pg_temp
AS $$
DECLARE
  v_entity_id uuid;
  v_entity_kind text;
  v_custom_attrs jsonb;
  v_subtype text;
BEGIN
  IF TG_TABLE_NAME = 'entities' THEN
    v_entity_id := NEW.id;
    SELECT e.entity_kind, e.custom_attrs
      INTO v_entity_kind, v_custom_attrs
    FROM omc_core.entities e
    WHERE e.id = v_entity_id;
  ELSE
    v_entity_id := NEW.entity_id;
    SELECT e.entity_kind, e.custom_attrs
      INTO v_entity_kind, v_custom_attrs
    FROM omc_core.entities e
    WHERE e.id = v_entity_id;
  END IF;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'assets' THEN
    v_subtype := NEW.asset_type;
  ELSIF TG_TABLE_NAME = 'tasks' THEN
    v_subtype := NEW.task_functional_class;
  ELSIF TG_TABLE_NAME = 'contexts' THEN
    v_subtype := NEW.context_type;
  ELSIF TG_TABLE_NAME = 'participants' THEN
    v_subtype := NEW.participant_type;
  ELSIF TG_TABLE_NAME = 'distribution_channels' THEN
    v_subtype := NEW.channel_type;
  ELSE
    IF v_entity_kind = 'asset' THEN
      SELECT a.asset_type INTO v_subtype FROM omc_core.assets a WHERE a.entity_id = v_entity_id;
    ELSIF v_entity_kind = 'task' THEN
      SELECT t.task_functional_class INTO v_subtype FROM omc_core.tasks t WHERE t.entity_id = v_entity_id;
    ELSIF v_entity_kind = 'context' THEN
      SELECT c.context_type INTO v_subtype FROM omc_core.contexts c WHERE c.entity_id = v_entity_id;
    ELSIF v_entity_kind = 'participant' THEN
      SELECT p.participant_type INTO v_subtype FROM omc_core.participants p WHERE p.entity_id = v_entity_id;
    ELSIF v_entity_kind = 'distribution_channel' THEN
      SELECT d.channel_type INTO v_subtype FROM omc_core.distribution_channels d WHERE d.entity_id = v_entity_id;
    END IF;
  END IF;

  IF v_subtype IS NULL THEN
    v_subtype := '*';
  END IF;

  PERFORM omc_core.assert_valid_custom_attrs(v_entity_kind, v_subtype, v_custom_attrs);
  RETURN NULL;
END;
$$;

-- Migrate legacy 'task' value to 'abstract_task' and flush deferred triggers
UPDATE omc_core.tasks
SET task_structural_class = 'abstract_task'
WHERE task_structural_class = 'task';

SET CONSTRAINTS ALL IMMEDIATE;

-- Add updated check constraints
ALTER TABLE omc_core.tasks
  ADD CONSTRAINT chk_tasks_task_functional_class CHECK (
    task_functional_class IN (
      'writing', 'concept_design', 'storyboarding', 'previs',
      'modeling', 'rigging', 'lookdev',
      'layout', 'animation', 'mocap_cleanup', 'lighting', 'fx', 'rendering',
      'editorial', 'conform_finish', 'titles_graphics', 'audio_post', 'dailies_packaging', 'distribution',
      'tool_dev', 'pipeline_td', 'shader_rd', 'ci_automation',
      'web_maintenance', 'server_ops', 'backup_security',
      'compositing', 'review'
    )
  ),
  ADD CONSTRAINT chk_tasks_task_structural_class CHECK (
    task_structural_class IN (
      'abstract_task', 'user_task', 'manual_task', 'service_task',
      'script_task', 'business_rule_task', 'send_task', 'receive_task',
      'milestone'
    )
  ),
  ADD CONSTRAINT chk_tasks_service_connector_type CHECK (
    service_connector_type IS NULL OR service_connector_type IN (
      'mail', 'http', 'shell', 'dmn_decision', 'case', 'send_event',
      'external_worker', 'ai_agent', 'rag_vector', 'a2a_agent'
    )
  ),
  ADD CONSTRAINT chk_tasks_service_connector_task_structural CHECK (
    service_connector_type IS NULL OR task_structural_class = 'service_task'
  );

-- ----------------------------------------------------------------------------
-- 2. SKOS Concepts Taxonomy Expansion & pref_label Materialization
-- ----------------------------------------------------------------------------

-- Add pref_label column with temporary empty default for existing rows
ALTER TABLE omc_core.skos_concepts ADD COLUMN IF NOT EXISTS pref_label text NOT NULL DEFAULT '';

-- Backfill pref_label for existing asset_function and task_function concepts
UPDATE omc_core.skos_concepts AS s
SET pref_label = v.pref_label
FROM (
  VALUES
    -- asset_function categories
    ('asset_function', 'creative_dev_asset', 'Creative Development'),
    ('asset_function', 'infra_asset', 'Infrastructure & Ops'),
    ('asset_function', 'post_deliverable_asset', 'Post-Production Deliverables'),
    ('asset_function', 'production_asset', 'Production 3D Assets'),
    ('asset_function', 'rd_tool_asset', 'R&D Tools & Pipeline'),
    ('asset_function', 'shot_output_asset', 'Shot Output Assets'),
    -- asset_function items
    ('asset_function', 'animatic', 'Animatic'),
    ('asset_function', 'animation_clip', 'Animation Clip'),
    ('asset_function', 'audio_stem', 'Audio Stem'),
    ('asset_function', 'camera_rig', 'Camera Rig'),
    ('asset_function', 'character', 'Character'),
    ('asset_function', 'cluster_manifest', 'Cluster Manifest'),
    ('asset_function', 'concept_art', 'Concept Art'),
    ('asset_function', 'distribution_package', 'Distribution Package'),
    ('asset_function', 'editorial_cut', 'Editorial Cut'),
    ('asset_function', 'environment', 'Environment'),
    ('asset_function', 'fx_cache', 'FX Cache'),
    ('asset_function', 'groom', 'Groom'),
    ('asset_function', 'infra_runbook_asset', 'Infra Runbook'),
    ('asset_function', 'lookdev', 'Lookdev Material'),
    ('asset_function', 'narrative_element', 'Narrative Element'),
    ('asset_function', 'pipeline_config', 'Pipeline Config'),
    ('asset_function', 'pipeline_tool', 'Pipeline Tool'),
    ('asset_function', 'printmaster', 'Printmaster'),
    ('asset_function', 'procedural_asset', 'Procedural Asset'),
    ('asset_function', 'prop', 'Prop'),
    ('asset_function', 'reference_pack', 'Reference Pack'),
    ('asset_function', 'render_output', 'Render Output'),
    ('asset_function', 'rig', 'Rig'),
    ('asset_function', 'script', 'Script'),
    ('asset_function', 'shader_library', 'Shader Library'),
    ('asset_function', 'storyboard', 'Storyboard'),
    ('asset_function', 'texture', 'Texture Map'),
    ('asset_function', 'web_asset', 'Web Asset'),
    -- task_function categories
    ('task_function', 'creative_dev_task', 'Creative Development'),
    ('task_function', 'asset_creation_task', 'Asset Creation'),
    ('task_function', 'shot_creation_task', 'Shot Creation'),
    ('task_function', 'post_production_task', 'Post-Production'),
    ('task_function', 'rd_engineering_task', 'R&D Engineering'),
    ('task_function', 'infra_ops_task', 'Infrastructure & Ops'),
    ('task_function', 'cross_cutting_task', 'Cross-Cutting'),
    -- task_function items
    ('task_function', 'animation', 'Animation'),
    ('task_function', 'audio_post', 'Audio Post'),
    ('task_function', 'backup_security', 'Backup & Security'),
    ('task_function', 'ci_automation', 'CI Automation'),
    ('task_function', 'compositing', 'Compositing'),
    ('task_function', 'concept_design', 'Concept Design'),
    ('task_function', 'conform_finish', 'Conform & Finish'),
    ('task_function', 'dailies_packaging', 'Dailies Packaging'),
    ('task_function', 'distribution', 'Distribution'),
    ('task_function', 'editorial', 'Editorial'),
    ('task_function', 'fx', 'FX'),
    ('task_function', 'layout', 'Layout'),
    ('task_function', 'lighting', 'Lighting'),
    ('task_function', 'lookdev', 'Lookdev'),
    ('task_function', 'mocap_cleanup', 'Mocap Cleanup'),
    ('task_function', 'modeling', 'Modeling'),
    ('task_function', 'pipeline_td', 'Pipeline TD'),
    ('task_function', 'previs', 'Previs'),
    ('task_function', 'rendering', 'Rendering'),
    ('task_function', 'review', 'Review'),
    ('task_function', 'rigging', 'Rigging'),
    ('task_function', 'server_ops', 'Server Ops'),
    ('task_function', 'shader_rd', 'Shader R&D'),
    ('task_function', 'storyboarding', 'Storyboarding'),
    ('task_function', 'titles_graphics', 'Titles & Graphics'),
    ('task_function', 'tool_dev', 'Tool Dev'),
    ('task_function', 'web_maintenance', 'Web Maintenance'),
    ('task_function', 'writing', 'Writing')
) AS v(scheme, concept_id, pref_label)
WHERE s.scheme = v.scheme AND s.concept_id = v.concept_id;

-- Drop temporary default on pref_label
ALTER TABLE omc_core.skos_concepts ALTER COLUMN pref_label DROP DEFAULT;

-- Expand scheme CHECK constraint to include task_structural and service_connector
ALTER TABLE omc_core.skos_concepts DROP CONSTRAINT IF EXISTS skos_concepts_scheme_check;
ALTER TABLE omc_core.skos_concepts DROP CONSTRAINT IF EXISTS chk_skos_concepts_scheme;

ALTER TABLE omc_core.skos_concepts
  ADD CONSTRAINT chk_skos_concepts_scheme CHECK (
    scheme IN ('asset_function', 'task_function', 'task_structural', 'service_connector')
  );

-- Seed task_structural and service_connector concepts
INSERT INTO omc_core.skos_concepts (scheme, concept_id, broader_id, omc_iri, default_lens_key, pref_label)
VALUES
  ('task_structural', 'abstract_task', NULL, 'bpmn:Task', NULL, 'Abstract Task'),
  ('task_structural', 'user_task', NULL, 'bpmn:UserTask', NULL, 'User Task'),
  ('task_structural', 'manual_task', NULL, 'bpmn:ManualTask', NULL, 'Manual Task'),
  ('task_structural', 'service_task', NULL, 'bpmn:ServiceTask', NULL, 'Service Task'),
  ('task_structural', 'script_task', NULL, 'bpmn:ScriptTask', NULL, 'Script Task'),
  ('task_structural', 'business_rule_task', NULL, 'bpmn:BusinessRuleTask', NULL, 'Business Rule Task'),
  ('task_structural', 'send_task', NULL, 'bpmn:SendTask', NULL, 'Send Task'),
  ('task_structural', 'receive_task', NULL, 'bpmn:ReceiveTask', NULL, 'Receive Task'),
  ('task_structural', 'milestone', NULL, 'lynmio:Milestone', NULL, 'Milestone'),
  ('service_connector', 'mail', NULL, 'lynmio:MailConnector', NULL, 'Mail Task'),
  ('service_connector', 'http', NULL, 'lynmio:HttpConnector', NULL, 'HTTP Task'),
  ('service_connector', 'shell', NULL, 'lynmio:ShellConnector', NULL, 'Shell Task'),
  ('service_connector', 'dmn_decision', NULL, 'lynmio:DmnDecisionConnector', NULL, 'DMN / Decision Task'),
  ('service_connector', 'case', NULL, 'lynmio:CaseConnector', NULL, 'Case Task'),
  ('service_connector', 'send_event', NULL, 'lynmio:SendEventConnector', NULL, 'Send Event Task'),
  ('service_connector', 'external_worker', NULL, 'lynmio:ExternalWorkerConnector', NULL, 'External Worker Task'),
  ('service_connector', 'ai_agent', NULL, 'lynmio:AiAgentConnector', NULL, 'AI Agent Task'),
  ('service_connector', 'rag_vector', NULL, 'lynmio:RagVectorConnector', NULL, 'RAG / Vector DB Task'),
  ('service_connector', 'a2a_agent', NULL, 'lynmio:A2aAgentConnector', NULL, 'A2A Agent Task')
ON CONFLICT (scheme, concept_id) DO UPDATE
SET broader_id = EXCLUDED.broader_id,
    omc_iri = EXCLUDED.omc_iri,
    default_lens_key = EXCLUDED.default_lens_key,
    pref_label = EXCLUDED.pref_label;

-- ----------------------------------------------------------------------------
-- 3. Replace Historical Trigger & Gate Functions Referencing task_type
-- ----------------------------------------------------------------------------

-- (omc_core.trg_validate_custom_attrs was already replaced in Section 1 before UPDATE)

-- Function from 0020_staged_shacl_gates.sql
CREATE OR REPLACE FUNCTION omc_core.assert_stage_gate(
  p_entity_id uuid,
  p_target_status text
)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = omc_core, public, pg_temp
AS $$
DECLARE
  v_kind text;
  v_subtype text;
  v_attrs jsonb;
  v_gate omc_core.stage_gate_schemas%ROWTYPE;
BEGIN
  SELECT e.entity_kind, e.custom_attrs
    INTO v_kind, v_attrs
  FROM omc_core.entities e
  WHERE e.id = p_entity_id AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_kind = 'asset' THEN
    SELECT asset_type INTO v_subtype FROM omc_core.assets WHERE entity_id = p_entity_id;
  ELSIF v_kind = 'context' THEN
    SELECT context_type INTO v_subtype FROM omc_core.contexts WHERE entity_id = p_entity_id;
  ELSIF v_kind = 'task' THEN
    SELECT task_functional_class INTO v_subtype FROM omc_core.tasks WHERE entity_id = p_entity_id;
  ELSIF v_kind = 'document' THEN
    SELECT doc_type INTO v_subtype FROM omc_core.documents WHERE entity_id = p_entity_id;
  ELSIF v_kind = 'participant' THEN
    SELECT participant_type INTO v_subtype FROM omc_core.participants WHERE entity_id = p_entity_id;
  ELSIF v_kind = 'distribution_channel' THEN
    SELECT channel_type INTO v_subtype FROM omc_core.distribution_channels WHERE entity_id = p_entity_id;
  END IF;

  IF v_subtype IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_gate
  FROM omc_core.stage_gate_schemas
  WHERE entity_kind = v_kind
    AND subtype = v_subtype
    AND target_status = p_target_status;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- 1. Validate custom_attrs schema
  IF NOT public.jsonb_matches_schema(v_gate.schema_json, COALESCE(v_attrs, '{}'::jsonb)) THEN
    RAISE EXCEPTION 'Entity % (%:%) failed stage gate for status %: custom_attrs does not satisfy gate schema',
      p_entity_id, v_kind, v_subtype, p_target_status
      USING ERRCODE = '23514';
  END IF;

  -- 2. Validate require_output_of edge if configured (counterpart must not be soft-deleted)
  IF v_gate.require_output_of THEN
    IF NOT EXISTS (
      SELECT 1
      FROM omc_core.relationships r
      JOIN omc_core.entities counterpart
        ON counterpart.id = CASE
          WHEN r.source_id = p_entity_id THEN r.target_id
          ELSE r.source_id
        END
      WHERE (r.source_id = p_entity_id OR r.target_id = p_entity_id)
        AND r.relationship_type = 'OUTPUT_OF'
        AND counterpart.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Entity % (%:%) failed stage gate for status %: required OUTPUT_OF relationship is missing or counterpart is deleted',
        p_entity_id, v_kind, v_subtype, p_target_status
        USING ERRCODE = '23514';
    END IF;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Recreate api.v1_tasks View
-- ----------------------------------------------------------------------------

DROP VIEW IF EXISTS api.v1_tasks CASCADE;

CREATE OR REPLACE VIEW api.v1_tasks
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.custom_attrs,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  t.task_functional_class,
  t.priority,
  t.assignee_id,
  t.context_id,
  t.start_at,
  t.due_at,
  t.estimated_hours,
  t.actual_hours,
  t.frame_range,
  t.sort_order,
  e.archived_at,
  t.defer_until,
  t.planned_at,
  t.task_structural_class,
  t.service_connector_type,
  e.external_links,
  e.notes,
  t.completed_at,
  t.is_skipable,
  t.suspend_until,
  t.output_data,
  t.fault_name,
  t.fault_data
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)\n@foreignKey (assignee_id) references api.v1_participants (id)';

GRANT SELECT ON api.v1_tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- ----------------------------------------------------------------------------
-- 5. Drop Legacy Task RPC Signatures
-- ----------------------------------------------------------------------------

DROP FUNCTION IF EXISTS api.create_task(text, text, text, text, uuid, uuid, timestamptz, timestamptz, numeric, text, jsonb, uuid, timestamptz, timestamptz, text, boolean);
DROP FUNCTION IF EXISTS api.update_task(uuid, text, text, text, uuid, timestamptz, timestamptz, numeric, numeric, text, jsonb, timestamptz, timestamptz, text, text, boolean, boolean, boolean, boolean, uuid, boolean, boolean);

-- migrate:down

-- Drop updated check constraints
ALTER TABLE omc_core.tasks DROP CONSTRAINT IF EXISTS chk_tasks_service_connector_task_structural;
ALTER TABLE omc_core.tasks DROP CONSTRAINT IF EXISTS chk_tasks_service_connector_type;
ALTER TABLE omc_core.tasks DROP CONSTRAINT IF EXISTS chk_tasks_task_structural_class;
ALTER TABLE omc_core.tasks DROP CONSTRAINT IF EXISTS chk_tasks_task_functional_class;

-- Revert service_connector_type column
ALTER TABLE omc_core.tasks DROP COLUMN IF EXISTS service_connector_type;

-- Revert task_structural_class default and values
UPDATE omc_core.tasks
SET task_structural_class = 'task'
WHERE task_structural_class = 'abstract_task';

SET CONSTRAINTS ALL IMMEDIATE;

ALTER TABLE omc_core.tasks ALTER COLUMN task_structural_class SET DEFAULT 'task';

-- Rename columns back
ALTER TABLE omc_core.tasks RENAME COLUMN task_functional_class TO task_type;
ALTER TABLE omc_core.tasks RENAME COLUMN task_structural_class TO task_kind;

-- Recreate old check constraints
ALTER TABLE omc_core.tasks
  ADD CONSTRAINT tasks_task_type_check CHECK (
    task_type IN (
      'writing', 'concept_design', 'storyboarding', 'previs',
      'modeling', 'rigging', 'lookdev',
      'layout', 'animation', 'mocap_cleanup', 'lighting', 'fx', 'rendering',
      'editorial', 'conform_finish', 'titles_graphics', 'audio_post', 'dailies_packaging', 'distribution',
      'tool_dev', 'pipeline_td', 'shader_rd', 'ci_automation',
      'web_maintenance', 'server_ops', 'backup_security',
      'compositing', 'review'
    )
  ),
  ADD CONSTRAINT chk_tasks_task_kind CHECK (
    task_kind IN ('task', 'milestone')
  );

-- Revert SKOS concepts
DELETE FROM omc_core.skos_concepts WHERE scheme IN ('task_structural', 'service_connector');

ALTER TABLE omc_core.skos_concepts DROP CONSTRAINT IF EXISTS chk_skos_concepts_scheme;
ALTER TABLE omc_core.skos_concepts
  ADD CONSTRAINT skos_concepts_scheme_check CHECK (scheme IN ('asset_function', 'task_function'));

ALTER TABLE omc_core.skos_concepts DROP COLUMN IF EXISTS pref_label;

-- Recreate old api.v1_tasks view
DROP VIEW IF EXISTS api.v1_tasks CASCADE;

CREATE OR REPLACE VIEW api.v1_tasks
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.custom_attrs,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  t.task_type,
  t.priority,
  t.assignee_id,
  t.context_id,
  t.start_at,
  t.due_at,
  t.estimated_hours,
  t.actual_hours,
  t.frame_range,
  t.sort_order,
  e.archived_at,
  t.defer_until,
  t.planned_at,
  t.task_kind,
  e.external_links,
  e.notes,
  t.completed_at,
  t.is_skipable,
  t.suspend_until,
  t.output_data,
  t.fault_name,
  t.fault_data
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)\n@foreignKey (assignee_id) references api.v1_participants (id)';

GRANT SELECT ON api.v1_tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;
