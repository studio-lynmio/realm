DROP FUNCTION IF EXISTS api.create_document(text, text, text, uuid, uuid, text, jsonb, text);
DROP FUNCTION IF EXISTS api.update_document_content(uuid, text, jsonb, text, text, timestamptz);

CREATE OR REPLACE FUNCTION api.create_document(
  p_name text,
  p_code text DEFAULT NULL,
  p_parent_doc_id uuid DEFAULT NULL,
  p_context_id uuid DEFAULT NULL,
  p_content_json jsonb DEFAULT '[]'::jsonb,
  p_content_md text DEFAULT '',
  p_extra_properties jsonb DEFAULT '{}'::jsonb,
  p_custom_data jsonb DEFAULT '{}'::jsonb
)
RETURNS api.v1_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_id uuid;
  v_code text := p_code;
  v_row api.v1_documents;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to create document'
      USING ERRCODE = '42501';
  END IF;

  IF p_name IS NULL OR trim(p_name) = '' THEN
    RAISE EXCEPTION 'Document name cannot be empty'
      USING ERRCODE = '22023';
  END IF;

  IF p_parent_doc_id IS NOT NULL THEN
    PERFORM 1
    FROM omc_core.entities e
    JOIN omc_core.documents d ON d.entity_id = e.id
    WHERE e.id = p_parent_doc_id AND e.deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Parent document % not found', p_parent_doc_id
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  IF p_context_id IS NOT NULL THEN
    PERFORM 1
    FROM omc_core.entities e
    JOIN omc_core.contexts c ON c.entity_id = e.id
    WHERE e.id = p_context_id AND e.deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Context % not found', p_context_id
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  IF v_code IS NULL OR trim(v_code) = '' THEN
    v_code := 'DOC-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  INSERT INTO omc_core.entities (
    entity_kind, entity_type, code, name, description, extra_properties, custom_data, created_by
  )
  VALUES (
    'asset', 'omc:DigitalDocument', v_code, trim(p_name), '',
    COALESCE(p_extra_properties, '{}'::jsonb), COALESCE(p_custom_data, '{}'::jsonb), v_actor_sub
  )
  RETURNING id INTO v_id;

  INSERT INTO omc_core.assets (entity_id, entity_kind)
  VALUES (v_id, 'asset');

  INSERT INTO omc_core.documents (entity_id, content_json, content_md)
  VALUES (v_id, COALESCE(p_content_json, '[]'::jsonb), COALESCE(p_content_md, ''));

  IF p_context_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
    VALUES (v_id, p_context_id, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext', '{}'::jsonb, v_actor_sub)
    ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;
  END IF;

  IF p_parent_doc_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (source_id, target_id, predicate_iri, metadata, created_by)
    VALUES (v_id, p_parent_doc_id, 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf', '{}'::jsonb, v_actor_sub)
    ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;
  END IF;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, payload
  )
  VALUES (
    'create',
    v_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[v_id],
    jsonb_build_object('entity_kind', 'asset', 'entity_type', 'omc:DigitalDocument', 'code', v_code)
  );

  SELECT * INTO v_row FROM api.v1_documents WHERE id = v_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.update_document_content(
  p_entity_id uuid,
  p_name text DEFAULT NULL,
  p_content_json jsonb DEFAULT NULL,
  p_content_md text DEFAULT NULL,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS api.v1_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_current_updated_at timestamptz;
  v_row api.v1_documents;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to update document'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.updated_at
    INTO v_current_updated_at
  FROM omc_core.entities e
  JOIN omc_core.documents d ON d.entity_id = e.id
  WHERE e.id = p_entity_id AND e.entity_kind = 'asset' AND e.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document % not found', p_entity_id
      USING ERRCODE = 'P0002';
  END IF;

  IF p_expected_updated_at IS NOT NULL AND v_current_updated_at > p_expected_updated_at THEN
    RAISE EXCEPTION 'Document % update conflict: expected updated_at %, but was %',
      p_entity_id, p_expected_updated_at, v_current_updated_at
      USING ERRCODE = '40001';
  END IF;

  IF p_name IS NOT NULL THEN
    UPDATE omc_core.entities
    SET name = trim(p_name), updated_at = now()
    WHERE id = p_entity_id;
  ELSE
    UPDATE omc_core.entities
    SET updated_at = now()
    WHERE id = p_entity_id;
  END IF;

  UPDATE omc_core.documents
  SET
    content_json = COALESCE(p_content_json, content_json),
    content_md = COALESCE(p_content_md, content_md)
  WHERE entity_id = p_entity_id;

  SELECT * INTO v_row FROM api.v1_documents WHERE id = p_entity_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.move_document(
  p_entity_id uuid,
  p_new_parent_doc_id uuid,
  p_sort_order double precision DEFAULT NULL
)
RETURNS api.v1_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_actor_id uuid;
  v_is_cycle boolean := false;
  v_row api.v1_documents;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to move document'
      USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM omc_core.entities e
  JOIN omc_core.documents d ON d.entity_id = e.id
  WHERE e.id = p_entity_id AND e.entity_kind = 'asset' AND e.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document % not found', p_entity_id
      USING ERRCODE = 'P0002';
  END IF;

  IF p_new_parent_doc_id IS NOT NULL THEN
    IF p_new_parent_doc_id = p_entity_id THEN
      RAISE EXCEPTION 'Cannot move document % into itself', p_entity_id
        USING ERRCODE = '22023';
    END IF;

    PERFORM 1
    FROM omc_core.entities e
    JOIN omc_core.documents d ON d.entity_id = e.id
    WHERE e.id = p_new_parent_doc_id AND e.deleted_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target parent document % not found', p_new_parent_doc_id
        USING ERRCODE = 'P0002';
    END IF;

    WITH RECURSIVE ancestors AS (
      SELECT p_new_parent_doc_id AS entity_id, ARRAY[p_new_parent_doc_id] AS path
      UNION ALL
      SELECT r.target_id AS entity_id, a.path || r.target_id
      FROM ancestors a
      JOIN omc_core.relationships r
        ON r.source_id = a.entity_id
       AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf'
      WHERE NOT (r.target_id = ANY(a.path))
    )
    SELECT EXISTS (
      SELECT 1 FROM ancestors WHERE entity_id = p_entity_id
    ) INTO v_is_cycle;

    IF v_is_cycle THEN
      RAISE EXCEPTION 'Cycle detected: document % cannot be moved into its descendant %',
        p_entity_id, p_new_parent_doc_id
        USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT p.entity_id INTO v_actor_id
  FROM omc_core.participants p
  WHERE p.oidc_sub = v_sub
  LIMIT 1;

  DELETE FROM omc_core.relationships
  WHERE source_id = p_entity_id
    AND predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf';

  IF p_new_parent_doc_id IS NOT NULL THEN
    INSERT INTO omc_core.relationships (
      source_id, target_id, predicate_iri, metadata, created_by
    )
    VALUES (
      p_entity_id, p_new_parent_doc_id, 'https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf', '{}'::jsonb, v_actor_sub
    );
  END IF;

  UPDATE omc_core.entities
  SET
    updated_at = now(),
    custom_data = CASE
      WHEN p_sort_order IS NOT NULL THEN COALESCE(custom_data, '{}'::jsonb) || jsonb_build_object('sort_order', p_sort_order)
      ELSE custom_data
    END
  WHERE id = p_entity_id;

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, used_entity_ids, payload
  )
  VALUES (
    'update',
    p_entity_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[p_entity_id],
    jsonb_build_object(
      'entity_kind', 'asset',
      'entity_type', 'omc:DigitalDocument',
      'action', 'move',
      'new_parent_doc_id', p_new_parent_doc_id,
      'sort_order', p_sort_order
    )
  );

  SELECT * INTO v_row FROM api.v1_documents WHERE id = p_entity_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.sync_document_mentions(
  p_doc_id uuid,
  p_target_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_valid_targets uuid[] := ARRAY[]::uuid[];
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to sync document mentions'
      USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM omc_core.entities e
  JOIN omc_core.documents d ON d.entity_id = e.id
  WHERE e.id = p_doc_id AND e.entity_kind = 'asset' AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document % not found', p_doc_id
      USING ERRCODE = 'P0002';
  END IF;

  IF p_target_ids IS NOT NULL AND array_length(p_target_ids, 1) > 0 THEN
    SELECT COALESCE(array_agg(e.id), ARRAY[]::uuid[])
      INTO v_valid_targets
    FROM omc_core.entities e
    WHERE e.id = ANY(p_target_ids)
      AND e.id <> p_doc_id
      AND e.deleted_at IS NULL;
  END IF;

  DELETE FROM omc_core.relationships
  WHERE source_id = p_doc_id
    AND predicate_iri = 'http://purl.org/dc/terms/references'
    AND NOT (target_id = ANY(v_valid_targets));

  INSERT INTO omc_core.relationships (
    source_id, target_id, predicate_iri, metadata, created_by
  )
  SELECT
    p_doc_id,
    tid,
    'http://purl.org/dc/terms/references',
    '{}'::jsonb,
    v_actor_sub
  FROM unnest(v_valid_targets) AS tid
  WHERE NOT EXISTS (
    SELECT 1 FROM omc_core.relationships r
    WHERE r.source_id = p_doc_id
      AND r.target_id = tid
      AND r.predicate_iri = 'http://purl.org/dc/terms/references'
  );
END;
$$;

CREATE OR REPLACE FUNCTION api.promote_entity_notes_to_document(
  p_entity_id uuid
)
RETURNS api.v1_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_name text;
  v_desc text;
  v_kind text;
  v_context_id uuid;
  v_doc api.v1_documents;
  v_content_json jsonb;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to promote notes'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.name, e.description, e.entity_kind
    INTO v_name, v_desc, v_kind
  FROM omc_core.entities e
  WHERE e.id = p_entity_id AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entity % not found', p_entity_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_kind = 'context' THEN
    v_context_id := p_entity_id;
  ELSE
    SELECT r.target_id INTO v_context_id
    FROM omc_core.relationships r
    WHERE r.source_id = p_entity_id
      AND r.predicate_iri = 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext'
    LIMIT 1;
  END IF;

  IF v_desc IS NOT NULL AND trim(v_desc) <> '' THEN
    v_content_json := jsonb_build_array(
      jsonb_build_object(
        'type', 'paragraph',
        'content', jsonb_build_array(
          jsonb_build_object('type', 'text', 'text', v_desc)
        )
      )
    );
  ELSE
    v_content_json := '[]'::jsonb;
    v_desc := '';
  END IF;

  v_doc := api.create_document(
    p_name => v_name || ' (Notes)',
    p_code => NULL,
    p_parent_doc_id => NULL,
    p_context_id => v_context_id,
    p_content_json => v_content_json,
    p_content_md => v_desc
  );

  INSERT INTO omc_core.relationships (
    source_id, target_id, predicate_iri, metadata, created_by
  )
  VALUES (
    v_doc.id, p_entity_id, 'http://purl.org/dc/terms/subject',
    jsonb_build_object('promoted_from', 'entity_description'),
    v_actor_sub
  )
  ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING;

  RETURN v_doc;
END;
$$;

REVOKE ALL ON FUNCTION api.create_document(text, text, uuid, uuid, jsonb, text, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.update_document_content(uuid, text, jsonb, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.move_document(uuid, uuid, double precision) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.sync_document_mentions(uuid, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.promote_entity_notes_to_document(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION api.create_document(text, text, uuid, uuid, jsonb, text, jsonb, jsonb)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.update_document_content(uuid, text, jsonb, text, timestamptz)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.move_document(uuid, uuid, double precision)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.sync_document_mentions(uuid, uuid[])
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.promote_entity_notes_to_document(uuid)
  TO studio_artist, studio_director, studio_admin;
