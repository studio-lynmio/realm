-- migrate:up
-- ============================================================================
-- Wave 2 (0030): Physical Schema Isolation (omc_core vs app vs workflow)
--   1. Leave omc_core strictly pure with ONLY the 8 ontology core tables:
--      entities, creative_works, assets, documents, tasks, participants,
--      contexts, relationships.
--   2. Move 5 UI / app audit tables to schema app.
--   3. Move 7 workflow / async engine tables to schema workflow.
--   4. Extract 5 UI / OmniFocus columns (external_links, sort_order,
--      defer_until, planned_at) into app.entity_ui_state and
--      app.task_personal_schedule (-- non-ontology: runtime substrate).
--   5. Rebuild api.v1_* views (security_invoker = true) with LEFT JOIN so
--      GraphQL contracts remain backward-compatible.
-- ============================================================================

-- 1. Ensure schemas & role usage grants
CREATE SCHEMA IF NOT EXISTS app;
CREATE SCHEMA IF NOT EXISTS workflow;

GRANT USAGE ON SCHEMA app, workflow
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- 2. Move 5 UI / App Audit tables from omc_core -> app
ALTER TABLE omc_core.saved_views SET SCHEMA app;
ALTER TABLE omc_core.view_configs SET SCHEMA app;
ALTER TABLE omc_core.lens_definitions SET SCHEMA app;
ALTER TABLE omc_core.user_preferences SET SCHEMA app;
ALTER TABLE omc_core.prov_activities SET SCHEMA app;

-- 3. Move 7 Workflow / Async Engine tables from omc_core -> workflow
ALTER TABLE omc_core.workflow_definitions SET SCHEMA workflow;
ALTER TABLE omc_core.workflow_instances SET SCHEMA workflow;
ALTER TABLE omc_core.workflow_task_bindings SET SCHEMA workflow;
ALTER TABLE omc_core.workflow_timers SET SCHEMA workflow;
ALTER TABLE omc_core.workflow_events_outbox SET SCHEMA workflow;
ALTER TABLE omc_core.workflow_async_jobs SET SCHEMA workflow;
ALTER TABLE omc_core.webhook_outbox SET SCHEMA workflow;

-- 4. Extract UI / OmniFocus columns into app satellite tables
-- non-ontology: runtime substrate
CREATE TABLE app.entity_ui_state (
  entity_id uuid PRIMARY KEY REFERENCES omc_core.entities (id) ON DELETE CASCADE,
  sort_order double precision NOT NULL DEFAULT 1000,
  external_links jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_entity_ui_state_external_links_array CHECK (jsonb_typeof(external_links) = 'array')
);

-- non-ontology: runtime substrate
CREATE TABLE app.task_personal_schedule (
  task_id uuid PRIMARY KEY REFERENCES omc_core.tasks (entity_id) ON DELETE CASCADE,
  defer_until timestamptz NULL,
  planned_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enforce defer_until <= due_at across task_personal_schedule & omc_core.tasks
CREATE OR REPLACE FUNCTION app.enforce_task_defer_before_due()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, omc_core, public, pg_temp
AS $$
DECLARE
  v_due_at timestamptz;
BEGIN
  IF NEW.defer_until IS NOT NULL THEN
    SELECT due_at INTO v_due_at
    FROM omc_core.tasks
    WHERE entity_id = NEW.task_id;

    IF v_due_at IS NOT NULL AND NEW.defer_until > v_due_at THEN
      RAISE EXCEPTION 'defer_until (%) cannot be after due_at (%) (chk_tasks_defer_before_due)',
        NEW.defer_until, v_due_at
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_task_personal_schedule_defer_before_due
  BEFORE INSERT OR UPDATE OF defer_until ON app.task_personal_schedule
  FOR EACH ROW
  EXECUTE FUNCTION app.enforce_task_defer_before_due();

-- Copy existing non-default sort_order & external_links into app.entity_ui_state
INSERT INTO app.entity_ui_state (entity_id, sort_order, external_links)
SELECT
  e.id,
  COALESCE(t.sort_order, c.sort_order, 1000),
  COALESCE(e.external_links, '[]'::jsonb)
FROM omc_core.entities e
LEFT JOIN omc_core.tasks t ON t.entity_id = e.id
LEFT JOIN omc_core.contexts c ON c.entity_id = e.id
WHERE COALESCE(t.sort_order, c.sort_order, 1000) <> 1000
   OR (e.external_links IS NOT NULL AND e.external_links <> '[]'::jsonb)
ON CONFLICT (entity_id) DO UPDATE SET
  sort_order = EXCLUDED.sort_order,
  external_links = EXCLUDED.external_links,
  updated_at = now();

-- Copy existing defer_until & planned_at into app.task_personal_schedule
INSERT INTO app.task_personal_schedule (task_id, defer_until, planned_at)
SELECT entity_id, defer_until, planned_at
FROM omc_core.tasks
WHERE defer_until IS NOT NULL OR planned_at IS NOT NULL
ON CONFLICT (task_id) DO UPDATE SET
  defer_until = EXCLUDED.defer_until,
  planned_at = EXCLUDED.planned_at,
  updated_at = now();

-- RLS & Grants for app.entity_ui_state & app.task_personal_schedule
ALTER TABLE app.entity_ui_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.task_personal_schedule ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON app.entity_ui_state, app.task_personal_schedule
  TO studio_anon, studio_artist, studio_director, studio_admin;
GRANT INSERT, UPDATE, DELETE ON app.entity_ui_state, app.task_personal_schedule
  TO studio_artist, studio_director, studio_admin;

CREATE POLICY entity_ui_state_select_all ON app.entity_ui_state
  FOR SELECT
  TO studio_anon, studio_artist, studio_director, studio_admin
  USING (true);

CREATE POLICY entity_ui_state_write_roles ON app.entity_ui_state
  FOR ALL
  TO studio_artist, studio_director, studio_admin
  USING (true)
  WITH CHECK (true);

CREATE POLICY task_personal_schedule_select_all ON app.task_personal_schedule
  FOR SELECT
  TO studio_anon, studio_artist, studio_director, studio_admin
  USING (true);

CREATE POLICY task_personal_schedule_write_roles ON app.task_personal_schedule
  FOR ALL
  TO studio_artist, studio_director, studio_admin
  USING (true)
  WITH CHECK (true);

-- 5. Rebuild api.v1_* views BEFORE dropping legacy UI/OmniFocus columns from omc_core.*
DO $$
BEGIN
  IF to_regprocedure('omc_core.compute_entity_lenses(uuid)') IS NULL THEN
    CREATE FUNCTION omc_core.compute_entity_lenses(p_entity_id uuid)
    RETURNS text[]
    LANGUAGE sql
    STABLE
    AS $f$ SELECT ARRAY[]::text[]; $f$;
  END IF;
END
$$;

CREATE OR REPLACE VIEW api.v1_entities WITH (security_invoker = true) AS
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
  e.entity_iri,
  e.entity_type,
  e.jsonld_context_iri,
  e.extra_properties,
  e.custom_data
FROM omc_core.entities e
LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_creative_works WITH (security_invoker = true) AS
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
  omc_core.creative_work_to_jsonld(cw.*) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.creative_works cw ON cw.entity_id = e.id
LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_assets WITH (security_invoker = true) AS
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
  omc_core.asset_to_jsonld(a.*) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.assets a ON a.entity_id = e.id
LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_documents WITH (security_invoker = true) AS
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
    ROW(d.entity_id, d.content_json, d.content_md, NULL::bytea)::omc_core.documents
  ) AS as_jsonld
FROM omc_core.documents d
JOIN omc_core.assets a ON a.entity_id = d.entity_id
JOIN omc_core.entities e ON e.id = a.entity_id
LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_contexts WITH (security_invoker = true) AS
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
  omc_core.context_to_jsonld(c.*) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.contexts c ON c.entity_id = e.id
LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_tasks WITH (security_invoker = true) AS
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
  omc_core.task_to_jsonld(t.*) AS as_jsonld
FROM omc_core.entities e
JOIN omc_core.tasks t ON t.entity_id = e.id
LEFT JOIN app.entity_ui_state ui ON ui.entity_id = e.id
LEFT JOIN app.task_personal_schedule ps ON ps.task_id = t.entity_id;

-- App views
CREATE OR REPLACE VIEW api.v1_saved_views WITH (security_invoker = true) AS
SELECT id, name, target_kind, owner_sub, is_shared, view_state, created_at, updated_at
FROM app.saved_views sv;

CREATE OR REPLACE VIEW api.v1_view_configs WITH (security_invoker = true) AS
SELECT scope_key, config, autosave, updated_by, updated_at
FROM app.view_configs vc;

CREATE OR REPLACE VIEW api.v1_lens_definitions WITH (security_invoker = true) AS
SELECT lens_key, display_name, group_kind, anchor_omc_class, context_types, sort_order, is_enabled
FROM app.lens_definitions
WHERE is_enabled = true
ORDER BY sort_order;

CREATE OR REPLACE VIEW api.v1_prov_activities WITH (security_invoker = true) AS
SELECT id, activity_type, entity_id, actor_id, actor_sub, used_entity_ids, generated_entity_ids, payload, started_at, ended_at
FROM app.prov_activities pa;

-- Workflow views
CREATE OR REPLACE VIEW api.v1_workflow_definitions WITH (security_invoker = true) AS
SELECT id, key, version, name, description, bpmn_xml, status, created_by, created_at, updated_at
FROM workflow.workflow_definitions;

CREATE OR REPLACE VIEW api.v1_workflow_instances WITH (security_invoker = true) AS
SELECT id, definition_id, context_id, subject_entity_id, status, execution_summary, error_detail, lock_version, started_by, started_at, completed_at
FROM workflow.workflow_instances;

CREATE OR REPLACE VIEW api.v1_workflow_task_bindings WITH (security_invoker = true) AS
SELECT id, instance_id, spiff_task_id, bpmn_element_id, realm_task_id, form_schema, binding_status
FROM workflow.workflow_task_bindings;

-- 6. Drop extracted UI / OmniFocus columns & constraints from omc_core.*
ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS chk_entities_external_links_array,
  DROP COLUMN IF EXISTS external_links;

ALTER TABLE omc_core.contexts
  DROP COLUMN IF EXISTS sort_order;

ALTER TABLE omc_core.tasks
  DROP CONSTRAINT IF EXISTS chk_tasks_defer_before_due,
  DROP COLUMN IF EXISTS sort_order,
  DROP COLUMN IF EXISTS defer_until,
  DROP COLUMN IF EXISTS planned_at;

-- 7. Update migration-defined functions to point to app.* and workflow.*
CREATE OR REPLACE FUNCTION omc_core.enqueue_webhook_event(
  p_event_type text,
  p_entity_id uuid,
  p_payload jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = workflow, omc_core, public, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO workflow.webhook_outbox (
    event_type,
    entity_id,
    payload
  )
  VALUES (
    p_event_type,
    p_entity_id,
    p_payload
  )
  RETURNING id INTO v_id;

  PERFORM pg_notify('realm_webhook_outbox', v_id::text);
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION api.upsert_view_config(
  p_scope_key text,
  p_config jsonb,
  p_autosave boolean DEFAULT NULL
)
RETURNS api.v1_view_configs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, app, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub text := omc_core.current_caller_sub();
  v_actor_sub text := COALESCE(v_sub, v_role);
  v_row api.v1_view_configs;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') THEN
    RAISE EXCEPTION 'Permission denied: studio_artist or higher required to save view config'
      USING ERRCODE = '42501';
  END IF;

  IF p_scope_key IS NULL OR btrim(p_scope_key) = '' THEN
    RAISE EXCEPTION 'p_scope_key must not be empty'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO app.view_configs (
    scope_key,
    config,
    autosave,
    updated_by,
    updated_at
  )
  VALUES (
    btrim(p_scope_key),
    COALESCE(p_config, '{}'::jsonb),
    COALESCE(p_autosave, false),
    v_actor_sub,
    now()
  )
  ON CONFLICT (scope_key) DO UPDATE SET
    config = EXCLUDED.config,
    autosave = COALESCE(p_autosave, app.view_configs.autosave),
    updated_by = v_actor_sub,
    updated_at = now();

  SELECT * INTO v_row
  FROM api.v1_view_configs
  WHERE scope_key = btrim(p_scope_key);

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION api.get_my_preferences()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = api, app, omc_core, public, pg_temp
AS $$
DECLARE
  v_sub text := omc_core.current_caller_sub();
  v_prefs jsonb;
BEGIN
  IF v_sub IS NULL OR btrim(v_sub) = '' THEN
    RETURN '{}'::jsonb;
  END IF;

  SELECT prefs INTO v_prefs
  FROM app.user_preferences
  WHERE user_sub = v_sub;

  RETURN COALESCE(v_prefs, '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION api.upsert_my_preferences(
  p_prefs jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, app, omc_core, public, pg_temp
AS $$
DECLARE
  v_sub text := omc_core.current_caller_sub();
  v_merged jsonb;
BEGIN
  IF v_sub IS NULL OR btrim(v_sub) = '' THEN
    RAISE EXCEPTION 'Authentication required: jwt.claims.sub missing'
      USING ERRCODE = '42501';
  END IF;

  IF p_prefs IS NULL THEN
    p_prefs := '{}'::jsonb;
  END IF;

  INSERT INTO app.user_preferences (user_sub, prefs, updated_at)
  VALUES (v_sub, p_prefs, now())
  ON CONFLICT (user_sub) DO UPDATE
  SET
    prefs = app.user_preferences.prefs || EXCLUDED.prefs,
    updated_at = now()
  RETURNING prefs INTO v_merged;

  RETURN v_merged;
END;
$$;

-- migrate:down
-- Restore UI / OmniFocus columns to omc_core.*
ALTER TABLE omc_core.entities
  ADD COLUMN IF NOT EXISTS external_links jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS chk_entities_external_links_array;
ALTER TABLE omc_core.entities
  ADD CONSTRAINT chk_entities_external_links_array CHECK (jsonb_typeof(external_links) = 'array');

ALTER TABLE omc_core.contexts
  ADD COLUMN IF NOT EXISTS sort_order double precision NOT NULL DEFAULT 1000;

ALTER TABLE omc_core.tasks
  ADD COLUMN IF NOT EXISTS sort_order double precision NOT NULL DEFAULT 1000,
  ADD COLUMN IF NOT EXISTS defer_until timestamptz NULL,
  ADD COLUMN IF NOT EXISTS planned_at timestamptz NULL;
ALTER TABLE omc_core.tasks
  DROP CONSTRAINT IF EXISTS chk_tasks_defer_before_due;
ALTER TABLE omc_core.tasks
  ADD CONSTRAINT chk_tasks_defer_before_due CHECK (defer_until IS NULL OR due_at IS NULL OR defer_until <= due_at);

UPDATE omc_core.entities e
SET external_links = ui.external_links
FROM app.entity_ui_state ui
WHERE ui.entity_id = e.id;

UPDATE omc_core.contexts c
SET sort_order = ui.sort_order
FROM app.entity_ui_state ui
WHERE ui.entity_id = c.entity_id;

UPDATE omc_core.tasks t
SET sort_order = ui.sort_order
FROM app.entity_ui_state ui
WHERE ui.entity_id = t.entity_id;

UPDATE omc_core.tasks t
SET defer_until = ps.defer_until, planned_at = ps.planned_at
FROM app.task_personal_schedule ps
WHERE ps.task_id = t.entity_id;

-- Restore moved tables back to omc_core
ALTER TABLE app.saved_views SET SCHEMA omc_core;
ALTER TABLE app.view_configs SET SCHEMA omc_core;
ALTER TABLE app.lens_definitions SET SCHEMA omc_core;
ALTER TABLE app.user_preferences SET SCHEMA omc_core;
ALTER TABLE app.prov_activities SET SCHEMA omc_core;

ALTER TABLE workflow.workflow_definitions SET SCHEMA omc_core;
ALTER TABLE workflow.workflow_instances SET SCHEMA omc_core;
ALTER TABLE workflow.workflow_task_bindings SET SCHEMA omc_core;
ALTER TABLE workflow.workflow_timers SET SCHEMA omc_core;
ALTER TABLE workflow.workflow_events_outbox SET SCHEMA omc_core;
ALTER TABLE workflow.workflow_async_jobs SET SCHEMA omc_core;
ALTER TABLE workflow.webhook_outbox SET SCHEMA omc_core;

-- Restore views pointing to omc_core.*
CREATE OR REPLACE VIEW api.v1_entities WITH (security_invoker = true) AS
SELECT id, entity_kind, code, name, description, created_by, created_at, updated_at, deleted_at, archived_at, external_links, entity_iri, entity_type, jsonld_context_iri, extra_properties, custom_data
FROM omc_core.entities e;

CREATE OR REPLACE VIEW api.v1_creative_works WITH (security_invoker = true) AS
SELECT e.id, e.entity_kind, e.code, e.name, e.description, e.created_by, e.created_at, e.updated_at, e.deleted_at, e.archived_at, e.external_links, omc_core.compute_entity_lenses(e.id) AS lens_keys, e.entity_iri, e.entity_type, e.jsonld_context_iri, e.extra_properties, e.custom_data, omc_core.creative_work_to_jsonld(cw.*) AS as_jsonld
FROM omc_core.entities e JOIN omc_core.creative_works cw ON cw.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_assets WITH (security_invoker = true) AS
SELECT e.id, e.entity_kind, e.code, e.name, e.description, e.created_by, e.created_at, e.updated_at, e.deleted_at, a.r2_object_key, e.archived_at, e.external_links, omc_core.compute_entity_lenses(e.id) AS lens_keys, e.entity_iri, e.entity_type, e.jsonld_context_iri, e.extra_properties, e.custom_data, omc_core.asset_to_jsonld(a.*) AS as_jsonld
FROM omc_core.entities e JOIN omc_core.assets a ON a.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_documents WITH (security_invoker = true) AS
SELECT e.id, e.entity_kind, e.code, e.name, e.description, e.created_by, e.created_at, e.updated_at, e.deleted_at, a.r2_object_key, d.content_json, d.content_md, e.archived_at, e.external_links, omc_core.compute_entity_lenses(e.id) AS lens_keys, e.entity_iri, e.entity_type, e.jsonld_context_iri, e.extra_properties, e.custom_data, omc_core.document_to_jsonld(ROW(d.entity_id, d.content_json, d.content_md, NULL::bytea)::omc_core.documents) AS as_jsonld
FROM omc_core.documents d JOIN omc_core.assets a ON a.entity_id = d.entity_id JOIN omc_core.entities e ON e.id = a.entity_id;

CREATE OR REPLACE VIEW api.v1_contexts WITH (security_invoker = true) AS
SELECT e.id, e.entity_kind, e.code, e.name, e.description, e.created_by, e.created_at, e.updated_at, e.deleted_at, e.archived_at, e.external_links, c.sort_order, omc_core.compute_entity_lenses(e.id) AS lens_keys, e.entity_iri, e.entity_type, e.jsonld_context_iri, e.extra_properties, e.custom_data, omc_core.context_to_jsonld(c.*) AS as_jsonld
FROM omc_core.entities e JOIN omc_core.contexts c ON c.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_tasks WITH (security_invoker = true) AS
SELECT e.id, e.entity_kind, e.code, e.name, e.description, e.created_by, e.created_at, e.updated_at, e.deleted_at, t.priority, t.actual_owner_id, t.start_at, t.due_at, t.estimated_hours, t.actual_hours, t.frame_range, t.sort_order, e.archived_at, t.defer_until, t.planned_at, e.external_links, t.completed_at, t.is_skipable, t.suspend_until, t.output_data, t.fault_name, t.fault_data, omc_core.compute_entity_lenses(e.id) AS lens_keys, e.entity_iri, e.entity_type, e.jsonld_context_iri, e.extra_properties, e.custom_data, t.has_task_type, t.has_task_status, t.has_task_functional_class, t.has_service_task_implementation, omc_core.task_to_jsonld(t.*) AS as_jsonld
FROM omc_core.entities e JOIN omc_core.tasks t ON t.entity_id = e.id;

CREATE OR REPLACE VIEW api.v1_saved_views WITH (security_invoker = true) AS
SELECT id, name, target_kind, owner_sub, is_shared, view_state, created_at, updated_at FROM omc_core.saved_views sv;

CREATE OR REPLACE VIEW api.v1_view_configs WITH (security_invoker = true) AS
SELECT scope_key, config, autosave, updated_by, updated_at FROM omc_core.view_configs vc;

CREATE OR REPLACE VIEW api.v1_lens_definitions WITH (security_invoker = true) AS
SELECT lens_key, display_name, group_kind, anchor_omc_class, context_types, sort_order, is_enabled FROM omc_core.lens_definitions WHERE is_enabled = true ORDER BY sort_order;

CREATE OR REPLACE VIEW api.v1_prov_activities WITH (security_invoker = true) AS
SELECT id, activity_type, entity_id, actor_id, actor_sub, used_entity_ids, generated_entity_ids, payload, started_at, ended_at FROM omc_core.prov_activities pa;

CREATE OR REPLACE VIEW api.v1_workflow_definitions WITH (security_invoker = true) AS
SELECT id, key, version, name, description, bpmn_xml, status, created_by, created_at, updated_at FROM omc_core.workflow_definitions;

CREATE OR REPLACE VIEW api.v1_workflow_instances WITH (security_invoker = true) AS
SELECT id, definition_id, context_id, subject_entity_id, status, execution_summary, error_detail, lock_version, started_by, started_at, completed_at FROM omc_core.workflow_instances;

CREATE OR REPLACE VIEW api.v1_workflow_task_bindings WITH (security_invoker = true) AS
SELECT id, instance_id, spiff_task_id, bpmn_element_id, realm_task_id, form_schema, binding_status FROM omc_core.workflow_task_bindings;

DROP TRIGGER IF EXISTS trg_task_personal_schedule_defer_before_due ON app.task_personal_schedule;
DROP FUNCTION IF EXISTS app.enforce_task_defer_before_due();
DROP TABLE IF EXISTS app.task_personal_schedule;
DROP TABLE IF EXISTS app.entity_ui_state;
