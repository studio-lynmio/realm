-- ============================================================================
-- 0007_workflow_rpcs.sql
-- SpiffWorkflow BPMN Workflow Definition & Lifecycle Management RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. api.create_workflow_definition
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.create_workflow_definition(
  p_key text,
  p_name text,
  p_bpmn_xml text,
  p_description text DEFAULT NULL
)
RETURNS api.v1_workflow_definitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_version int;
  v_id uuid;
  v_row api.v1_workflow_definitions;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_director or higher required to create workflow definition'
      USING ERRCODE = '42501';
  END IF;

  IF p_key IS NULL OR trim(p_key) = '' THEN
    RAISE EXCEPTION 'Workflow key cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF p_name IS NULL OR trim(p_name) = '' THEN
    RAISE EXCEPTION 'Workflow name cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF p_bpmn_xml IS NULL OR trim(p_bpmn_xml) = '' THEN
    RAISE EXCEPTION 'BPMN XML cannot be empty' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(MAX(version), 0) + 1 INTO v_version
  FROM omc_core.workflow_definitions
  WHERE key = p_key;

  INSERT INTO omc_core.workflow_definitions (
    key, name, description, version, bpmn_xml, status, created_by
  )
  VALUES (
    p_key, p_name, p_description, v_version, p_bpmn_xml, 'draft', v_actor_sub
  )
  RETURNING id INTO v_id;

  SELECT * INTO v_row FROM api.v1_workflow_definitions WHERE id = v_id;
  RETURN v_row;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. api.update_workflow_definition
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.update_workflow_definition(
  p_id uuid,
  p_name text DEFAULT NULL,
  p_bpmn_xml text DEFAULT NULL,
  p_description text DEFAULT NULL
)
RETURNS api.v1_workflow_definitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_def omc_core.workflow_definitions%ROWTYPE;
  v_row api.v1_workflow_definitions;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_director or higher required to update workflow definition'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_def
  FROM omc_core.workflow_definitions
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workflow definition % not found', p_id USING ERRCODE = 'P0002';
  END IF;

  IF v_def.status <> 'draft' THEN
    RAISE EXCEPTION 'Cannot update workflow definition %: status is %, expected draft', p_id, v_def.status
      USING ERRCODE = '22023';
  END IF;

  IF p_name IS NOT NULL AND trim(p_name) = '' THEN
    RAISE EXCEPTION 'Workflow name cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF p_bpmn_xml IS NOT NULL AND trim(p_bpmn_xml) = '' THEN
    RAISE EXCEPTION 'BPMN XML cannot be empty' USING ERRCODE = '22023';
  END IF;

  UPDATE omc_core.workflow_definitions
  SET
    name = COALESCE(p_name, name),
    bpmn_xml = COALESCE(p_bpmn_xml, bpmn_xml),
    description = COALESCE(p_description, description),
    updated_at = now()
  WHERE id = p_id;

  SELECT * INTO v_row FROM api.v1_workflow_definitions WHERE id = p_id;
  RETURN v_row;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. api.publish_workflow_definition
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.publish_workflow_definition(
  p_id uuid
)
RETURNS api.v1_workflow_definitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_def omc_core.workflow_definitions%ROWTYPE;
  v_row api.v1_workflow_definitions;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_director or higher required to publish workflow definition'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_def
  FROM omc_core.workflow_definitions
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workflow definition % not found', p_id USING ERRCODE = 'P0002';
  END IF;

  IF v_def.status <> 'draft' THEN
    RAISE EXCEPTION 'Cannot publish workflow definition %: status is %, expected draft', p_id, v_def.status
      USING ERRCODE = '22023';
  END IF;

  UPDATE omc_core.workflow_definitions
  SET
    status = 'published',
    updated_at = now()
  WHERE id = p_id;

  SELECT * INTO v_row FROM api.v1_workflow_definitions WHERE id = p_id;
  RETURN v_row;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. api.archive_workflow_definition
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.archive_workflow_definition(
  p_id uuid
)
RETURNS api.v1_workflow_definitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_def omc_core.workflow_definitions%ROWTYPE;
  v_row api.v1_workflow_definitions;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_director', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_director or higher required to archive workflow definition'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_def
  FROM omc_core.workflow_definitions
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workflow definition % not found', p_id USING ERRCODE = 'P0002';
  END IF;

  IF v_def.status NOT IN ('draft', 'published') THEN
    RAISE EXCEPTION 'Cannot archive workflow definition %: status is %, expected draft or published', p_id, v_def.status
      USING ERRCODE = '22023';
  END IF;

  UPDATE omc_core.workflow_definitions
  SET
    status = 'archived',
    updated_at = now()
  WHERE id = p_id;

  SELECT * INTO v_row FROM api.v1_workflow_definitions WHERE id = p_id;
  RETURN v_row;
END;
$$;

-- ----------------------------------------------------------------------------
-- Grants & Permissions
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION api.create_workflow_definition(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.update_workflow_definition(uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.publish_workflow_definition(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION api.archive_workflow_definition(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION api.create_workflow_definition(text, text, text, text)
  TO studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.update_workflow_definition(uuid, text, text, text)
  TO studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.publish_workflow_definition(uuid)
  TO studio_director, studio_admin;
GRANT EXECUTE ON FUNCTION api.archive_workflow_definition(uuid)
  TO studio_director, studio_admin;
