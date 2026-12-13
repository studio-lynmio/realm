-- migrate:up
-- Phase 2: Method B infrastructure columns, Full-IRI SKOS composite FKs, single *_to_jsonld() helpers,
-- BEFORE INSERT OR UPDATE pg_jsonschema triggers, and api.v1_* view expansion (Expand-only, backward-compatible).

-- ============================================================================
-- 1. Extend omc_core.entities with Method B infrastructure columns
-- ============================================================================
ALTER TABLE omc_core.entities
  ADD COLUMN IF NOT EXISTS entity_iri text,
  ADD COLUMN IF NOT EXISTS entity_type text,
  ADD COLUMN IF NOT EXISTS jsonld_context_iri text,
  ADD COLUMN IF NOT EXISTS extra_properties jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS custom_data jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Backfill existing rows deterministically
UPDATE omc_core.entities
SET
  entity_iri = COALESCE(
    entity_iri,
    'https://lynmio.com/entities/' || entity_kind || '/' || id::text
  ),
  entity_type = COALESCE(
    entity_type,
    CASE entity_kind
      WHEN 'task' THEN 'omc:Task'
      WHEN 'asset' THEN 'omc:Asset'
      WHEN 'participant' THEN 'omc:Participant'
      WHEN 'context' THEN 'omc:MediaCreationContext'
      WHEN 'document' THEN 'omc:DigitalDocument'
      WHEN 'distribution_channel' THEN 'omd:DistributionChannel'
      ELSE 'omc:Asset'
    END
  ),
  jsonld_context_iri = COALESCE(
    jsonld_context_iri,
    'https://lynmio.com/contexts/v1.0/realm.jsonld'
  )
WHERE entity_iri IS NULL OR entity_type IS NULL OR jsonld_context_iri IS NULL;

SET CONSTRAINTS ALL IMMEDIATE;

ALTER TABLE omc_core.entities
  ALTER COLUMN entity_iri SET NOT NULL,
  ALTER COLUMN entity_type SET NOT NULL,
  ALTER COLUMN jsonld_context_iri SET NOT NULL,
  ALTER COLUMN jsonld_context_iri SET DEFAULT 'https://lynmio.com/contexts/v1.0/realm.jsonld';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_entities_entity_iri'
  ) THEN
    ALTER TABLE omc_core.entities
      ADD CONSTRAINT uq_entities_entity_iri UNIQUE (entity_iri);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_entities_extra_props_clean'
  ) THEN
    ALTER TABLE omc_core.entities
      ADD CONSTRAINT chk_entities_extra_props_clean CHECK (
        jsonb_typeof(extra_properties) = 'object'
        AND NOT (
          extra_properties ?| ARRAY[
            '@context', '@id', '@type', 'id', 'label',
            'hasTaskType', 'hasTaskStatus', 'hasTaskFunctionalClass',
            'hasServiceTaskImplementation', 'hasAssetFunctionalClass',
            'hasAssetStructuralClass', 'hasContextType', 'hasParticipantType',
            'isSkipable', 'suspendUntil', 'startAt', 'dueAt', 'completedAt',
            'estimatedHours', 'actualHours', 'frameRange', 'outputData',
            'faultName', 'faultData'
          ]
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_entities_custom_data_obj'
  ) THEN
    ALTER TABLE omc_core.entities
      ADD CONSTRAINT chk_entities_custom_data_obj CHECK (
        jsonb_typeof(custom_data) = 'object'
      );
  END IF;
END $$;

-- Preserve legacy INSERTs omitting entity_iri / entity_type / jsonld_context_iri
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
      WHEN 'document' THEN 'omc:DigitalDocument'
      WHEN 'distribution_channel' THEN 'omd:DistributionChannel'
      ELSE 'omc:Asset'
    END;
  END IF;

  IF NEW.jsonld_context_iri IS NULL THEN
    NEW.jsonld_context_iri := 'https://lynmio.com/contexts/v1.0/realm.jsonld';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_entities_method_b_defaults ON omc_core.entities;
CREATE TRIGGER trg_entities_method_b_defaults
  BEFORE INSERT ON omc_core.entities
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.trg_entities_method_b_defaults();

-- ============================================================================
-- 2. Extend all 6 entity sub-tables (verbatim ontology names + Full-IRI SKOS FKs)
-- ============================================================================

-- 2.1 omc_core.tasks
ALTER TABLE omc_core.tasks
  ADD COLUMN IF NOT EXISTS has_task_type_scheme_iri text NOT NULL
    DEFAULT 'https://lynmio.com/ontology/TaskTypeScheme',
  ADD COLUMN IF NOT EXISTS has_task_type text NOT NULL
    DEFAULT 'https://lynmio.com/ontology/abstract_task',
  ADD COLUMN IF NOT EXISTS has_task_status_scheme_iri text NOT NULL
    DEFAULT 'https://lynmio.com/ontology/TaskStatusScheme',
  ADD COLUMN IF NOT EXISTS has_task_status text NOT NULL
    DEFAULT 'https://lynmio.com/ontology/task_status_created',
  ADD COLUMN IF NOT EXISTS has_task_functional_class_scheme_iri text NOT NULL
    DEFAULT 'https://lynmio.com/ontology/TaskFunctionalClassScheme',
  ADD COLUMN IF NOT EXISTS has_task_functional_class text,
  ADD COLUMN IF NOT EXISTS has_service_task_impl_scheme_iri text NOT NULL
    DEFAULT 'https://lynmio.com/ontology/ServiceTaskImplementationScheme',
  ADD COLUMN IF NOT EXISTS has_service_task_implementation text;

-- Backfill tasks from legacy columns (only valid SKOS IRIs)
UPDATE omc_core.tasks t
SET
  has_task_type = COALESCE(
    (
      SELECT sc.concept_iri
      FROM omc_meta.skos_concepts sc
      WHERE sc.scheme_iri = 'https://lynmio.com/ontology/TaskTypeScheme'
        AND sc.notation = t.task_structural_class
      LIMIT 1
    ),
    'https://lynmio.com/ontology/abstract_task'
  ),
  has_task_status = COALESCE(
    (
      SELECT sc.concept_iri
      FROM omc_core.entities e
      JOIN omc_meta.skos_concepts sc
        ON sc.scheme_iri = 'https://lynmio.com/ontology/TaskStatusScheme'
       AND sc.notation = e.status
      WHERE e.id = t.entity_id
      LIMIT 1
    ),
    'https://lynmio.com/ontology/task_status_created'
  ),
  has_task_functional_class = (
    SELECT sc.concept_iri
    FROM omc_meta.skos_concepts sc
    WHERE sc.scheme_iri = 'https://lynmio.com/ontology/TaskFunctionalClassScheme'
      AND sc.notation = t.task_functional_class
    LIMIT 1
  ),
  has_service_task_implementation = (
    SELECT sc.concept_iri
    FROM omc_meta.skos_concepts sc
    WHERE sc.scheme_iri = 'https://lynmio.com/ontology/ServiceTaskImplementationScheme'
      AND sc.notation = t.service_connector_type
    LIMIT 1
  );

SET CONSTRAINTS ALL IMMEDIATE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tasks_type_scheme') THEN
    ALTER TABLE omc_core.tasks
      ADD CONSTRAINT chk_tasks_type_scheme
        CHECK (has_task_type_scheme_iri = 'https://lynmio.com/ontology/TaskTypeScheme'),
      ADD CONSTRAINT chk_tasks_status_scheme
        CHECK (has_task_status_scheme_iri = 'https://lynmio.com/ontology/TaskStatusScheme'),
      ADD CONSTRAINT chk_tasks_func_cls_scheme
        CHECK (has_task_functional_class_scheme_iri = 'https://lynmio.com/ontology/TaskFunctionalClassScheme'),
      ADD CONSTRAINT chk_tasks_svc_impl_scheme
        CHECK (has_service_task_impl_scheme_iri = 'https://lynmio.com/ontology/ServiceTaskImplementationScheme'),
      ADD CONSTRAINT fk_tasks_has_task_type
        FOREIGN KEY (has_task_type_scheme_iri, has_task_type)
        REFERENCES omc_meta.skos_concepts (scheme_iri, concept_iri),
      ADD CONSTRAINT fk_tasks_has_task_status
        FOREIGN KEY (has_task_status_scheme_iri, has_task_status)
        REFERENCES omc_meta.skos_concepts (scheme_iri, concept_iri),
      ADD CONSTRAINT fk_tasks_has_task_func_cls
        FOREIGN KEY (has_task_functional_class_scheme_iri, has_task_functional_class)
        REFERENCES omc_meta.skos_concepts (scheme_iri, concept_iri),
      ADD CONSTRAINT fk_tasks_has_svc_impl
        FOREIGN KEY (has_service_task_impl_scheme_iri, has_service_task_implementation)
        REFERENCES omc_meta.skos_concepts (scheme_iri, concept_iri);
  END IF;
END $$;

-- 2.2 omc_core.assets
ALTER TABLE omc_core.assets
  ADD COLUMN IF NOT EXISTS has_asset_func_class_scheme_iri text NOT NULL
    DEFAULT 'https://lynmio.com/ontology/AssetFunctionalClassScheme',
  ADD COLUMN IF NOT EXISTS has_asset_functional_class text,
  ADD COLUMN IF NOT EXISTS has_asset_struct_class_scheme_iri text NOT NULL
    DEFAULT 'https://lynmio.com/ontology/AssetStructuralClassScheme',
  ADD COLUMN IF NOT EXISTS has_asset_structural_class text;

UPDATE omc_core.assets a
SET has_asset_functional_class = CASE a.asset_type
  WHEN 'character' THEN 'https://lynmio.com/ontology/fc_production_character'
  WHEN 'prop' THEN 'https://lynmio.com/ontology/fc_production_prop'
  WHEN 'environment' THEN 'https://lynmio.com/ontology/fc_production_set_dressing'
  WHEN 'rig' THEN 'https://lynmio.com/ontology/fc_cg_rig'
  WHEN 'model' THEN 'https://lynmio.com/ontology/fc_cg_model'
  WHEN 'shader' THEN 'https://lynmio.com/ontology/fc_shader'
  WHEN 'material' THEN 'https://lynmio.com/ontology/fc_material'
  WHEN 'shot' THEN 'https://lynmio.com/ontology/fc_shot'
  WHEN 'audio' THEN 'https://lynmio.com/ontology/fc_audio_track'
  ELSE NULL
END
WHERE has_asset_functional_class IS NULL;

SET CONSTRAINTS ALL IMMEDIATE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_assets_func_cls_scheme') THEN
    ALTER TABLE omc_core.assets
      ADD CONSTRAINT chk_assets_func_cls_scheme
        CHECK (has_asset_func_class_scheme_iri = 'https://lynmio.com/ontology/AssetFunctionalClassScheme'),
      ADD CONSTRAINT chk_assets_struct_cls_scheme
        CHECK (has_asset_struct_class_scheme_iri = 'https://lynmio.com/ontology/AssetStructuralClassScheme'),
      ADD CONSTRAINT fk_assets_has_func_cls
        FOREIGN KEY (has_asset_func_class_scheme_iri, has_asset_functional_class)
        REFERENCES omc_meta.skos_concepts (scheme_iri, concept_iri),
      ADD CONSTRAINT fk_assets_has_struct_cls
        FOREIGN KEY (has_asset_struct_class_scheme_iri, has_asset_structural_class)
        REFERENCES omc_meta.skos_concepts (scheme_iri, concept_iri);
  END IF;
END $$;

-- 2.3 omc_core.contexts
ALTER TABLE omc_core.contexts
  ADD COLUMN IF NOT EXISTS has_context_type_scheme_iri text NOT NULL
    DEFAULT 'https://lynmio.com/ontology/ContextTypeScheme',
  ADD COLUMN IF NOT EXISTS has_context_type text NOT NULL
    DEFAULT 'https://lynmio.com/ontology/production_context';

UPDATE omc_core.contexts c
SET has_context_type = CASE c.context_type
  WHEN 'concept' THEN 'https://lynmio.com/ontology/concept_context'
  WHEN 'narrative' THEN 'https://lynmio.com/ontology/narrative_context'
  WHEN 'episode' THEN 'https://lynmio.com/ontology/narrative_context'
  WHEN 'shot' THEN 'https://lynmio.com/ontology/narrative_scene_context'
  WHEN 'sequence' THEN 'https://lynmio.com/ontology/editorial_sequence_context'
  WHEN 'shoot_day' THEN 'https://lynmio.com/ontology/shoot_day_context'
  ELSE 'https://lynmio.com/ontology/production_context'
END;

SET CONSTRAINTS ALL IMMEDIATE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contexts_type_scheme') THEN
    ALTER TABLE omc_core.contexts
      ADD CONSTRAINT chk_contexts_type_scheme
        CHECK (has_context_type_scheme_iri = 'https://lynmio.com/ontology/ContextTypeScheme'),
      ADD CONSTRAINT fk_contexts_has_type
        FOREIGN KEY (has_context_type_scheme_iri, has_context_type)
        REFERENCES omc_meta.skos_concepts (scheme_iri, concept_iri);
  END IF;
END $$;

-- 2.4 omc_core.participants (optional Full IRI, no SKOS FK per spec)
ALTER TABLE omc_core.participants
  ADD COLUMN IF NOT EXISTS has_participant_type text;

-- 2.5 omc_core.documents & omc_core.distribution_channels inherit Method B cols from omc_core.entities

-- ============================================================================
-- 3. Six single STABLE JSON-LD assembly functions (naming-conventions.md §4)
--    Always strip NULL fixed cols and COALESCE extra_properties to '{}'::jsonb.
-- ============================================================================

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
          'label', NULLIF(e.name, ''),
          'hasAssetFunctionalClass', a.has_asset_functional_class,
          'hasAssetStructuralClass', a.has_asset_structural_class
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
          'label', NULLIF(e.name, ''),
          'hasContextType', c.has_context_type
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
          'label', NULLIF(e.name, ''),
          'hasParticipantType', p.has_participant_type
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

CREATE OR REPLACE FUNCTION omc_core.distribution_channel_to_jsonld(dc omc_core.distribution_channels)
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
  WHERE e.id = dc.entity_id;
$$;

-- ============================================================================
-- 4. BEFORE INSERT OR UPDATE whole-row pg_jsonschema validation triggers
--    (Strictly reuses the single *_to_jsonld(NEW) helper; OWL reasoning OFF)
-- ============================================================================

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
BEGIN
  IF p_payload IS NULL THEN
    RETURN;
  END IF;

  SELECT s.schema_json INTO v_schema
  FROM omc_meta.validation_schemas s
  WHERE s.entity_type = p_entity_type
    AND s.jsonld_context_iri = p_context_iri
    AND s.is_active = true;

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

CREATE OR REPLACE FUNCTION omc_core.trg_validate_task_jsonld()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_ent omc_core.entities%ROWTYPE;
BEGIN
  SELECT * INTO v_ent FROM omc_core.entities WHERE id = NEW.entity_id;
  IF FOUND THEN
    PERFORM omc_core.validate_jsonld_row(v_ent.entity_type, v_ent.jsonld_context_iri, v_ent.entity_iri, omc_core.task_to_jsonld(NEW));
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION omc_core.trg_validate_asset_jsonld()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_ent omc_core.entities%ROWTYPE;
BEGIN
  SELECT * INTO v_ent FROM omc_core.entities WHERE id = NEW.entity_id;
  IF FOUND THEN
    PERFORM omc_core.validate_jsonld_row(v_ent.entity_type, v_ent.jsonld_context_iri, v_ent.entity_iri, omc_core.asset_to_jsonld(NEW));
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION omc_core.trg_validate_context_jsonld()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_ent omc_core.entities%ROWTYPE;
BEGIN
  SELECT * INTO v_ent FROM omc_core.entities WHERE id = NEW.entity_id;
  IF FOUND THEN
    PERFORM omc_core.validate_jsonld_row(v_ent.entity_type, v_ent.jsonld_context_iri, v_ent.entity_iri, omc_core.context_to_jsonld(NEW));
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION omc_core.trg_validate_participant_jsonld()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_ent omc_core.entities%ROWTYPE;
BEGIN
  SELECT * INTO v_ent FROM omc_core.entities WHERE id = NEW.entity_id;
  IF FOUND THEN
    PERFORM omc_core.validate_jsonld_row(v_ent.entity_type, v_ent.jsonld_context_iri, v_ent.entity_iri, omc_core.participant_to_jsonld(NEW));
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION omc_core.trg_validate_document_jsonld()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_ent omc_core.entities%ROWTYPE;
BEGIN
  SELECT * INTO v_ent FROM omc_core.entities WHERE id = NEW.entity_id;
  IF FOUND THEN
    PERFORM omc_core.validate_jsonld_row(v_ent.entity_type, v_ent.jsonld_context_iri, v_ent.entity_iri, omc_core.document_to_jsonld(NEW));
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION omc_core.trg_validate_distribution_channel_jsonld()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_ent omc_core.entities%ROWTYPE;
BEGIN
  SELECT * INTO v_ent FROM omc_core.entities WHERE id = NEW.entity_id;
  IF FOUND THEN
    PERFORM omc_core.validate_jsonld_row(v_ent.entity_type, v_ent.jsonld_context_iri, v_ent.entity_iri, omc_core.distribution_channel_to_jsonld(NEW));
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_tasks_jsonld_validate ON omc_core.tasks;
CREATE TRIGGER trg_tasks_jsonld_validate
  BEFORE INSERT OR UPDATE ON omc_core.tasks
  FOR EACH ROW EXECUTE FUNCTION omc_core.trg_validate_task_jsonld();

DROP TRIGGER IF EXISTS trg_assets_jsonld_validate ON omc_core.assets;
CREATE TRIGGER trg_assets_jsonld_validate
  BEFORE INSERT OR UPDATE ON omc_core.assets
  FOR EACH ROW EXECUTE FUNCTION omc_core.trg_validate_asset_jsonld();

DROP TRIGGER IF EXISTS trg_contexts_jsonld_validate ON omc_core.contexts;
CREATE TRIGGER trg_contexts_jsonld_validate
  BEFORE INSERT OR UPDATE ON omc_core.contexts
  FOR EACH ROW EXECUTE FUNCTION omc_core.trg_validate_context_jsonld();

DROP TRIGGER IF EXISTS trg_participants_jsonld_validate ON omc_core.participants;
CREATE TRIGGER trg_participants_jsonld_validate
  BEFORE INSERT OR UPDATE ON omc_core.participants
  FOR EACH ROW EXECUTE FUNCTION omc_core.trg_validate_participant_jsonld();

DROP TRIGGER IF EXISTS trg_documents_jsonld_validate ON omc_core.documents;
CREATE TRIGGER trg_documents_jsonld_validate
  BEFORE INSERT OR UPDATE ON omc_core.documents
  FOR EACH ROW EXECUTE FUNCTION omc_core.trg_validate_document_jsonld();

DROP TRIGGER IF EXISTS trg_dist_channels_jsonld_validate ON omc_core.distribution_channels;
CREATE TRIGGER trg_dist_channels_jsonld_validate
  BEFORE INSERT OR UPDATE ON omc_core.distribution_channels
  FOR EACH ROW EXECUTE FUNCTION omc_core.trg_validate_distribution_channel_jsonld();

-- Parent-table AFTER UPDATE trigger so updates solely on omc_core.entities cannot bypass validation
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
  v_channel omc_core.distribution_channels%ROWTYPE;
  v_payload jsonb;
BEGIN
  CASE NEW.entity_kind
    WHEN 'task' THEN
      SELECT * INTO v_task FROM omc_core.tasks WHERE entity_id = NEW.id;
      IF FOUND THEN v_payload := omc_core.task_to_jsonld(v_task); END IF;
    WHEN 'asset' THEN
      SELECT * INTO v_asset FROM omc_core.assets WHERE entity_id = NEW.id;
      IF FOUND THEN v_payload := omc_core.asset_to_jsonld(v_asset); END IF;
    WHEN 'context' THEN
      SELECT * INTO v_context FROM omc_core.contexts WHERE entity_id = NEW.id;
      IF FOUND THEN v_payload := omc_core.context_to_jsonld(v_context); END IF;
    WHEN 'participant' THEN
      SELECT * INTO v_participant FROM omc_core.participants WHERE entity_id = NEW.id;
      IF FOUND THEN v_payload := omc_core.participant_to_jsonld(v_participant); END IF;
    WHEN 'document' THEN
      SELECT * INTO v_document FROM omc_core.documents WHERE entity_id = NEW.id;
      IF FOUND THEN v_payload := omc_core.document_to_jsonld(v_document); END IF;
    WHEN 'distribution_channel' THEN
      SELECT * INTO v_channel FROM omc_core.distribution_channels WHERE entity_id = NEW.id;
      IF FOUND THEN v_payload := omc_core.distribution_channel_to_jsonld(v_channel); END IF;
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

-- ============================================================================
-- 5. Column-level SELECT grants for new Method B columns
-- ============================================================================
GRANT SELECT (
  entity_iri, entity_type, jsonld_context_iri, extra_properties, custom_data
) ON omc_core.entities TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  has_task_type_scheme_iri, has_task_type,
  has_task_status_scheme_iri, has_task_status,
  has_task_functional_class_scheme_iri, has_task_functional_class,
  has_service_task_impl_scheme_iri, has_service_task_implementation
) ON omc_core.tasks TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  has_asset_func_class_scheme_iri, has_asset_functional_class,
  has_asset_struct_class_scheme_iri, has_asset_structural_class
) ON omc_core.assets TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  has_context_type_scheme_iri, has_context_type
) ON omc_core.contexts TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT SELECT (
  has_participant_type
) ON omc_core.participants TO studio_anon, studio_artist, studio_director, studio_admin;

-- ============================================================================
-- 6. Expand api.v1_* views (security_invoker = true, keep existing cols & Smart Tags)
--    Note: v1_tasks, v1_assets, v1_contexts, v1_documents, and v1_distribution_channels
--    reference omc_core.compute_entity_lenses(uuid) and are expanded unconditionally by
--    db/functions/0005_lens_predicate_rpcs.sql right after migrations run.
-- ============================================================================

CREATE OR REPLACE VIEW api.v1_participants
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

GRANT SELECT ON api.v1_participants
TO studio_anon, studio_artist, studio_director, studio_admin;
