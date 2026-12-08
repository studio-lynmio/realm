CREATE OR REPLACE FUNCTION api.create_document(
  p_name text,
  p_code text DEFAULT NULL,
  p_doc_type text DEFAULT 'page',
  p_parent_doc_id uuid DEFAULT NULL,
  p_context_id uuid DEFAULT NULL,
  p_icon text DEFAULT NULL,
  p_content_json jsonb DEFAULT '[]'::jsonb,
  p_content_md text DEFAULT ''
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
  v_sort_order double precision;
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

  IF p_doc_type NOT IN ('page', 'brief', 'meeting_note', 'spec') THEN
    RAISE EXCEPTION 'Invalid document type: %', p_doc_type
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

  -- Append to sort order (max sibling sort_order + 1000)
  SELECT COALESCE(MAX(sort_order), 0) + 1000 INTO v_sort_order
  FROM omc_core.documents d
  JOIN omc_core.entities e ON e.id = d.entity_id
  WHERE e.deleted_at IS NULL
    AND ((p_context_id IS NULL AND d.context_id IS NULL) OR d.context_id = p_context_id)
    AND ((p_parent_doc_id IS NULL AND d.parent_doc_id IS NULL) OR d.parent_doc_id = p_parent_doc_id);

  INSERT INTO omc_core.entities (
    entity_kind, code, name, description, status, custom_attrs, created_by
  )
  VALUES (
    'document', v_code, trim(p_name), '', 'active', '{}'::jsonb, v_actor_sub
  )
  RETURNING id INTO v_id;

  INSERT INTO omc_core.documents (
    entity_id, entity_kind, doc_type, parent_doc_id, context_id,
    sort_order, icon, content_json, content_md
  )
  VALUES (
    v_id, 'document', p_doc_type, p_parent_doc_id, p_context_id,
    v_sort_order, p_icon, COALESCE(p_content_json, '[]'::jsonb), COALESCE(p_content_md, '')
  );

  INSERT INTO omc_core.prov_activities (
    activity_type, entity_id, actor_id, actor_sub, generated_entity_ids, payload
  )
  VALUES (
    'create',
    v_id,
    v_actor_id,
    v_actor_sub,
    ARRAY[v_id],
    jsonb_build_object('entity_kind', 'document', 'doc_type', p_doc_type, 'code', v_code)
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
  p_icon text DEFAULT NULL,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS api.v1_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_created_by text;
  v_current_updated_at timestamptz;
  v_allowed boolean := false;
  v_row api.v1_documents;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to update document'
      USING ERRCODE = '42501';
  END IF;
  SELECT e.created_by, e.updated_at
    INTO v_created_by, v_current_updated_at
  FROM omc_core.entities e
  WHERE e.id = p_entity_id AND e.entity_kind = 'document' AND e.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document % not found', p_entity_id
      USING ERRCODE = 'P0002';
  END IF;

  IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    v_allowed := true;
  ELSIF v_sub IS NOT NULL AND v_created_by = v_sub THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot update document %', p_entity_id
      USING ERRCODE = '42501';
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
    content_md = COALESCE(p_content_md, content_md),
    icon = CASE WHEN p_icon IS NOT NULL THEN p_icon ELSE icon END
  WHERE entity_id = p_entity_id;

  SELECT * INTO v_row FROM api.v1_documents WHERE id = p_entity_id;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.move_document(
  p_entity_id uuid,
  p_new_parent_doc_id uuid,
  p_sort_order double precision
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
  v_created_by text;
  v_allowed boolean := false;
  v_is_cycle boolean := false;
  v_row api.v1_documents;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to move document'
      USING ERRCODE = '42501';
  END IF;
  SELECT e.created_by INTO v_created_by
  FROM omc_core.entities e
  WHERE e.id = p_entity_id AND e.entity_kind = 'document' AND e.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document % not found', p_entity_id
      USING ERRCODE = 'P0002';
  END IF;

  IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    v_allowed := true;
  ELSIF v_sub IS NOT NULL AND v_created_by = v_sub THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot move document %', p_entity_id
      USING ERRCODE = '42501';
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

    -- Cycle check: walk up from p_new_parent_doc_id to see if we reach p_entity_id
    WITH RECURSIVE ancestors AS (
      SELECT entity_id, parent_doc_id
      FROM omc_core.documents
      WHERE entity_id = p_new_parent_doc_id
      UNION ALL
      SELECT d.entity_id, d.parent_doc_id
      FROM omc_core.documents d
      JOIN ancestors a ON d.entity_id = a.parent_doc_id
      WHERE a.parent_doc_id IS NOT NULL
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

  UPDATE omc_core.documents
  SET parent_doc_id = p_new_parent_doc_id,
      sort_order = p_sort_order
  WHERE entity_id = p_entity_id;

  UPDATE omc_core.entities
  SET updated_at = now()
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
      'entity_kind', 'document',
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
  v_created_by text;
  v_allowed boolean := false;
  v_valid_targets uuid[] := ARRAY[]::uuid[];
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to sync document mentions'
      USING ERRCODE = '42501';
  END IF;
  SELECT e.created_by INTO v_created_by
  FROM omc_core.entities e
  WHERE e.id = p_doc_id AND e.entity_kind = 'document' AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document % not found', p_doc_id
      USING ERRCODE = 'P0002';
  END IF;

  IF pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    v_allowed := true;
  ELSIF v_sub IS NOT NULL AND v_created_by = v_sub THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Permission denied: caller cannot sync mentions for document %', p_doc_id
      USING ERRCODE = '42501';
  END IF;

  IF p_target_ids IS NOT NULL AND array_length(p_target_ids, 1) > 0 THEN
    SELECT COALESCE(array_agg(e.id), ARRAY[]::uuid[])
      INTO v_valid_targets
    FROM omc_core.entities e
    WHERE e.id = ANY(p_target_ids)
      AND e.id <> p_doc_id
      AND e.deleted_at IS NULL;
  END IF;

  -- Delete stale REFERENCES relationships
  DELETE FROM omc_core.relationships
  WHERE source_id = p_doc_id
    AND relationship_type = 'REFERENCES'
    AND NOT (target_id = ANY(v_valid_targets));

  -- Insert missing REFERENCES relationships
  INSERT INTO omc_core.relationships (
    source_id, target_id, relationship_type, metadata, created_by
  )
  SELECT
    p_doc_id,
    tid,
    'REFERENCES',
    '{}'::jsonb,
    v_actor_sub
  FROM unnest(v_valid_targets) AS tid
  WHERE NOT EXISTS (
    SELECT 1 FROM omc_core.relationships r
    WHERE r.source_id = p_doc_id
      AND r.target_id = tid
      AND r.relationship_type = 'REFERENCES'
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
  v_notes text;
  v_kind text;
  v_context_id uuid;
  v_doc api.v1_documents;
  v_content_json jsonb;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to promote notes'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.name, e.notes, e.entity_kind
    INTO v_name, v_notes, v_kind
  FROM omc_core.entities e
  WHERE e.id = p_entity_id AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entity % not found', p_entity_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_kind = 'context' THEN
    v_context_id := p_entity_id;
  ELSIF v_kind = 'task' THEN
    SELECT context_id INTO v_context_id FROM omc_core.tasks WHERE entity_id = p_entity_id;
  ELSIF v_kind = 'asset' THEN
    SELECT context_id INTO v_context_id FROM omc_core.assets WHERE entity_id = p_entity_id;
  ELSIF v_kind = 'document' THEN
    SELECT context_id INTO v_context_id FROM omc_core.documents WHERE entity_id = p_entity_id;
  ELSE
    v_context_id := NULL;
  END IF;

  IF v_notes IS NOT NULL AND trim(v_notes) <> '' THEN
    v_content_json := jsonb_build_array(
      jsonb_build_object(
        'type', 'paragraph',
        'content', jsonb_build_array(
          jsonb_build_object('type', 'text', 'text', v_notes)
        )
      )
    );
  ELSE
    v_content_json := '[]'::jsonb;
    v_notes := '';
  END IF;

  v_doc := api.create_document(
    p_name => v_name || ' (Notes)',
    p_code => NULL,
    p_doc_type => 'page',
    p_parent_doc_id => NULL,
    p_context_id => v_context_id,
    p_icon => NULL,
    p_content_json => v_content_json,
    p_content_md => v_notes
  );

  INSERT INTO omc_core.relationships (
    source_id, target_id, relationship_type, metadata, created_by
  )
  VALUES (
    v_doc.id, p_entity_id, 'DOCUMENTS',
    jsonb_build_object('promoted_from', 'entity_notes'),
    v_actor_sub
  )
  ON CONFLICT (source_id, target_id, relationship_type) DO NOTHING;

  RETURN v_doc;
END;
$$;

REVOKE ALL ON FUNCTION api.create_document(text, text, text, uuid, uuid, text, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.update_document_content(uuid, text, jsonb, text, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.move_document(uuid, uuid, double precision) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.sync_document_mentions(uuid, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.promote_entity_notes_to_document(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION api.create_document(text, text, text, uuid, uuid, text, jsonb, text)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.update_document_content(uuid, text, jsonb, text, text, timestamptz)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.move_document(uuid, uuid, double precision)
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.sync_document_mentions(uuid, uuid[])
  TO studio_artist, studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.promote_entity_notes_to_document(uuid)
  TO studio_artist, studio_director, studio_admin;
