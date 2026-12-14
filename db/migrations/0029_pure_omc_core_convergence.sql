-- migrate:up
-- Wave 1 (0029): Pure OMC Core Convergence & Complete Domain Glue Purge
-- 1. Open entities.entity_kind to the 5 OMC core trees + omc_entity; drop entities.status & entities.notes
-- 2. Create omc_core.creative_works + creative_work_to_jsonld + RLS + validation trigger
-- 3. Re-parent omc_core.documents under omc_core.assets (runtime substrate rich-text payload only)
-- 4. Upgrade omc_core.relationships.relationship_type -> predicate_iri (Full IRIs)
-- 5. Migrate shortcut FKs (assets.context_id, tasks.context_id, contexts.parent_context_id,
--    documents.context_id, documents.parent_doc_id) into omc_core.relationships before dropping
-- 6. Purge legacy domain glue columns & retired tables (distribution_channels, skos_concepts,
--    stage_gate_schemas, assert_stage_gate)
-- 7. Rename tasks.assignee_id -> actual_owner_id and convert tasks.priority -> WS-HumanTask integer

-- ---------------------------------------------------------------------------
-- 1. Drop dependent api.v1_* views and legacy status/channel triggers first
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS api.v1_entities CASCADE;
DROP VIEW IF EXISTS api.v1_participants CASCADE;
DROP VIEW IF EXISTS api.v1_contexts CASCADE;
DROP VIEW IF EXISTS api.v1_assets CASCADE;
DROP VIEW IF EXISTS api.v1_tasks CASCADE;
DROP VIEW IF EXISTS api.v1_documents CASCADE;
DROP VIEW IF EXISTS api.v1_distribution_channels CASCADE;
DROP VIEW IF EXISTS api.v1_relationships CASCADE;

DROP TRIGGER IF EXISTS trg_entities_guard_task_status ON omc_core.entities;
DROP TRIGGER IF EXISTS trg_entities_jsonld_validate ON omc_core.entities;
DROP TRIGGER IF EXISTS trg_dist_channels_jsonld_validate ON omc_core.distribution_channels;
DROP FUNCTION IF EXISTS omc_core.trg_validate_distribution_channel_jsonld();
DROP FUNCTION IF EXISTS omc_core.distribution_channel_to_jsonld(omc_core.distribution_channels);

-- ---------------------------------------------------------------------------
-- 2. Upgrade omc_core.relationships to native ontology predicate_iri
-- ---------------------------------------------------------------------------
ALTER TABLE omc_core.relationships
  DROP CONSTRAINT IF EXISTS relationships_relationship_type_check;
ALTER TABLE omc_core.relationships
  DROP CONSTRAINT IF EXISTS relationships_source_id_target_id_relationship_type_key;

ALTER TABLE omc_core.relationships
  RENAME COLUMN relationship_type TO predicate_iri;

UPDATE omc_core.relationships r
SET predicate_iri = CASE r.predicate_iri
  WHEN 'IN_CONTEXT' THEN 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext'
  WHEN 'PART_OF' THEN
    CASE
      WHEN EXISTS (
        SELECT 1 FROM omc_core.entities e
        WHERE e.id IN (r.source_id, r.target_id) AND e.entity_kind = 'context'
      ) THEN 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent'
      ELSE 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
    END
  WHEN 'DERIVED_FROM' THEN 'https://movielabs.com/omc/rdf/schema/v2.8#isDerivationOf'
  WHEN 'REFERENCES' THEN 'http://purl.org/dc/terms/references'
  WHEN 'DOCUMENTS' THEN 'http://purl.org/dc/terms/subject'
  WHEN 'DEPENDS_ON' THEN 'https://lynmio.com/ontology/dependsOn'
  WHEN 'ASSIGNED_TO' THEN 'https://lynmio.com/ontology/assignedTo'
  WHEN 'POTENTIAL_OWNER' THEN 'https://lynmio.com/ontology/potentialOwner'
  WHEN 'EXCLUDED_OWNER' THEN 'https://lynmio.com/ontology/excludedOwner'
  WHEN 'INPUT_TO' THEN 'http://www.w3.org/ns/prov#used'
  WHEN 'OUTPUT_OF' THEN 'http://www.w3.org/ns/prov#wasGeneratedBy'
  WHEN 'INSTANCE_OF' THEN 'https://movielabs.com/omc/rdf/schema/v2.8#isInstanceOf'
  WHEN 'DELIVERED_TO' THEN 'https://lynmio.com/ontology/deliveredTo'
  ELSE r.predicate_iri
END
WHERE r.predicate_iri !~ '^https?://';

-- Deduplicate any rows that collapsed onto the same (source_id, target_id, predicate_iri)
DELETE FROM omc_core.relationships a
USING omc_core.relationships b
WHERE a.ctid > b.ctid
  AND a.source_id = b.source_id
  AND a.target_id = b.target_id
  AND a.predicate_iri = b.predicate_iri;

ALTER TABLE omc_core.relationships
  ADD CONSTRAINT relationships_predicate_iri_check CHECK (predicate_iri ~ '^https?://'),
  ADD CONSTRAINT relationships_source_target_predicate_key UNIQUE (source_id, target_id, predicate_iri);

-- ---------------------------------------------------------------------------
-- 3. Preserve shortcut FKs into omc_core.relationships before dropping columns
-- ---------------------------------------------------------------------------
INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, created_by)
SELECT
  a.entity_id,
  a.context_id,
  'https://movielabs.com/omc/rdf/schema/v2.8#hasContext',
  e.created_by
FROM omc_core.assets a
JOIN omc_core.entities e ON e.id = a.entity_id
WHERE a.context_id IS NOT NULL
  AND a.entity_id <> a.context_id
ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;

INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, created_by)
SELECT
  t.entity_id,
  t.context_id,
  'https://movielabs.com/omc/rdf/schema/v2.8#hasContext',
  e.created_by
FROM omc_core.tasks t
JOIN omc_core.entities e ON e.id = t.entity_id
WHERE t.context_id IS NOT NULL
  AND t.entity_id <> t.context_id
ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;

INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, created_by)
SELECT
  c.parent_context_id,
  c.entity_id,
  'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent',
  e.created_by
FROM omc_core.contexts c
JOIN omc_core.entities e ON e.id = c.entity_id
WHERE c.parent_context_id IS NOT NULL
  AND c.parent_context_id <> c.entity_id
ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;

INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, created_by)
SELECT
  d.entity_id,
  d.context_id,
  'https://movielabs.com/omc/rdf/schema/v2.8#hasContext',
  e.created_by
FROM omc_core.documents d
JOIN omc_core.entities e ON e.id = d.entity_id
WHERE d.context_id IS NOT NULL
  AND d.entity_id <> d.context_id
ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;

INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, created_by)
SELECT
  d.entity_id,
  d.parent_doc_id,
  'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf',
  e.created_by
FROM omc_core.documents d
JOIN omc_core.entities e ON e.id = d.entity_id
WHERE d.parent_doc_id IS NOT NULL
  AND d.entity_id <> d.parent_doc_id
ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Drop retired tables & functions (distribution_channels, skos_concepts, stage_gate_schemas)
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS omc_core.distribution_channels CASCADE;
DROP TABLE IF EXISTS omc_core.skos_concepts CASCADE;
DROP TABLE IF EXISTS omc_core.stage_gate_schemas CASCADE;
DROP FUNCTION IF EXISTS omc_core.assert_stage_gate(uuid, text) CASCADE;

DELETE FROM omc_meta.validation_schemas
WHERE entity_type = 'omd:DistributionChannel';

-- ---------------------------------------------------------------------------
-- 5. Migrate document -> asset, delete distribution_channel entities, open entity_kind,
--    and drop entities.status & entities.notes
-- ---------------------------------------------------------------------------
ALTER TABLE omc_core.documents
  DROP CONSTRAINT IF EXISTS documents_entity_id_entity_kind_fkey,
  DROP CONSTRAINT IF EXISTS documents_entity_kind_check;

ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS entities_entity_kind_check,
  DROP CONSTRAINT IF EXISTS chk_entities_status_by_kind;

DELETE FROM omc_core.entities
WHERE entity_kind = 'distribution_channel';

UPDATE omc_core.entities
SET
  entity_kind = 'asset',
  entity_type = 'https://movielabs.com/omc/rdf/schema/v2.8#DigitalDocument'
WHERE entity_kind = 'document';

ALTER TABLE omc_core.entities
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS notes,
  ADD CONSTRAINT entities_entity_kind_check CHECK (
    entity_kind IN ('creative_work', 'asset', 'task', 'context', 'participant', 'omc_entity')
  );

-- Update extra_properties clean check: remove dropped fixed cols, add priority
ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS chk_entities_extra_props_clean;
ALTER TABLE omc_core.entities
  ADD CONSTRAINT chk_entities_extra_props_clean CHECK (
    jsonb_typeof(extra_properties) = 'object'
    AND NOT (
      extra_properties ?| ARRAY[
        '@context', '@id', '@type', 'id', 'label',
        'hasTaskType', 'hasTaskStatus', 'hasTaskFunctionalClass',
        'hasServiceTaskImplementation', 'priority',
        'isSkipable', 'suspendUntil', 'startAt', 'dueAt', 'completedAt',
        'estimatedHours', 'actualHours', 'frameRange', 'outputData',
        'faultName', 'faultData'
      ]
    )
  );

-- ---------------------------------------------------------------------------
-- 6. Re-parent omc_core.documents under omc_core.assets (payload-only substrate)
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS omc_core.idx_documents_tree;
DROP INDEX IF EXISTS omc_core.idx_documents_parent;

ALTER TABLE omc_core.documents
  DROP CONSTRAINT IF EXISTS chk_documents_parent_not_self,
  DROP COLUMN IF EXISTS entity_kind,
  DROP COLUMN IF EXISTS doc_type,
  DROP COLUMN IF EXISTS parent_doc_id,
  DROP COLUMN IF EXISTS context_id,
  DROP COLUMN IF EXISTS sort_order,
  DROP COLUMN IF EXISTS icon;

REVOKE SELECT ON omc_core.documents FROM studio_anon, studio_artist, studio_director, studio_admin;
GRANT SELECT (entity_id, content_json, content_md)
  ON omc_core.documents TO studio_anon, studio_artist, studio_director, studio_admin;

-- ---------------------------------------------------------------------------
-- 7. Create omc_core.creative_works (5th OMC Core Tree)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS omc_core.creative_works (
  entity_id uuid PRIMARY KEY,
  entity_kind text NOT NULL DEFAULT 'creative_work' CHECK (entity_kind = 'creative_work'),
  FOREIGN KEY (entity_id, entity_kind)
    REFERENCES omc_core.entities (id, entity_kind) ON DELETE CASCADE
);

ALTER TABLE omc_core.creative_works ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.creative_works FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS creative_works_select_policy ON omc_core.creative_works;
CREATE POLICY creative_works_select_policy ON omc_core.creative_works
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM omc_core.entities e
      WHERE e.id = creative_works.entity_id
        AND (e.deleted_at IS NULL OR pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
    )
  );

DROP POLICY IF EXISTS creative_works_insert_policy ON omc_core.creative_works;
CREATE POLICY creative_works_insert_policy ON omc_core.creative_works
  FOR INSERT
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

DROP POLICY IF EXISTS creative_works_update_policy ON omc_core.creative_works;
CREATE POLICY creative_works_update_policy ON omc_core.creative_works
  FOR UPDATE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND EXISTS (
        SELECT 1 FROM omc_core.entities e
        WHERE e.id = creative_works.entity_id
          AND e.created_by = omc_core.current_caller_sub()
      )
    )
  )
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

DROP POLICY IF EXISTS creative_works_delete_policy ON omc_core.creative_works;
CREATE POLICY creative_works_delete_policy ON omc_core.creative_works
  FOR DELETE
  USING (pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'));

GRANT SELECT (entity_id, entity_kind)
  ON omc_core.creative_works TO studio_anon, studio_artist, studio_director, studio_admin;

-- ---------------------------------------------------------------------------
-- 8. Purge legacy domain glue columns on assets, contexts, participants, tasks
--    and convert tasks.assignee_id -> actual_owner_id & tasks.priority -> integer
-- ---------------------------------------------------------------------------
ALTER TABLE omc_core.assets
  DROP CONSTRAINT IF EXISTS fk_assets_func_class_skos,
  DROP CONSTRAINT IF EXISTS fk_assets_struct_class_skos,
  DROP CONSTRAINT IF EXISTS chk_assets_func_class_pair,
  DROP CONSTRAINT IF EXISTS chk_assets_struct_class_pair,
  DROP COLUMN IF EXISTS asset_type,
  DROP COLUMN IF EXISTS has_asset_func_class_scheme_iri,
  DROP COLUMN IF EXISTS has_asset_functional_class,
  DROP COLUMN IF EXISTS has_asset_struct_class_scheme_iri,
  DROP COLUMN IF EXISTS has_asset_structural_class,
  DROP COLUMN IF EXISTS version_label,
  DROP COLUMN IF EXISTS dcc_software,
  DROP COLUMN IF EXISTS usd_path,
  DROP COLUMN IF EXISTS mime_type,
  DROP COLUMN IF EXISTS byte_size,
  DROP COLUMN IF EXISTS checksum_sha256,
  DROP COLUMN IF EXISTS context_id;

ALTER TABLE omc_core.contexts
  DROP CONSTRAINT IF EXISTS fk_contexts_type_skos,
  DROP CONSTRAINT IF EXISTS chk_contexts_type_pair,
  DROP COLUMN IF EXISTS context_type,
  DROP COLUMN IF EXISTS has_context_type_scheme_iri,
  DROP COLUMN IF EXISTS has_context_type,
  DROP COLUMN IF EXISTS frame_start,
  DROP COLUMN IF EXISTS frame_end,
  DROP COLUMN IF EXISTS fps,
  DROP COLUMN IF EXISTS parent_context_id;

ALTER TABLE omc_core.participants
  DROP COLUMN IF EXISTS participant_type,
  DROP COLUMN IF EXISTS has_participant_type,
  DROP COLUMN IF EXISTS department;

ALTER TABLE omc_core.tasks
  RENAME COLUMN assignee_id TO actual_owner_id;

ALTER TABLE omc_core.tasks
  DROP CONSTRAINT IF EXISTS tasks_priority_check,
  DROP COLUMN IF EXISTS context_id;

ALTER TABLE omc_core.tasks
  ALTER COLUMN priority DROP NOT NULL,
  ALTER COLUMN priority DROP DEFAULT,
  ALTER COLUMN priority TYPE integer USING (
    CASE priority
      WHEN 'urgent' THEN 0
      WHEN 'high' THEN 1
      WHEN 'medium' THEN 2
      WHEN 'low' THEN 3
      ELSE NULL
    END
  ),
  ALTER COLUMN priority SET DEFAULT NULL,
  ADD CONSTRAINT chk_tasks_priority_non_negative CHECK (priority IS NULL OR priority >= 0);

GRANT SELECT (actual_owner_id, priority)
  ON omc_core.tasks TO studio_anon, studio_artist, studio_director, studio_admin;

-- ---------------------------------------------------------------------------
-- 9. Update RLS policies & triggers referencing dropped/renamed columns
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS entities_insert_policy ON omc_core.entities;
CREATE POLICY entities_insert_policy ON omc_core.entities
  FOR INSERT
  WITH CHECK (
    pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER')
    OR (
      entity_kind IN ('context', 'creative_work', 'omc_entity')
      AND pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    )
    OR (
      entity_kind IN ('asset', 'task', 'creative_work')
      AND pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
    )
  );

DROP POLICY IF EXISTS entities_update_policy ON omc_core.entities;
CREATE POLICY entities_update_policy ON omc_core.entities
  FOR UPDATE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND entity_kind IN ('asset', 'task', 'creative_work')
      AND (
        created_by = omc_core.current_caller_sub()
        OR EXISTS (
          SELECT 1
          FROM omc_core.tasks t
          JOIN omc_core.participants p ON p.entity_id = t.actual_owner_id
          WHERE t.entity_id = entities.id
            AND p.oidc_sub = omc_core.current_caller_sub()
        )
        OR EXISTS (
          SELECT 1
          FROM omc_core.relationships r
          JOIN omc_core.participants p ON p.entity_id = r.target_id
          WHERE r.source_id = entities.id
            AND r.predicate_iri = 'https://lynmio.com/ontology/assignedTo'
            AND p.oidc_sub = omc_core.current_caller_sub()
        )
      )
    )
  )
  WITH CHECK (
    pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
  );

DROP POLICY IF EXISTS assets_update_policy ON omc_core.assets;
CREATE POLICY assets_update_policy ON omc_core.assets
  FOR UPDATE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND EXISTS (
        SELECT 1 FROM omc_core.entities e
        WHERE e.id = assets.entity_id
          AND (
            e.created_by = omc_core.current_caller_sub()
            OR EXISTS (
              SELECT 1
              FROM omc_core.relationships r
              JOIN omc_core.participants p ON p.entity_id = r.target_id
              WHERE r.source_id = e.id
                AND r.predicate_iri = 'https://lynmio.com/ontology/assignedTo'
                AND p.oidc_sub = omc_core.current_caller_sub()
            )
          )
      )
    )
  )
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

DROP POLICY IF EXISTS tasks_update_policy ON omc_core.tasks;
CREATE POLICY tasks_update_policy ON omc_core.tasks
  FOR UPDATE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND (
        EXISTS (
          SELECT 1 FROM omc_core.participants p
          WHERE p.entity_id = tasks.actual_owner_id
            AND p.oidc_sub = omc_core.current_caller_sub()
        )
        OR EXISTS (
          SELECT 1 FROM omc_core.entities e
          WHERE e.id = tasks.entity_id
            AND (
              e.created_by = omc_core.current_caller_sub()
              OR EXISTS (
                SELECT 1
                FROM omc_core.relationships r
                JOIN omc_core.participants p ON p.entity_id = r.target_id
                WHERE r.source_id = e.id
                  AND r.predicate_iri = 'https://lynmio.com/ontology/assignedTo'
                  AND p.oidc_sub = omc_core.current_caller_sub()
              )
            )
        )
      )
    )
  )
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

CREATE OR REPLACE FUNCTION omc_core.trg_guard_task_status_transition()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_TABLE_NAME = 'tasks' THEN
    IF NEW.has_task_status IS DISTINCT FROM OLD.has_task_status THEN
      IF current_setting('realm.ht_transition_guard', true) IS DISTINCT FROM 'ok' THEN
        RAISE EXCEPTION 'Direct SQL update of tasks.has_task_status is prohibited; use WS-HumanTask SSOT transition RPCs or ht_system_exit_task'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION omc_core.trg_entities_method_b_defaults()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id IS NULL THEN
    NEW.id := gen_random_uuid();
  END IF;

  IF NEW.entity_iri IS NULL THEN
    NEW.entity_iri := 'https://lynmio.com/entities/' || NEW.entity_kind || '/' || NEW.id::text;
  END IF;

  IF NEW.entity_type IS NULL THEN
    NEW.entity_type := CASE NEW.entity_kind
      WHEN 'task' THEN 'omc:Task'
      WHEN 'asset' THEN 'omc:Asset'
      WHEN 'participant' THEN 'omc:Participant'
      WHEN 'context' THEN 'omc:MediaCreationContext'
      WHEN 'creative_work' THEN 'omc:CreativeWork'
      ELSE 'omc:Entity'
    END;
  END IF;

  IF NEW.jsonld_context_iri IS NULL THEN
    NEW.jsonld_context_iri := 'https://lynmio.com/contexts/v1.0/realm.jsonld';
  END IF;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 10. Update validate_jsonld_row, *_to_jsonld(), and parent validation triggers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION omc_core.validate_jsonld_row(
  p_entity_type text,
  p_context_iri text,
  p_entity_iri text,
  p_payload jsonb
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_schema jsonb;
  v_errors text[];
  v_norm_type text;
BEGIN
  IF p_payload IS NULL THEN
    RETURN;
  END IF;

  v_norm_type := replace(p_entity_type, 'https://movielabs.com/omc/rdf/schema/v2.8#', 'omc:');

  SELECT s.schema_json INTO v_schema
  FROM omc_meta.validation_schemas s
  WHERE s.entity_type IN (p_entity_type, v_norm_type)
    AND s.jsonld_context_iri = p_context_iri
    AND s.is_active = true
  LIMIT 1;

  IF v_schema IS NULL THEN
    RETURN;
  END IF;

  v_errors := public.jsonschema_validation_errors(v_schema::json, p_payload::json);
  IF v_errors IS NOT NULL AND array_length(v_errors, 1) > 0 THEN
    RAISE EXCEPTION 'Whole-row JSON-LD validation failed for % (%): %',
      p_entity_iri, p_entity_type, array_to_string(v_errors, ' | ')
      USING ERRCODE = '23514';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION omc_core.task_to_jsonld(t omc_core.tasks)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT jsonb_build_object(
    '@context', e.jsonld_context_iri,
    'data', jsonb_build_array(
      jsonb_strip_nulls(
        jsonb_build_object(
          'id', e.entity_iri,
          'label', NULLIF(e.name, ''),
          'hasTaskType', t.has_task_type,
          'hasTaskStatus', t.has_task_status,
          'hasTaskFunctionalClass', t.has_task_functional_class,
          'hasServiceTaskImplementation', t.has_service_task_implementation,
          'isSkipable', t.is_skipable,
          'priority', t.priority,
          'suspendUntil', to_char(t.suspend_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          'startAt', to_char(t.start_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          'dueAt', to_char(t.due_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          'completedAt', to_char(t.completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          'estimatedHours', t.estimated_hours,
          'actualHours', t.actual_hours,
          'frameRange', t.frame_range,
          'outputData', t.output_data::text,
          'faultName', t.fault_name,
          'faultData', t.fault_data::text
        )
      ) || COALESCE(e.extra_properties, '{}'::jsonb)
    )
  )
  FROM omc_core.entities e
  WHERE e.id = t.entity_id;
$$;

CREATE OR REPLACE FUNCTION omc_core.asset_to_jsonld(a omc_core.assets)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT jsonb_build_object(
    '@context', e.jsonld_context_iri,
    'data', jsonb_build_array(
      jsonb_strip_nulls(
        jsonb_build_object(
          'id', e.entity_iri,
          'label', NULLIF(e.name, '')
        )
      ) || COALESCE(e.extra_properties, '{}'::jsonb)
    )
  )
  FROM omc_core.entities e
  WHERE e.id = a.entity_id;
$$;

CREATE OR REPLACE FUNCTION omc_core.context_to_jsonld(c omc_core.contexts)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT jsonb_build_object(
    '@context', e.jsonld_context_iri,
    'data', jsonb_build_array(
      jsonb_strip_nulls(
        jsonb_build_object(
          'id', e.entity_iri,
          'label', NULLIF(e.name, '')
        )
      ) || COALESCE(e.extra_properties, '{}'::jsonb)
    )
  )
  FROM omc_core.entities e
  WHERE e.id = c.entity_id;
$$;

CREATE OR REPLACE FUNCTION omc_core.participant_to_jsonld(p omc_core.participants)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT jsonb_build_object(
    '@context', e.jsonld_context_iri,
    'data', jsonb_build_array(
      jsonb_strip_nulls(
        jsonb_build_object(
          'id', e.entity_iri,
          'label', NULLIF(e.name, '')
        )
      ) || COALESCE(e.extra_properties, '{}'::jsonb)
    )
  )
  FROM omc_core.entities e
  WHERE e.id = p.entity_id;
$$;

CREATE OR REPLACE FUNCTION omc_core.document_to_jsonld(d omc_core.documents)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT jsonb_build_object(
    '@context', e.jsonld_context_iri,
    'data', jsonb_build_array(
      jsonb_strip_nulls(
        jsonb_build_object(
          'id', e.entity_iri,
          'label', NULLIF(e.name, '')
        )
      ) || COALESCE(e.extra_properties, '{}'::jsonb)
    )
  )
  FROM omc_core.entities e
  WHERE e.id = d.entity_id;
$$;

CREATE OR REPLACE FUNCTION omc_core.creative_work_to_jsonld(cw omc_core.creative_works)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT jsonb_build_object(
    '@context', e.jsonld_context_iri,
    'data', jsonb_build_array(
      jsonb_strip_nulls(
        jsonb_build_object(
          'id', e.entity_iri,
          'label', NULLIF(e.name, '')
        )
      ) || COALESCE(e.extra_properties, '{}'::jsonb)
    )
  )
  FROM omc_core.entities e
  WHERE e.id = cw.entity_id;
$$;

CREATE OR REPLACE FUNCTION omc_core.trg_validate_creative_work_jsonld()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_ent omc_core.entities%ROWTYPE;
BEGIN
  SELECT * INTO v_ent FROM omc_core.entities WHERE id = NEW.entity_id;
  IF FOUND THEN
    PERFORM omc_core.validate_jsonld_row(
      v_ent.entity_type,
      v_ent.jsonld_context_iri,
      v_ent.entity_iri,
      omc_core.creative_work_to_jsonld(NEW)
    );
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_creative_works_jsonld_validate ON omc_core.creative_works;
CREATE TRIGGER trg_creative_works_jsonld_validate
  BEFORE INSERT OR UPDATE ON omc_core.creative_works
  FOR EACH ROW EXECUTE FUNCTION omc_core.trg_validate_creative_work_jsonld();

CREATE OR REPLACE FUNCTION omc_core.trg_validate_entity_parent_jsonld()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_task omc_core.tasks%ROWTYPE;
  v_asset omc_core.assets%ROWTYPE;
  v_context omc_core.contexts%ROWTYPE;
  v_participant omc_core.participants%ROWTYPE;
  v_document omc_core.documents%ROWTYPE;
  v_creative_work omc_core.creative_works%ROWTYPE;
  v_payload jsonb;
BEGIN
  CASE NEW.entity_kind
    WHEN 'task' THEN
      SELECT * INTO v_task FROM omc_core.tasks WHERE entity_id = NEW.id;
      IF FOUND THEN v_payload := omc_core.task_to_jsonld(v_task); END IF;
    WHEN 'asset' THEN
      SELECT * INTO v_document FROM omc_core.documents WHERE entity_id = NEW.id;
      IF FOUND THEN
        v_payload := omc_core.document_to_jsonld(v_document);
      ELSE
        SELECT * INTO v_asset FROM omc_core.assets WHERE entity_id = NEW.id;
        IF FOUND THEN v_payload := omc_core.asset_to_jsonld(v_asset); END IF;
      END IF;
    WHEN 'context' THEN
      SELECT * INTO v_context FROM omc_core.contexts WHERE entity_id = NEW.id;
      IF FOUND THEN v_payload := omc_core.context_to_jsonld(v_context); END IF;
    WHEN 'participant' THEN
      SELECT * INTO v_participant FROM omc_core.participants WHERE entity_id = NEW.id;
      IF FOUND THEN v_payload := omc_core.participant_to_jsonld(v_participant); END IF;
    WHEN 'creative_work' THEN
      SELECT * INTO v_creative_work FROM omc_core.creative_works WHERE entity_id = NEW.id;
      IF FOUND THEN v_payload := omc_core.creative_work_to_jsonld(v_creative_work); END IF;
    ELSE
      RETURN NEW;
  END CASE;

  IF v_payload IS NOT NULL THEN
    PERFORM omc_core.validate_jsonld_row(
      NEW.entity_type,
      NEW.jsonld_context_iri,
      NEW.entity_iri,
      v_payload
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_entities_jsonld_validate ON omc_core.entities;
CREATE TRIGGER trg_entities_jsonld_validate
  AFTER UPDATE OF name, entity_iri, entity_type, jsonld_context_iri, extra_properties
  ON omc_core.entities
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_validate_entity_parent_jsonld();

INSERT INTO omc_core.assets (entity_id, entity_kind)
SELECT d.entity_id, 'asset'
FROM omc_core.documents d
ON CONFLICT (entity_id) DO NOTHING;

ALTER TABLE omc_core.documents
  DROP CONSTRAINT IF EXISTS documents_entity_id_assets_fkey,
  ADD CONSTRAINT documents_entity_id_assets_fkey
    FOREIGN KEY (entity_id) REFERENCES omc_core.assets (entity_id) ON DELETE CASCADE;
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW api.v1_entities
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  e.archived_at,
  e.external_links,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data
FROM omc_core.entities e;

COMMENT ON VIEW api.v1_entities IS E'@primaryKey id';
GRANT SELECT ON api.v1_entities TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_creative_works
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  e.archived_at,
  e.external_links,
  ARRAY[]::text[] AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  omc_core.creative_work_to_jsonld(cw) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.creative_works cw ON cw.entity_id = e.id;

COMMENT ON VIEW api.v1_creative_works IS E'@primaryKey id';
GRANT SELECT ON api.v1_creative_works TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_participants
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  p.role_tier,
  p.is_active,
  e.archived_at,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  omc_core.participant_to_jsonld(
    ROW(
      p.entity_id,
      p.entity_kind,
      NULL::text,
      p.role_tier,
      NULL::text,
      p.is_active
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
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  e.archived_at,
  e.external_links,
  c.sort_order,
  ARRAY[]::text[] AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  omc_core.context_to_jsonld(c) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.contexts c ON c.entity_id = e.id;

COMMENT ON VIEW api.v1_contexts IS E'@primaryKey id';
GRANT SELECT ON api.v1_contexts TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_assets
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  a.r2_object_key,
  e.archived_at,
  e.external_links,
  ARRAY[]::text[] AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  omc_core.asset_to_jsonld(a) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.assets a ON a.entity_id = e.id;

COMMENT ON VIEW api.v1_assets IS E'@primaryKey id';
GRANT SELECT ON api.v1_assets TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_documents
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  a.r2_object_key,
  d.content_json,
  d.content_md,
  e.archived_at,
  e.external_links,
  ARRAY[]::text[] AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  omc_core.document_to_jsonld(
    ROW(
      d.entity_id,
      d.content_json,
      d.content_md,
      NULL::bytea
    )::omc_core.documents
  ) AS as_jsonld
FROM omc_core.documents d
JOIN omc_core.assets a ON a.entity_id = d.entity_id
JOIN omc_core.entities e ON e.id = a.entity_id;

COMMENT ON VIEW api.v1_documents IS E'@primaryKey id';
GRANT SELECT ON api.v1_documents TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_tasks
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  t.priority,
  t.actual_owner_id,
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

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (actual_owner_id) references api.v1_participants (id)';
GRANT SELECT ON api.v1_tasks TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_relationships
WITH (security_invoker = true) AS
SELECT
  r.id,
  r.source_id,
  r.target_id,
  r.predicate_iri,
  r.metadata,
  r.created_by,
  r.created_at
FROM omc_core.relationships r;

COMMENT ON VIEW api.v1_relationships IS E'@primaryKey id\n@foreignKey (source_id) references api.v1_entities (id)\n@foreignKey (target_id) references api.v1_entities (id)';
GRANT SELECT ON api.v1_relationships TO studio_anon, studio_artist, studio_director, studio_admin;

-- migrate:down
DROP VIEW IF EXISTS api.v1_relationships CASCADE;
DROP VIEW IF EXISTS api.v1_tasks CASCADE;
DROP VIEW IF EXISTS api.v1_documents CASCADE;
DROP VIEW IF EXISTS api.v1_assets CASCADE;
DROP VIEW IF EXISTS api.v1_contexts CASCADE;
DROP VIEW IF EXISTS api.v1_participants CASCADE;
DROP VIEW IF EXISTS api.v1_creative_works CASCADE;
DROP VIEW IF EXISTS api.v1_entities CASCADE;

DROP TRIGGER IF EXISTS trg_creative_works_jsonld_validate ON omc_core.creative_works;
DROP FUNCTION IF EXISTS omc_core.trg_validate_creative_work_jsonld();
DROP FUNCTION IF EXISTS omc_core.creative_work_to_jsonld(omc_core.creative_works);
DROP TABLE IF EXISTS omc_core.creative_works CASCADE;

ALTER TABLE omc_core.tasks
  RENAME COLUMN actual_owner_id TO assignee_id;
ALTER TABLE omc_core.tasks
  DROP CONSTRAINT IF EXISTS chk_tasks_priority_non_negative,
  ALTER COLUMN priority DROP DEFAULT,
  ALTER COLUMN priority TYPE text USING (
    CASE priority
      WHEN 0 THEN 'urgent'
      WHEN 1 THEN 'high'
      WHEN 2 THEN 'medium'
      WHEN 3 THEN 'low'
      ELSE 'none'
    END
  ),
  ALTER COLUMN priority SET DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS context_id uuid REFERENCES omc_core.contexts (entity_id);

ALTER TABLE omc_core.relationships
  DROP CONSTRAINT IF EXISTS relationships_predicate_iri_check,
  DROP CONSTRAINT IF EXISTS relationships_source_target_predicate_key,
  RENAME COLUMN predicate_iri TO relationship_type;

ALTER TABLE omc_core.entities
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
