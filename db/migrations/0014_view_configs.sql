-- migrate:up
CREATE TABLE IF NOT EXISTS omc_core.view_configs (
  scope_key text PRIMARY KEY,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  autosave boolean NOT NULL DEFAULT false,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON omc_core.view_configs
  TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_view_configs
WITH (security_invoker = true) AS
SELECT
  vc.scope_key,
  vc.config,
  vc.autosave,
  vc.updated_by,
  vc.updated_at
FROM omc_core.view_configs vc;

COMMENT ON VIEW api.v1_view_configs IS E'@primaryKey scope_key';

GRANT SELECT ON api.v1_view_configs
  TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE FUNCTION api.upsert_view_config(
  p_scope_key text,
  p_config jsonb,
  p_autosave boolean DEFAULT NULL
)
RETURNS api.v1_view_configs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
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

  INSERT INTO omc_core.view_configs (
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
    autosave = COALESCE(p_autosave, omc_core.view_configs.autosave),
    updated_by = v_actor_sub,
    updated_at = now();

  SELECT * INTO v_row
  FROM api.v1_view_configs
  WHERE scope_key = btrim(p_scope_key);

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION api.upsert_view_config(text, jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.upsert_view_config(text, jsonb, boolean)
  TO studio_artist, studio_director, studio_admin;

-- migrate:down
DROP FUNCTION IF EXISTS api.upsert_view_config(text, jsonb, boolean);
DROP VIEW IF EXISTS api.v1_view_configs;
DROP TABLE IF EXISTS omc_core.view_configs;
