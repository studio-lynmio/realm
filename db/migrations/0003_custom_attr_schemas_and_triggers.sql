-- migrate:up
CREATE OR REPLACE FUNCTION omc_core.assert_valid_custom_attrs(
  p_entity_kind text,
  p_subtype text,
  p_custom_attrs jsonb
)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = omc_core, public, pg_temp
AS $$
DECLARE
  v_schema json;
  v_payload jsonb := COALESCE(p_custom_attrs, '{}'::jsonb);
BEGIN
  SELECT s.schema_json
    INTO v_schema
  FROM omc_core.custom_attr_schemas s
  WHERE s.entity_kind = p_entity_kind
    AND s.subtype = p_subtype;

  IF v_schema IS NULL THEN
    SELECT s.schema_json
      INTO v_schema
    FROM omc_core.custom_attr_schemas s
    WHERE s.entity_kind = p_entity_kind
      AND s.subtype = '*';
  END IF;

  IF v_schema IS NULL THEN
    RAISE EXCEPTION 'No custom_attr_schemas definition for %:%', p_entity_kind, p_subtype
      USING ERRCODE = '22023';
  END IF;

  IF NOT public.jsonb_matches_schema(v_schema, v_payload) THEN
    RAISE EXCEPTION 'custom_attrs violates JSON Schema for %:%', p_entity_kind, p_subtype
      USING ERRCODE = '23514';
  END IF;
END;
$$;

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
    v_subtype := NEW.task_type;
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
      SELECT t.task_type INTO v_subtype FROM omc_core.tasks t WHERE t.entity_id = v_entity_id;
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

CREATE CONSTRAINT TRIGGER ctrg_entities_custom_attrs
  AFTER INSERT OR UPDATE ON omc_core.entities
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_validate_custom_attrs();

CREATE CONSTRAINT TRIGGER ctrg_assets_custom_attrs
  AFTER INSERT OR UPDATE ON omc_core.assets
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_validate_custom_attrs();

CREATE CONSTRAINT TRIGGER ctrg_tasks_custom_attrs
  AFTER INSERT OR UPDATE ON omc_core.tasks
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_validate_custom_attrs();

CREATE CONSTRAINT TRIGGER ctrg_contexts_custom_attrs
  AFTER INSERT OR UPDATE ON omc_core.contexts
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_validate_custom_attrs();

CREATE CONSTRAINT TRIGGER ctrg_participants_custom_attrs
  AFTER INSERT OR UPDATE ON omc_core.participants
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_validate_custom_attrs();

CREATE CONSTRAINT TRIGGER ctrg_distribution_channels_custom_attrs
  AFTER INSERT OR UPDATE ON omc_core.distribution_channels
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_validate_custom_attrs();

INSERT INTO omc_core.custom_attr_schemas (entity_kind, subtype, schema_json) VALUES
  (
    'asset',
    'character',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "poly_budget": { "type": "integer", "minimum": 0 },
        "lod_count": { "type": "integer", "minimum": 1, "maximum": 8 },
        "rig_ready": { "type": "boolean" },
        "usd_prim_path": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'prop',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "poly_budget": { "type": "integer", "minimum": 0 },
        "lod_count": { "type": "integer", "minimum": 1, "maximum": 8 },
        "rig_ready": { "type": "boolean" },
        "usd_prim_path": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'environment',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "poly_budget": { "type": "integer", "minimum": 0 },
        "lod_count": { "type": "integer", "minimum": 1, "maximum": 8 },
        "rig_ready": { "type": "boolean" },
        "usd_prim_path": { "type": "string" }
      }
    }'::json
  ),
  (
    'asset',
    'rig',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "control_count": { "type": "integer", "minimum": 0 },
        "solver_type": { "type": "string", "enum": ["fk_ik", "muscle", "facial_blendshape", "hybrid"] }
      }
    }'::json
  ),
  (
    'asset',
    'lookdev',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "renderer": { "type": "string", "enum": ["karma", "cycles", "arnold", "unreal", "redshift"] },
        "color_space": { "type": "string", "enum": ["ACEScg", "sRGB", "Linear_Rec709", "Raw"] },
        "udim_count": { "type": "integer", "minimum": 1 },
        "resolution": { "type": "string", "enum": ["1K", "2K", "4K", "8K"] }
      }
    }'::json
  ),
  (
    'asset',
    'texture',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "renderer": { "type": "string", "enum": ["karma", "cycles", "arnold", "unreal", "redshift"] },
        "color_space": { "type": "string", "enum": ["ACEScg", "sRGB", "Linear_Rec709", "Raw"] },
        "udim_count": { "type": "integer", "minimum": 1 },
        "resolution": { "type": "string", "enum": ["1K", "2K", "4K", "8K"] }
      }
    }'::json
  ),
  (
    'asset',
    'groom',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "strand_count": { "type": "integer", "minimum": 0 },
        "solver": { "type": "string", "enum": ["houdini_vellum", "xgen", "yeti", "blender_hair", "unreal_groom"] }
      }
    }'::json
  ),
  (
    'asset',
    'animation_clip',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "fps": { "type": "number", "exclusiveMinimum": 0 },
        "frame_start": { "type": "integer" },
        "frame_end": { "type": "integer" },
        "cache_format": { "type": "string", "enum": ["usd", "abc", "vdb", "exr", "mov"] },
        "aov_passes": { "type": "array", "items": { "type": "string" } }
      }
    }'::json
  ),
  (
    'asset',
    'fx_cache',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "fps": { "type": "number", "exclusiveMinimum": 0 },
        "frame_start": { "type": "integer" },
        "frame_end": { "type": "integer" },
        "cache_format": { "type": "string", "enum": ["usd", "abc", "vdb", "exr", "mov"] },
        "aov_passes": { "type": "array", "items": { "type": "string" } }
      }
    }'::json
  ),
  (
    'asset',
    'render_output',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "fps": { "type": "number", "exclusiveMinimum": 0 },
        "frame_start": { "type": "integer" },
        "frame_end": { "type": "integer" },
        "cache_format": { "type": "string", "enum": ["usd", "abc", "vdb", "exr", "mov"] },
        "aov_passes": { "type": "array", "items": { "type": "string" } }
      }
    }'::json
  ),
  (
    'asset',
    'camera_rig',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "focal_length_mm": { "type": "number", "exclusiveMinimum": 0 },
        "sensor_width_mm": { "type": "number", "exclusiveMinimum": 0 },
        "f_stop": { "type": "number", "exclusiveMinimum": 0 }
      }
    }'::json
  ),
  (
    'asset',
    'audio_stem',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "sample_rate": { "type": "integer", "enum": [44100, 48000, 96000] },
        "channels": { "type": "integer", "minimum": 1, "maximum": 16 },
        "lufs": { "type": "number" }
      }
    }'::json
  ),
  (
    'asset',
    'distribution_package',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "release_version": { "type": "string" },
        "checksum_verified": { "type": "boolean" }
      }
    }'::json
  ),
  (
    'asset',
    '*',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {}
    }'::json
  ),
  (
    'context',
    'virtual_stage',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "engine_version": { "type": "string" },
        "led_wall_resolution": { "type": "string" },
        "color_pipeline": { "type": "string", "enum": ["ACES_1_3", "OCIO_v2", "sRGB"] }
      }
    }'::json
  ),
  (
    'context',
    'project',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "aspect_ratio": { "type": "string" },
        "deliverable_format": { "type": "string" }
      }
    }'::json
  ),
  (
    'context',
    'episode',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "aspect_ratio": { "type": "string" },
        "deliverable_format": { "type": "string" }
      }
    }'::json
  ),
  (
    'context',
    'sequence',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "aspect_ratio": { "type": "string" },
        "deliverable_format": { "type": "string" }
      }
    }'::json
  ),
  (
    'context',
    'shot',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "aspect_ratio": { "type": "string" },
        "deliverable_format": { "type": "string" }
      }
    }'::json
  ),
  (
    'context',
    '*',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "aspect_ratio": { "type": "string" },
        "deliverable_format": { "type": "string" }
      }
    }'::json
  ),
  (
    'task',
    '*',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "pipeline_step": { "type": "string" },
        "review_notes": { "type": "string" },
        "requires_td_signoff": { "type": "boolean" }
      }
    }'::json
  ),
  (
    'distribution_channel',
    '*',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "release_cadence": { "type": "string", "enum": ["continuous", "milestone", "manual"] },
        "is_public_listing": { "type": "boolean" },
        "legacy_notion_id": { "type": "string" }
      }
    }'::json
  ),
  (
    'participant',
    '*',
    '{
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "notes": { "type": "string" }
      }
    }'::json
  )
ON CONFLICT (entity_kind, subtype) DO UPDATE
SET schema_json = EXCLUDED.schema_json;

-- migrate:down
DROP TRIGGER IF EXISTS ctrg_distribution_channels_custom_attrs ON omc_core.distribution_channels;
DROP TRIGGER IF EXISTS ctrg_participants_custom_attrs ON omc_core.participants;
DROP TRIGGER IF EXISTS ctrg_contexts_custom_attrs ON omc_core.contexts;
DROP TRIGGER IF EXISTS ctrg_tasks_custom_attrs ON omc_core.tasks;
DROP TRIGGER IF EXISTS ctrg_assets_custom_attrs ON omc_core.assets;
DROP TRIGGER IF EXISTS ctrg_entities_custom_attrs ON omc_core.entities;
DROP FUNCTION IF EXISTS omc_core.trg_validate_custom_attrs();
DROP FUNCTION IF EXISTS omc_core.assert_valid_custom_attrs(text, text, jsonb);
DELETE FROM omc_core.custom_attr_schemas;
