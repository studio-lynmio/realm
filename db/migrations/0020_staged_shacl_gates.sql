-- migrate:up
-- ============================================================================
-- 0020_staged_shacl_gates.sql
-- SDD 007 Phase 3: Staged SHACL-Style Quality Gates & Missing Studio Ops Lens
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Seed missing infra:studio_ops lens definition (Audit Finding 1)
-- ----------------------------------------------------------------------------

INSERT INTO omc_core.lens_definitions (
  lens_key, display_name, group_kind, anchor_omc_class, context_types, sort_order, is_enabled
)
VALUES (
  'infra:studio_ops',
  'Studio Ops',
  'extensible',
  'lynmio:StudioOpsSystem',
  ARRAY['studio_ops_system'],
  120,
  true
)
ON CONFLICT (lens_key) DO UPDATE
SET display_name = EXCLUDED.display_name,
    anchor_omc_class = EXCLUDED.anchor_omc_class,
    context_types = EXCLUDED.context_types,
    sort_order = EXCLUDED.sort_order,
    is_enabled = EXCLUDED.is_enabled;

-- ----------------------------------------------------------------------------
-- 2. Register base custom_attr_schemas for new Wave 1 asset subtypes
-- ----------------------------------------------------------------------------

INSERT INTO omc_core.custom_attr_schemas (entity_kind, subtype, schema_json) VALUES
  (
    'asset',
    'script',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "revision_tag": { "type": "string" },
        "approved_by": { "type": "string" },
        "reference_board_url": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'concept_art',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "revision_tag": { "type": "string" },
        "approved_by": { "type": "string" },
        "reference_board_url": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'storyboard',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "revision_tag": { "type": "string" },
        "approved_by": { "type": "string" },
        "reference_board_url": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'animatic',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "revision_tag": { "type": "string" },
        "approved_by": { "type": "string" },
        "reference_board_url": { "type": "string" },
        "notes": { "type": "string" },
        "duration_sec": { "type": "number" }
      }
    }'::json
  ),
  (
    'asset',
    'reference_pack',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "reference_board_url": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'narrative_element',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "revision_tag": { "type": "string" },
        "notes": { "type": "string" },
        "element_category": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'editorial_cut',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "codec": { "type": "string" },
        "resolution": { "type": "string" },
        "lufs": { "type": "number" },
        "timecode_start": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'printmaster',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "codec": { "type": "string" },
        "resolution": { "type": "string" },
        "lufs": { "type": "number" },
        "timecode_start": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'pipeline_tool',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "repo_url": { "type": "string" },
        "semver": { "type": "string" },
        "target_dcc": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'procedural_asset',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "target_dcc": { "type": "string" },
        "semver": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'shader_library',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "target_dcc": { "type": "string" },
        "renderer": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'pipeline_config',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "ocio_version": { "type": "string" },
        "semver": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'web_asset',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "repo_url": { "type": "string" },
        "environment": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'cluster_manifest',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "repo_url": { "type": "string" },
        "environment": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'infra_runbook_asset',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "runbook_url": { "type": "string" },
        "environment": { "type": "string" },
        "notes": { "type": "string" }
      }
    }'::json
  )
ON CONFLICT (entity_kind, subtype) DO UPDATE
SET schema_json = EXCLUDED.schema_json;

-- ----------------------------------------------------------------------------
-- 3. Create stage_gate_schemas table
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS omc_core.stage_gate_schemas (
  entity_kind text NOT NULL,
  subtype text NOT NULL,
  target_status text NOT NULL,
  schema_json json NOT NULL,
  require_output_of boolean NOT NULL DEFAULT false,
  description text NULL,
  PRIMARY KEY (entity_kind, subtype, target_status)
);

ALTER TABLE omc_core.stage_gate_schemas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS stage_gate_schemas_select ON omc_core.stage_gate_schemas;
CREATE POLICY stage_gate_schemas_select ON omc_core.stage_gate_schemas
  FOR SELECT TO studio_anon, studio_artist, studio_director, studio_admin
  USING (true);

GRANT SELECT ON omc_core.stage_gate_schemas TO studio_anon, studio_artist, studio_director, studio_admin;

-- ----------------------------------------------------------------------------
-- 4. Seed initial Phase 3 staged handoff gates
-- ----------------------------------------------------------------------------

INSERT INTO omc_core.stage_gate_schemas (
  entity_kind, subtype, target_status, schema_json, require_output_of, description
) VALUES
  (
    'asset',
    'concept_art',
    'approved',
    '{
      "type": "object",
      "required": ["revision_tag"],
      "properties": {
        "revision_tag": { "type": "string", "minLength": 1 }
      }
    }'::json,
    false,
    'concept_art requires revision_tag before approval'
  ),
  (
    'asset',
    'script',
    'approved',
    '{
      "type": "object",
      "required": ["revision_tag"],
      "properties": {
        "revision_tag": { "type": "string", "minLength": 1 }
      }
    }'::json,
    false,
    'script requires revision_tag before approval'
  ),
  (
    'asset',
    'character',
    'published',
    '{
      "type": "object",
      "required": ["usd_prim_path"],
      "properties": {
        "usd_prim_path": { "type": "string", "minLength": 1 }
      }
    }'::json,
    true,
    'character requires usd_prim_path and an OUTPUT_OF task relationship before publish'
  ),
  (
    'asset',
    'rig',
    'published',
    '{
      "type": "object",
      "required": ["solver_type"],
      "properties": {
        "solver_type": { "type": "string", "minLength": 1 }
      }
    }'::json,
    false,
    'rig requires solver_type before publish'
  ),
  (
    'asset',
    'lookdev',
    'published',
    '{
      "type": "object",
      "required": ["renderer", "color_space"],
      "properties": {
        "renderer": { "type": "string", "minLength": 1 },
        "color_space": { "type": "string", "minLength": 1 }
      }
    }'::json,
    false,
    'lookdev requires renderer and color_space before publish'
  ),
  (
    'asset',
    'distribution_package',
    'approved',
    '{
      "type": "object",
      "required": ["release_version", "checksum_verified"],
      "properties": {
        "release_version": { "type": "string", "minLength": 1 },
        "checksum_verified": { "const": true }
      }
    }'::json,
    false,
    'distribution_package requires release_version and checksum_verified = true before approval'
  )
ON CONFLICT (entity_kind, subtype, target_status) DO UPDATE
SET schema_json = EXCLUDED.schema_json,
    require_output_of = EXCLUDED.require_output_of,
    description = EXCLUDED.description;

-- ----------------------------------------------------------------------------
-- 5. Stage Gate Assertion Function
-- ----------------------------------------------------------------------------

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
    SELECT task_type INTO v_subtype FROM omc_core.tasks WHERE entity_id = p_entity_id;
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

GRANT EXECUTE ON FUNCTION omc_core.assert_stage_gate(uuid, text)
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- migrate:down
DROP FUNCTION IF EXISTS omc_core.assert_stage_gate(uuid, text);
DROP TABLE IF EXISTS omc_core.stage_gate_schemas;
DELETE FROM omc_core.custom_attr_schemas
WHERE entity_kind = 'asset'
  AND subtype IN (
    'script', 'concept_art', 'storyboard', 'animatic', 'reference_pack',
    'narrative_element', 'editorial_cut', 'printmaster', 'pipeline_tool',
    'procedural_asset', 'shader_library', 'pipeline_config', 'web_asset',
    'cluster_manifest', 'infra_runbook_asset'
  );
DELETE FROM omc_core.lens_definitions WHERE lens_key = 'infra:studio_ops';
