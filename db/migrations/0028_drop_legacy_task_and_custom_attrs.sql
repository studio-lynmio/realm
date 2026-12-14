-- migrate:up
-- Phase 4C-2: Drop confirmed legacy Task classification columns, custom_attrs,
-- custom_attr_schemas, and legacy protocol RPC wrappers.

-- ---------------------------------------------------------------------------
-- 1. Preserve any non-empty custom_attrs into custom_data (non-destructive merge)
-- ---------------------------------------------------------------------------
UPDATE omc_core.entities
SET custom_data = COALESCE(custom_attrs, '{}'::jsonb) || COALESCE(custom_data, '{}'::jsonb)
WHERE custom_attrs IS NOT NULL
  AND custom_attrs <> '{}'::jsonb;

SET CONSTRAINTS ALL IMMEDIATE;

-- ---------------------------------------------------------------------------
-- 2. Drop legacy custom_attrs validation triggers, functions, and schema table
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS ctrg_entities_custom_attrs ON omc_core.entities;
DROP TRIGGER IF EXISTS ctrg_assets_custom_attrs ON omc_core.assets;
DROP TRIGGER IF EXISTS ctrg_tasks_custom_attrs ON omc_core.tasks;
DROP TRIGGER IF EXISTS ctrg_contexts_custom_attrs ON omc_core.contexts;
DROP TRIGGER IF EXISTS ctrg_participants_custom_attrs ON omc_core.participants;
DROP TRIGGER IF EXISTS ctrg_distribution_channels_custom_attrs ON omc_core.distribution_channels;

DROP FUNCTION IF EXISTS omc_core.trg_validate_custom_attrs();
DROP FUNCTION IF EXISTS omc_core.assert_valid_custom_attrs(text, text, jsonb);
DROP TABLE IF EXISTS omc_core.custom_attr_schemas CASCADE;

-- ---------------------------------------------------------------------------
-- 3. Drop legacy protocol RPC wrappers
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS api.task_protocol_exit(uuid);
DROP FUNCTION IF EXISTS api.task_protocol_exit(uuid, text);
DROP FUNCTION IF EXISTS api.task_protocol_error(uuid, text, jsonb);

-- ---------------------------------------------------------------------------
-- 4. Update stage-gate validator to read extra_properties || custom_data
--    and resolve task functional class from has_task_functional_class
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION omc_core.assert_stage_gate(
  p_entity_id uuid,
  p_target_status text
)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = omc_core, omc_meta, public, pg_temp
AS $$
DECLARE
  v_kind text;
  v_subtype text;
  v_attrs jsonb;
  v_gate omc_core.stage_gate_schemas%ROWTYPE;
BEGIN
  SELECT
    e.entity_kind,
    COALESCE(e.extra_properties, '{}'::jsonb) || COALESCE(e.custom_data, '{}'::jsonb)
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
    SELECT sc.notation INTO v_subtype
    FROM omc_core.tasks t
    LEFT JOIN omc_meta.skos_concepts sc
      ON sc.concept_iri = t.has_task_functional_class
     AND sc.scheme_iri = t.has_task_functional_class_scheme_iri
    WHERE t.entity_id = p_entity_id;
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

  IF NOT public.jsonb_matches_schema(v_gate.schema_json, COALESCE(v_attrs, '{}'::jsonb)) THEN
    RAISE EXCEPTION 'Entity % (%:%) failed stage gate for status %: metadata does not satisfy gate schema',
      p_entity_id, v_kind, v_subtype, p_target_status
      USING ERRCODE = '23514';
  END IF;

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

-- ---------------------------------------------------------------------------
-- 5. Drop dependent api.v1_* views before dropping columns
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS api.v1_entities CASCADE;
DROP VIEW IF EXISTS api.v1_participants CASCADE;
DROP VIEW IF EXISTS api.v1_contexts CASCADE;
DROP VIEW IF EXISTS api.v1_assets CASCADE;
DROP VIEW IF EXISTS api.v1_tasks CASCADE;
DROP VIEW IF EXISTS api.v1_documents CASCADE;
DROP VIEW IF EXISTS api.v1_distribution_channels CASCADE;

-- ---------------------------------------------------------------------------
-- 6. Drop confirmed legacy columns
-- ---------------------------------------------------------------------------
ALTER TABLE omc_core.tasks
  DROP COLUMN IF EXISTS task_structural_class,
  DROP COLUMN IF EXISTS task_functional_class,
  DROP COLUMN IF EXISTS service_connector_type;

ALTER TABLE omc_core.entities
  DROP COLUMN IF EXISTS custom_attrs;

-- ---------------------------------------------------------------------------
-- 7. Recreate api.v1_* views cleanly (security_invoker = true + grants)
--    (db/functions/0005_lens_predicate_rpcs.sql will keep them in sync)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW api.v1_entities
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  e.archived_at,
  e.external_links,
  e.notes,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data
FROM omc_core.entities e;

COMMENT ON VIEW api.v1_entities IS E'@primaryKey id';
GRANT SELECT ON api.v1_entities TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_participants
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  p.participant_type,
  p.role_tier,
  p.department,
  p.is_active,
  e.archived_at,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  p.has_participant_type,
  omc_core.participant_to_jsonld(
    ROW(
      p.entity_id,
      p.entity_kind,
      p.participant_type,
      NULL::text,
      p.role_tier,
      NULL::text,
      p.department,
      p.is_active,
      p.has_participant_type
    )::omc_core.participants
  ) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.participants p ON p.entity_id = e.id;

COMMENT ON VIEW api.v1_participants IS E'@primaryKey id';
GRANT SELECT ON api.v1_participants TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_contexts
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  c.context_type,
  c.parent_context_id,
  c.frame_start,
  c.frame_end,
  c.fps,
  e.archived_at,
  e.external_links,
  c.sort_order,
  e.notes,
  ARRAY[]::text[] AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  c.has_context_type,
  omc_core.context_to_jsonld(c) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.contexts c ON c.entity_id = e.id;

COMMENT ON VIEW api.v1_contexts IS E'@primaryKey id\n@foreignKey (parent_context_id) references api.v1_contexts (id)';
GRANT SELECT ON api.v1_contexts TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_assets
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  a.asset_type,
  a.version_label,
  a.dcc_software,
  a.usd_path,
  a.r2_object_key,
  a.mime_type,
  a.byte_size,
  a.checksum_sha256,
  a.context_id,
  e.archived_at,
  e.external_links,
  e.notes,
  ARRAY[]::text[] AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  a.has_asset_functional_class,
  a.has_asset_structural_class,
  omc_core.asset_to_jsonld(a) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.assets a ON a.entity_id = e.id;

COMMENT ON VIEW api.v1_assets IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)';
GRANT SELECT ON api.v1_assets TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_tasks
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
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
  e.external_links,
  e.notes,
  t.completed_at,
  t.is_skipable,
  t.suspend_until,
  t.output_data,
  t.fault_name,
  t.fault_data,
  ARRAY[]::text[] AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  t.has_task_type,
  t.has_task_status,
  t.has_task_functional_class,
  t.has_service_task_implementation,
  omc_core.task_to_jsonld(t) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id;

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)\n@foreignKey (assignee_id) references api.v1_participants (id)';
GRANT SELECT ON api.v1_tasks TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_documents
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  d.doc_type,
  d.parent_doc_id,
  d.context_id,
  d.sort_order,
  d.icon,
  d.content_json,
  d.content_md,
  e.archived_at,
  e.external_links,
  e.notes,
  ARRAY[]::text[] AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  omc_core.document_to_jsonld(
    ROW(
      d.entity_id,
      d.entity_kind,
      d.doc_type,
      d.parent_doc_id,
      d.context_id,
      d.sort_order,
      d.icon,
      d.content_json,
      d.content_md,
      NULL::bytea
    )::omc_core.documents
  ) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.documents d ON d.entity_id = e.id;

COMMENT ON VIEW api.v1_documents IS E'@primaryKey id\n@foreignKey (parent_doc_id) references api.v1_documents (id)\n@foreignKey (context_id) references api.v1_contexts (id)';
GRANT SELECT ON api.v1_documents TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_distribution_channels
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  d.channel_type,
  d.platform,
  d.channel_url,
  d.target_region,
  d.owner_id,
  e.archived_at,
  ARRAY[]::text[] AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  omc_core.distribution_channel_to_jsonld(d) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.distribution_channels d ON d.entity_id = e.id;

COMMENT ON VIEW api.v1_distribution_channels IS E'@primaryKey id\n@foreignKey (owner_id) references api.v1_participants (id)';
GRANT SELECT ON api.v1_distribution_channels TO studio_anon, studio_artist, studio_director, studio_admin;

-- migrate:down
ALTER TABLE omc_core.entities
  ADD COLUMN IF NOT EXISTS custom_attrs jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE omc_core.tasks
  ADD COLUMN IF NOT EXISTS task_structural_class text NOT NULL DEFAULT 'abstract_task',
  ADD COLUMN IF NOT EXISTS task_functional_class text,
  ADD COLUMN IF NOT EXISTS service_connector_type text;

CREATE TABLE IF NOT EXISTS omc_core.custom_attr_schemas (
  entity_kind text NOT NULL,
  subtype text NOT NULL,
  schema_json jsonb NOT NULL,
  PRIMARY KEY (entity_kind, subtype)
);
