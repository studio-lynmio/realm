-- ============================================================================
-- 0005_lens_predicate_rpcs.sql
-- Pure OMC v2.8 SKOS Taxonomy & Sidebar Lens Predicates
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Internal Recursive Lens Computation Helper (Cycle-Guarded)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION omc_core.compute_entity_lenses_internal(
  p_entity_id uuid,
  p_visited uuid[] DEFAULT '{}'
)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = omc_core, omc_meta, public, pg_temp
AS $$
DECLARE
  v_kind text;
  v_entity_type text;
  v_extra_props jsonb;
  v_custom_data jsonb;
  v_lenses text[] := ARRAY[]::text[];
  v_infra_lenses text[] := ARRAY[]::text[];
  v_context_id uuid;
  v_asset_fc text;
  v_task_functional_class text;
  v_task_structural_class text;
  v_context_type text;
  v_upstream_id uuid;
  v_doc_lenses text[];
  v_is_document boolean := false;
BEGIN
  IF p_entity_id IS NULL OR p_entity_id = ANY(p_visited) THEN
    RETURN ARRAY[]::text[];
  END IF;

  p_visited := array_append(p_visited, p_entity_id);

  SELECT entity_kind, entity_type, extra_properties, custom_data
    INTO v_kind, v_entity_type, v_extra_props, v_custom_data
  FROM omc_core.entities
  WHERE id = p_entity_id;

  IF NOT FOUND THEN
    RETURN ARRAY[]::text[];
  END IF;

  -- 1. Determine primary context for this entity (if any) via graph edge
  IF v_kind = 'context' THEN
    v_context_id := p_entity_id;
  ELSE
    SELECT r.target_id INTO v_context_id
    FROM omc_core.relationships r
    JOIN omc_core.contexts c ON c.entity_id = r.target_id
    WHERE r.source_id = p_entity_id
      AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext'
    LIMIT 1;
  END IF;

  IF v_kind = 'task' THEN
    SELECT
      COALESCE(
        sc_fn.notation,
        replace(t.has_task_functional_class, 'https://lynmio.com/ontology/', ''),
        CASE WHEN COALESCE((v_custom_data->>'is_review')::boolean, false) THEN 'review' ELSE v_custom_data->>'task_functional_class' END
      ),
      COALESCE(sc_tp.notation, replace(t.has_task_type, 'https://lynmio.com/ontology/', ''))
    INTO v_task_functional_class, v_task_structural_class
    FROM omc_core.tasks t
    LEFT JOIN omc_meta.skos_concepts sc_fn ON sc_fn.concept_iri = t.has_task_functional_class
    LEFT JOIN omc_meta.skos_concepts sc_tp ON sc_tp.concept_iri = t.has_task_type
    WHERE t.entity_id = p_entity_id;
  END IF;

  -- 2. Inspect Context tree (if context exists) to resolve Infrastructure boundaries
  IF v_context_id IS NOT NULL THEN
    WITH RECURSIVE ctx_tree AS (
      SELECT
        c.entity_id,
        replace(COALESCE(ce.extra_properties->>'hasContextType', ''), 'https://lynmio.com/ontology/', '') AS ctx_type,
        1 AS depth
      FROM omc_core.contexts c
      JOIN omc_core.entities ce ON ce.id = c.entity_id
      WHERE c.entity_id = v_context_id

      UNION ALL

      SELECT
        p.entity_id,
        replace(COALESCE(pe.extra_properties->>'hasContextType', ''), 'https://lynmio.com/ontology/', '') AS ctx_type,
        t.depth + 1
      FROM ctx_tree t
      JOIN omc_core.relationships r
        ON r.target_id = t.entity_id
       AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent'
      JOIN omc_core.contexts p ON p.entity_id = r.source_id
      JOIN omc_core.entities pe ON pe.id = p.entity_id
      WHERE t.depth < 20
    )
    SELECT COALESCE(array_agg(DISTINCT ld.lens_key ORDER BY ld.lens_key), ARRAY[]::text[])
    INTO v_infra_lenses
    FROM ctx_tree ct
    JOIN app.lens_definitions ld ON ld.is_enabled = true
                                     AND ld.context_types @> ARRAY[ct.ctx_type]
                                     AND (ld.group_kind = 'extensible' OR ld.lens_key LIKE 'infra:%');
  END IF;

  -- 3. Compute lenses based on entity_kind
  IF v_kind = 'creative_work' THEN
    v_lenses := array_append(v_lenses, 'creative_development');

  ELSIF v_kind = 'context' THEN
    v_context_type := replace(COALESCE(v_extra_props->>'hasContextType', ''), 'https://lynmio.com/ontology/', '');

    IF v_infra_lenses IS NOT NULL AND array_length(v_infra_lenses, 1) > 0 THEN
      v_lenses := v_infra_lenses;
    ELSE
      IF v_context_type IN ('narrative_arc', 'narrative_scene', 'narrative_arc_context', 'narrative_scene_context', 'narrative_context', 'concept_context') THEN
        v_lenses := array_append(v_lenses, 'creative_development');
      ELSIF v_context_type IN ('sequence', 'shot', 'virtual_stage', 'shot_context', 'sequence_context', 'virtual_stage_context') THEN
        v_lenses := array_append(v_lenses, 'shot_creation');
      ELSIF v_context_type IN ('editorial_sequence', 'reel', 'editorial_sequence_context', 'reel_context') THEN
        v_lenses := array_append(v_lenses, 'post_production');
      END IF;

      IF EXISTS (
        SELECT 1
        FROM omc_core.relationships r
        JOIN omc_core.entities ae ON ae.id = r.source_id
        WHERE r.target_id = p_entity_id
          AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext'
          AND ae.entity_kind = 'asset'
          AND replace(COALESCE(ae.extra_properties->>'hasAssetFunctionalClass', ''), 'https://lynmio.com/ontology/', '') LIKE 'fc_production%'
      ) THEN
        v_lenses := array_append(v_lenses, 'asset_creation');
      END IF;
    END IF;

  ELSIF v_kind = 'asset' THEN
    SELECT EXISTS (SELECT 1 FROM omc_core.documents d WHERE d.entity_id = p_entity_id)
      INTO v_is_document;

    IF v_is_document THEN
      SELECT array_agg(DISTINCT target_lens)
      INTO v_doc_lenses
      FROM (
        SELECT unnest(omc_core.compute_entity_lenses_internal(r.target_id, p_visited)) AS target_lens
        FROM omc_core.relationships r
        WHERE r.source_id = p_entity_id
          AND r.predicate_iri = 'http://purl.org/dc/terms/subject'
      ) sub;

      IF v_doc_lenses IS NOT NULL AND array_length(v_doc_lenses, 1) > 0 THEN
        v_lenses := v_lenses || v_doc_lenses;
      ELSIF v_context_id IS NOT NULL THEN
        v_lenses := v_lenses || omc_core.compute_entity_lenses_internal(v_context_id, p_visited);
      END IF;
    ELSE
      v_asset_fc := replace(COALESCE(v_extra_props->>'hasAssetFunctionalClass', ''), 'https://lynmio.com/ontology/', '');
      IF v_asset_fc LIKE 'fc_creative%' OR v_asset_fc IN ('fc_script', 'fc_storyboard', 'fc_concept_art') THEN
        v_lenses := array_append(v_lenses, 'creative_development');
      ELSIF v_asset_fc LIKE 'fc_production%' OR v_asset_fc LIKE 'fc_cg%' OR v_asset_fc IN ('fc_shader', 'fc_material', 'fc_rig', 'fc_model') THEN
        v_lenses := array_append(v_lenses, 'asset_creation');
      ELSIF v_asset_fc LIKE 'fc_shot%' OR v_asset_fc IN ('fc_render_output', 'fc_fx_cache', 'fc_camera_rig') THEN
        v_lenses := array_append(v_lenses, 'shot_creation');
      ELSIF v_asset_fc LIKE 'fc_post%' OR v_asset_fc IN ('fc_audio_track', 'fc_distribution_package') THEN
        v_lenses := array_append(v_lenses, 'post_production');
      ELSIF v_asset_fc LIKE 'fc_rd%' THEN
        v_lenses := array_append(v_lenses, 'rnd');
      ELSIF v_asset_fc LIKE 'fc_infra%' THEN
        IF v_infra_lenses IS NOT NULL AND array_length(v_infra_lenses, 1) > 0 THEN
          v_lenses := v_lenses || v_infra_lenses;
        END IF;
      END IF;
    END IF;

  ELSIF v_kind = 'task' THEN
    IF v_task_functional_class = 'review' THEN
      SELECT r.target_id INTO v_upstream_id
      FROM omc_core.relationships r
      JOIN omc_core.tasks ut ON ut.entity_id = r.target_id
      WHERE r.source_id = p_entity_id
        AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isDerivationOf'
      LIMIT 1;

      IF v_upstream_id IS NOT NULL THEN
        v_lenses := omc_core.compute_entity_lenses_internal(v_upstream_id, p_visited);
      ELSE
        SELECT r.target_id INTO v_upstream_id
        FROM omc_core.relationships r
        JOIN omc_core.tasks pt ON pt.entity_id = r.target_id
        WHERE r.source_id = p_entity_id
          AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
        LIMIT 1;

        IF v_upstream_id IS NOT NULL THEN
          v_lenses := omc_core.compute_entity_lenses_internal(v_upstream_id, p_visited);
        ELSIF v_context_id IS NOT NULL THEN
          v_lenses := omc_core.compute_entity_lenses_internal(v_context_id, p_visited);
        END IF;
      END IF;

    ELSIF v_task_functional_class = 'compositing' THEN
      IF v_context_id IS NOT NULL THEN
        WITH RECURSIVE ctx_tree AS (
          SELECT
            c.entity_id,
            replace(COALESCE(ce.extra_properties->>'hasContextType', ''), 'https://lynmio.com/ontology/', '') AS ctx_type,
            1 AS depth
          FROM omc_core.contexts c
          JOIN omc_core.entities ce ON ce.id = c.entity_id
          WHERE c.entity_id = v_context_id

          UNION ALL

          SELECT
            p.entity_id,
            replace(COALESCE(pe.extra_properties->>'hasContextType', ''), 'https://lynmio.com/ontology/', '') AS ctx_type,
            t.depth + 1
          FROM ctx_tree t
          JOIN omc_core.relationships r
            ON r.target_id = t.entity_id
           AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent'
          JOIN omc_core.contexts p ON p.entity_id = r.source_id
          JOIN omc_core.entities pe ON pe.id = p.entity_id
          WHERE t.depth < 20
        )
        SELECT ctx_type
        INTO v_context_type
        FROM ctx_tree
        WHERE ctx_type IN (
          'shot', 'sequence', 'virtual_stage', 'shot_context', 'sequence_context', 'virtual_stage_context',
          'editorial_sequence', 'reel', 'episode', 'editorial_sequence_context', 'reel_context', 'narrative_context'
        )
        ORDER BY depth ASC
        LIMIT 1;

        IF v_context_type IN ('shot', 'sequence', 'virtual_stage', 'shot_context', 'sequence_context', 'virtual_stage_context') THEN
          v_lenses := array_append(v_lenses, 'shot_creation');
        ELSIF v_context_type IN ('editorial_sequence', 'reel', 'episode', 'editorial_sequence_context', 'reel_context', 'narrative_context') THEN
          v_lenses := array_append(v_lenses, 'post_production');
        ELSE
          v_lenses := array_append(v_lenses, 'shot_creation');
        END IF;
      ELSE
        v_lenses := array_append(v_lenses, 'shot_creation');
      END IF;

    ELSE
      IF v_task_functional_class IN ('writing', 'concept_art', 'storyboarding', 'script_writing', 'narrative_design') THEN
        v_lenses := array_append(v_lenses, 'creative_development');
      ELSIF v_task_functional_class IN ('modeling', 'rigging', 'lookdev', 'texturing', 'grooming') THEN
        v_lenses := array_append(v_lenses, 'asset_creation');
      ELSIF v_task_functional_class IN ('layout', 'animation', 'mocap_cleanup', 'lighting', 'fx', 'rendering') THEN
        v_lenses := array_append(v_lenses, 'shot_creation');
      ELSIF v_task_functional_class IN ('editorial', 'color_grading', 'sound_mixing', 'distribution') THEN
        v_lenses := array_append(v_lenses, 'post_production');
      ELSIF v_task_functional_class IN ('pipeline_dev', 'tool_dev', 'automation', 'ci_automation') THEN
        v_lenses := array_append(v_lenses, 'rnd');
      END IF;
    END IF;

    IF v_task_structural_class = 'service_task' THEN
      v_lenses := array_append(v_lenses, 'rnd');
    END IF;

    IF EXISTS (
      SELECT 1
      FROM omc_core.relationships r
      JOIN omc_core.entities ae ON (
        (r.source_id = ae.id AND r.target_id = p_entity_id) OR
        (r.target_id = ae.id AND r.source_id = p_entity_id)
      )
      WHERE r.predicate_iri IN ('http://www.w3.org/ns/prov#wasGeneratedBy', 'http://www.w3.org/ns/prov#used')
        AND ae.entity_kind = 'asset'
        AND replace(COALESCE(ae.extra_properties->>'hasAssetFunctionalClass', ''), 'https://lynmio.com/ontology/', '') LIKE 'fc_rd%'
    ) THEN
      v_lenses := array_append(v_lenses, 'rnd');
    END IF;
  END IF;

  -- 4. Hard omc:Infrastructure isolation
  IF v_infra_lenses IS NOT NULL AND array_length(v_infra_lenses, 1) > 0 THEN
    RETURN (
      SELECT COALESCE(array_agg(DISTINCT l ORDER BY l), ARRAY[]::text[])
      FROM unnest(v_lenses || v_infra_lenses) AS l
      WHERE l = 'rnd' OR l = ANY(v_infra_lenses)
    );
  END IF;

  -- 5. Return deduplicated, deterministically sorted array
  RETURN (
    SELECT COALESCE(array_agg(DISTINCT l ORDER BY l), ARRAY[]::text[])
    FROM unnest(v_lenses) AS l
    WHERE l IS NOT NULL AND l <> ''
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Public Stable Lens Predicate Entrypoint
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION omc_core.compute_entity_lenses(
  p_entity_id uuid
)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = omc_core, public, pg_temp
AS $$
BEGIN
  RETURN omc_core.compute_entity_lenses_internal(p_entity_id, ARRAY[]::uuid[]);
END;
$$;

GRANT EXECUTE ON FUNCTION omc_core.compute_entity_lenses_internal(uuid, uuid[])
  TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT EXECUTE ON FUNCTION omc_core.compute_entity_lenses(uuid)
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- ----------------------------------------------------------------------------
-- 3. Lens Definitions API View
-- ----------------------------------------------------------------------------

CREATE OR REPLACE VIEW api.v1_lens_definitions
WITH (security_invoker = true) AS
SELECT
  lens_key,
  display_name,
  group_kind,
  anchor_omc_class,
  context_types,
  sort_order,
  is_enabled
FROM app.lens_definitions
WHERE is_enabled = true
ORDER BY sort_order ASC;

COMMENT ON VIEW api.v1_lens_definitions IS E'@primaryKey lens_key';

GRANT SELECT ON api.v1_lens_definitions
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- ----------------------------------------------------------------------------
-- 4. Recreate Pure OMC Core API Views with lens_keys column exposed
-- ----------------------------------------------------------------------------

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
  COALESCE(ui.external_links, '[]'::jsonb) AS external_links,
  omc_core.compute_entity_lenses(e.id) AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  omc_core.creative_work_to_jsonld(cw) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.creative_works cw ON cw.entity_id = e.id
LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id;

COMMENT ON VIEW api.v1_creative_works IS E'@primaryKey id';
GRANT SELECT ON api.v1_creative_works TO studio_anon, studio_artist, studio_director, studio_admin;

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
  COALESCE(ui.external_links, '[]'::jsonb) AS external_links,
  COALESCE(ui.sort_order, 1000::double precision) AS sort_order,
  omc_core.compute_entity_lenses(e.id) AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  omc_core.context_to_jsonld(c) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.contexts c ON c.entity_id = e.id
LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id;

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
  COALESCE(ui.external_links, '[]'::jsonb) AS external_links,
  omc_core.compute_entity_lenses(e.id) AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  omc_core.asset_to_jsonld(a) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.assets a ON a.entity_id = e.id
LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id;

COMMENT ON VIEW api.v1_assets IS E'@primaryKey id';
GRANT SELECT ON api.v1_assets TO studio_anon, studio_artist, studio_director, studio_admin;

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
  COALESCE(ui.sort_order, 1000::double precision) AS sort_order,
  e.archived_at,
  ps.defer_until,
  ps.planned_at,
  COALESCE(ui.external_links, '[]'::jsonb) AS external_links,
  t.completed_at,
  t.is_skipable,
  t.suspend_until,
  t.output_data,
  t.fault_name,
  t.fault_data,
  omc_core.compute_entity_lenses(e.id) AS lens_keys,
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
JOIN omc_core.tasks t ON t.entity_id = e.id
LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id
LEFT JOIN app.task_personal_schedule ps ON ps.task_id = t.entity_id;

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (actual_owner_id) references api.v1_participants (id)';
GRANT SELECT ON api.v1_tasks TO studio_anon, studio_artist, studio_director, studio_admin;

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
  COALESCE(ui.external_links, '[]'::jsonb) AS external_links,
  omc_core.compute_entity_lenses(e.id) AS lens_keys,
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
JOIN omc_core.entities e ON e.id = a.entity_id
LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id;

COMMENT ON VIEW api.v1_documents IS E'@primaryKey id';
GRANT SELECT ON api.v1_documents TO studio_anon, studio_artist, studio_director, studio_admin;
