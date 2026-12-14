-- ============================================================================
-- 0005_lens_predicate_rpcs.sql
-- SDD 007 Wave 1: Pure OMC v2.8 SKOS Taxonomy & Sidebar Lens Predicates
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
SET search_path = omc_core, public, pg_temp
AS $$
DECLARE
  v_kind text;
  v_lenses text[] := ARRAY[]::text[];
  v_infra_lenses text[] := ARRAY[]::text[];
  v_context_id uuid;
  v_asset_type text;
  v_task_functional_class text;
  v_task_structural_class text;
  v_custom_data jsonb;
  v_context_type text;
  v_ancestor_ids text[];
  v_upstream_id uuid;
  v_doc_lenses text[];
  v_is_shot_ctx boolean := false;
  v_is_post_ctx boolean := false;
BEGIN
  IF p_entity_id IS NULL OR p_entity_id = ANY(p_visited) THEN
    RETURN ARRAY[]::text[];
  END IF;

  p_visited := array_append(p_visited, p_entity_id);

  SELECT entity_kind, custom_data INTO v_kind, v_custom_data
  FROM omc_core.entities
  WHERE id = p_entity_id;

  IF NOT FOUND THEN
    RETURN ARRAY[]::text[];
  END IF;

  -- 1. Determine primary context for this entity (if any)
  IF v_kind = 'context' THEN
    v_context_id := p_entity_id;
  ELSIF v_kind = 'asset' THEN
    SELECT context_id, asset_type INTO v_context_id, v_asset_type
    FROM omc_core.assets WHERE entity_id = p_entity_id;
  ELSIF v_kind = 'task' THEN
    SELECT
      t.context_id,
      COALESCE(
        sc_fn.notation,
        replace(t.has_task_functional_class, 'https://lynmio.com/ontology/', ''),
        CASE WHEN COALESCE((v_custom_data->>'is_review')::boolean, false) THEN 'review' ELSE v_custom_data->>'task_functional_class' END
      ),
      COALESCE(sc_tp.notation, replace(t.has_task_type, 'https://lynmio.com/ontology/', ''))
    INTO v_context_id, v_task_functional_class, v_task_structural_class
    FROM omc_core.tasks t
    LEFT JOIN omc_meta.skos_concepts sc_fn ON sc_fn.concept_iri = t.has_task_functional_class
    LEFT JOIN omc_meta.skos_concepts sc_tp ON sc_tp.concept_iri = t.has_task_type
    WHERE t.entity_id = p_entity_id;
  ELSIF v_kind = 'document' THEN
    SELECT context_id INTO v_context_id
    FROM omc_core.documents WHERE entity_id = p_entity_id;
  END IF;

  -- 2. Inspect Context tree (if context exists) to resolve Infrastructure boundaries
  IF v_context_id IS NOT NULL THEN
    WITH RECURSIVE ctx_tree AS (
      SELECT c.entity_id, c.context_type, c.parent_context_id, 1 AS depth
      FROM omc_core.contexts c
      WHERE c.entity_id = v_context_id

      UNION ALL

      SELECT p.entity_id, p.context_type, p.parent_context_id, t.depth + 1
      FROM ctx_tree t
      JOIN omc_core.contexts p ON (
        p.entity_id = t.parent_context_id
        OR EXISTS (
          SELECT 1 FROM omc_core.relationships r
          WHERE r.source_id = t.entity_id
            AND r.relationship_type = 'PART_OF'
            AND r.target_id = p.entity_id
        )
      )
      WHERE t.depth < 20
    )
    SELECT COALESCE(array_agg(DISTINCT ld.lens_key ORDER BY ld.lens_key), ARRAY[]::text[])
    INTO v_infra_lenses
    FROM ctx_tree ct
    JOIN omc_core.lens_definitions ld ON ld.is_enabled = true
                                     AND ld.context_types @> ARRAY[ct.context_type]
                                     AND (ld.group_kind = 'extensible' OR ld.lens_key LIKE 'infra:%');
  END IF;

  -- 3. Compute lenses based on entity_kind
  IF v_kind = 'context' THEN
    SELECT context_type INTO v_context_type
    FROM omc_core.contexts WHERE entity_id = p_entity_id;

    -- If this context maps to an extensible/infrastructure lens
    IF v_infra_lenses IS NOT NULL AND array_length(v_infra_lenses, 1) > 0 THEN
      v_lenses := v_infra_lenses;
    ELSE
      IF v_context_type IN ('narrative_arc', 'narrative_scene') THEN
        v_lenses := array_append(v_lenses, 'creative_development');
      ELSIF v_context_type IN ('sequence', 'shot', 'virtual_stage') THEN
        v_lenses := array_append(v_lenses, 'shot_creation');
      ELSIF v_context_type IN ('editorial_sequence', 'reel') THEN
        v_lenses := array_append(v_lenses, 'post_production');
      END IF;

      -- Check if grouping context for creative_dev
      IF NOT ('creative_development' = ANY(v_lenses)) THEN
        IF EXISTS (
          SELECT 1 FROM omc_core.assets a
          JOIN omc_core.skos_concepts sc ON sc.scheme = 'asset_function' AND sc.concept_id = a.asset_type
          WHERE a.context_id = p_entity_id AND 'creative_dev_asset' = ANY(sc.ancestor_ids)
        ) THEN
          v_lenses := array_append(v_lenses, 'creative_development');
        END IF;
      END IF;

      -- Check if grouping context for asset_creation
      IF EXISTS (
        SELECT 1 FROM omc_core.assets a
        JOIN omc_core.skos_concepts sc ON sc.scheme = 'asset_function' AND sc.concept_id = a.asset_type
        WHERE a.context_id = p_entity_id AND 'production_asset' = ANY(sc.ancestor_ids)
      ) THEN
        v_lenses := array_append(v_lenses, 'asset_creation');
      END IF;

      -- Check post_production for episode with post deliverable
      IF v_context_type = 'episode' AND EXISTS (
        SELECT 1 FROM omc_core.assets a
        JOIN omc_core.skos_concepts sc ON sc.scheme = 'asset_function' AND sc.concept_id = a.asset_type
        WHERE a.context_id = p_entity_id AND 'post_deliverable_asset' = ANY(sc.ancestor_ids)
      ) THEN
        v_lenses := array_append(v_lenses, 'post_production');
      END IF;

      -- Check R&D container
      IF EXISTS (
        SELECT 1 FROM omc_core.assets a
        JOIN omc_core.skos_concepts sc ON sc.scheme = 'asset_function' AND sc.concept_id = a.asset_type
        WHERE a.context_id = p_entity_id AND 'rd_tool_asset' = ANY(sc.ancestor_ids)
      ) OR EXISTS (
        SELECT 1 FROM omc_core.tasks t
        LEFT JOIN omc_meta.skos_concepts msc ON msc.concept_iri = t.has_task_functional_class
        LEFT JOIN omc_core.skos_concepts sc ON sc.scheme = 'task_function' AND sc.concept_id = COALESCE(msc.notation, replace(t.has_task_functional_class, 'https://lynmio.com/ontology/', ''))
        WHERE t.context_id = p_entity_id
          AND ('rd_engineering_task' = ANY(sc.ancestor_ids) OR t.has_task_type = 'https://lynmio.com/ontology/service_task')
      ) THEN
        v_lenses := array_append(v_lenses, 'rnd');
      END IF;
    END IF;

  ELSIF v_kind = 'asset' THEN
    -- Look up SKOS ancestor_ids for asset_type
    SELECT ancestor_ids INTO v_ancestor_ids
    FROM omc_core.skos_concepts
    WHERE scheme = 'asset_function' AND concept_id = v_asset_type;

    IF 'creative_dev_asset' = ANY(v_ancestor_ids) THEN
      v_lenses := array_append(v_lenses, 'creative_development');
    END IF;
    IF 'production_asset' = ANY(v_ancestor_ids) THEN
      v_lenses := array_append(v_lenses, 'asset_creation');
    END IF;
    IF 'shot_output_asset' = ANY(v_ancestor_ids) THEN
      v_lenses := array_append(v_lenses, 'shot_creation');
    END IF;
    IF 'post_deliverable_asset' = ANY(v_ancestor_ids) THEN
      v_lenses := array_append(v_lenses, 'post_production');
    END IF;
    IF 'rd_tool_asset' = ANY(v_ancestor_ids) THEN
      v_lenses := array_append(v_lenses, 'rnd');
    END IF;
    IF 'infra_asset' = ANY(v_ancestor_ids) THEN
      IF v_infra_lenses IS NOT NULL AND array_length(v_infra_lenses, 1) > 0 THEN
        v_lenses := v_lenses || v_infra_lenses;
      END IF;
    END IF;

  ELSIF v_kind = 'task' THEN
    -- A. Review task inheritance (§4.2.3)
    IF v_task_functional_class = 'review' THEN
      -- 1) DERIVED_FROM upstream task
      SELECT r.target_id INTO v_upstream_id
      FROM omc_core.relationships r
      JOIN omc_core.tasks ut ON ut.entity_id = r.target_id
      WHERE r.source_id = p_entity_id
        AND r.relationship_type = 'DERIVED_FROM'
      LIMIT 1;

      IF v_upstream_id IS NOT NULL THEN
        v_lenses := omc_core.compute_entity_lenses_internal(v_upstream_id, p_visited);
      ELSE
        -- 2) PART_OF parent task
        SELECT r.target_id INTO v_upstream_id
        FROM omc_core.relationships r
        JOIN omc_core.tasks pt ON pt.entity_id = r.target_id
        WHERE r.source_id = p_entity_id
          AND r.relationship_type = 'PART_OF'
        LIMIT 1;

        IF v_upstream_id IS NOT NULL THEN
          v_lenses := omc_core.compute_entity_lenses_internal(v_upstream_id, p_visited);
        ELSIF v_context_id IS NOT NULL THEN
          -- 3) fallback to context_id
          v_lenses := omc_core.compute_entity_lenses_internal(v_context_id, p_visited);
        END IF;
      END IF;

    -- B. Compositing routing split (§4.2.2 - Nearest decisive ancestor wins)
    ELSIF v_task_functional_class = 'compositing' THEN
      IF v_context_id IS NOT NULL THEN
        WITH RECURSIVE ctx_tree AS (
          SELECT c.entity_id, c.context_type, c.parent_context_id, 1 AS depth
          FROM omc_core.contexts c
          WHERE c.entity_id = v_context_id

          UNION ALL

          SELECT p.entity_id, p.context_type, p.parent_context_id, t.depth + 1
          FROM ctx_tree t
          JOIN omc_core.contexts p ON (
            p.entity_id = t.parent_context_id
            OR EXISTS (
              SELECT 1 FROM omc_core.relationships r
              WHERE r.source_id = t.entity_id
                AND r.relationship_type = 'PART_OF'
                AND r.target_id = p.entity_id
            )
          )
          WHERE t.depth < 20
        )
        SELECT context_type
        INTO v_context_type
        FROM ctx_tree
        WHERE context_type IN (
          'shot', 'sequence', 'virtual_stage',
          'editorial_sequence', 'reel', 'episode'
        )
        ORDER BY depth ASC
        LIMIT 1;

        IF v_context_type IN ('shot', 'sequence', 'virtual_stage') THEN
          v_lenses := array_append(v_lenses, 'shot_creation');
        ELSIF v_context_type IN ('editorial_sequence', 'reel', 'episode') THEN
          v_lenses := array_append(v_lenses, 'post_production');
        ELSE
          v_lenses := array_append(v_lenses, 'shot_creation');
        END IF;
      ELSE
        v_lenses := array_append(v_lenses, 'shot_creation');
      END IF;

    -- C. Standard Task Function Taxonomy
    ELSE
      SELECT ancestor_ids INTO v_ancestor_ids
      FROM omc_core.skos_concepts
      WHERE scheme = 'task_function' AND concept_id = v_task_functional_class;

      IF 'creative_dev_task' = ANY(v_ancestor_ids) THEN
        v_lenses := array_append(v_lenses, 'creative_development');
      END IF;
      IF 'asset_creation_task' = ANY(v_ancestor_ids) THEN
        v_lenses := array_append(v_lenses, 'asset_creation');
      END IF;
      IF 'shot_creation_task' = ANY(v_ancestor_ids) THEN
        v_lenses := array_append(v_lenses, 'shot_creation');
      END IF;
      IF 'post_production_task' = ANY(v_ancestor_ids) THEN
        v_lenses := array_append(v_lenses, 'post_production');
      END IF;
      IF 'rd_engineering_task' = ANY(v_ancestor_ids) THEN
        v_lenses := array_append(v_lenses, 'rnd');
      END IF;
      IF 'infra_ops_task' = ANY(v_ancestor_ids) THEN
        IF v_infra_lenses IS NOT NULL AND array_length(v_infra_lenses, 1) > 0 THEN
          v_lenses := v_lenses || v_infra_lenses;
        END IF;
      END IF;

      -- If task is in narrative context and no lens assigned yet
      IF array_length(v_lenses, 1) IS NULL OR array_length(v_lenses, 1) = 0 THEN
        IF v_context_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM omc_core.contexts
          WHERE entity_id = v_context_id AND context_type IN ('narrative_arc', 'narrative_scene')
        ) THEN
          v_lenses := array_append(v_lenses, 'creative_development');
        END IF;
      END IF;
    END IF;

    -- D. Check OUTPUT_OF targeting production_asset (adds asset_creation)
    IF EXISTS (
      SELECT 1 FROM omc_core.relationships r
      JOIN omc_core.assets a ON (
        (r.source_id = a.entity_id AND r.target_id = p_entity_id) OR
        (r.target_id = a.entity_id AND r.source_id = p_entity_id)
      )
      JOIN omc_core.skos_concepts sc ON sc.scheme = 'asset_function' AND sc.concept_id = a.asset_type
      WHERE r.relationship_type = 'OUTPUT_OF'
        AND 'production_asset' = ANY(sc.ancestor_ids)
    ) THEN
      v_lenses := array_append(v_lenses, 'asset_creation');
    END IF;

    -- E. R&D multi-membership
    IF v_task_structural_class = 'service_task' THEN
      v_lenses := array_append(v_lenses, 'rnd');
    END IF;

    IF EXISTS (
      SELECT 1 FROM omc_core.relationships r
      JOIN omc_core.assets a ON (
        (r.source_id = a.entity_id AND r.target_id = p_entity_id) OR
        (r.target_id = a.entity_id AND r.source_id = p_entity_id)
      )
      JOIN omc_core.skos_concepts sc ON sc.scheme = 'asset_function' AND sc.concept_id = a.asset_type
      WHERE r.relationship_type IN ('OUTPUT_OF', 'INPUT_TO')
        AND 'rd_tool_asset' = ANY(sc.ancestor_ids)
    ) THEN
      v_lenses := array_append(v_lenses, 'rnd');
    END IF;

  ELSIF v_kind = 'document' THEN
    -- Document propagation via DOCUMENTS edge (§4.2.4)
    SELECT array_agg(DISTINCT target_lens)
    INTO v_doc_lenses
    FROM (
      SELECT unnest(omc_core.compute_entity_lenses_internal(r.target_id, p_visited)) AS target_lens
      FROM omc_core.relationships r
      WHERE r.source_id = p_entity_id
        AND r.relationship_type = 'DOCUMENTS'
    ) sub;

    IF v_doc_lenses IS NOT NULL AND array_length(v_doc_lenses, 1) > 0 THEN
      v_lenses := v_lenses || v_doc_lenses;
    ELSIF v_context_id IS NOT NULL THEN
      -- Fallback to document's context_id
      v_lenses := v_lenses || omc_core.compute_entity_lenses_internal(v_context_id, p_visited);
    END IF;

  ELSIF v_kind = 'distribution_channel' THEN
    v_lenses := ARRAY['post_production'];
  END IF;

  -- 4. Hard omc:Infrastructure isolation (§4.2.1)
  -- Any entity whose Context maps to an extensible omc:Infrastructure lens MUST NOT leak
  -- into creative_development, asset_creation, shot_creation, or post_production.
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
FROM omc_core.lens_definitions
WHERE is_enabled = true
ORDER BY sort_order ASC;

COMMENT ON VIEW api.v1_lens_definitions IS E'@primaryKey lens_key';

GRANT SELECT ON api.v1_lens_definitions
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- ----------------------------------------------------------------------------
-- 4. Recreate Core API Views with lens_keys column exposed
-- ----------------------------------------------------------------------------

-- Contexts view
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
  omc_core.compute_entity_lenses(e.id) AS lens_keys,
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

GRANT SELECT ON api.v1_contexts
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- Assets view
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
  omc_core.compute_entity_lenses(e.id) AS lens_keys,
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

GRANT SELECT ON api.v1_assets
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- Tasks view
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
JOIN omc_core.tasks t ON t.entity_id = e.id;

COMMENT ON VIEW api.v1_tasks IS E'@primaryKey id\n@foreignKey (context_id) references api.v1_contexts (id)\n@foreignKey (assignee_id) references api.v1_participants (id)';

GRANT SELECT ON api.v1_tasks
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- Documents view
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
  omc_core.compute_entity_lenses(e.id) AS lens_keys,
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

GRANT SELECT ON api.v1_documents
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- Distribution Channels view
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
  omc_core.compute_entity_lenses(e.id) AS lens_keys,
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data,
  omc_core.distribution_channel_to_jsonld(d) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.distribution_channels d ON d.entity_id = e.id;

COMMENT ON VIEW api.v1_distribution_channels IS E'@primaryKey id\n@foreignKey (owner_id) references api.v1_participants (id)';

GRANT SELECT ON api.v1_distribution_channels
  TO studio_anon, studio_artist, studio_director, studio_admin;
