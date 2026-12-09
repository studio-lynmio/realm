-- migrate:up

-- 1. Webhook Outbox Table
CREATE TABLE IF NOT EXISTS omc_core.webhook_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  entity_id uuid NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'delivered', 'failed')),
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_webhook_outbox_pending
  ON omc_core.webhook_outbox (next_attempt_at, id)
  WHERE status = 'pending';

GRANT SELECT ON TABLE omc_core.webhook_outbox TO studio_admin, studio_director, studio_artist;

-- Helper to enqueue webhook event atomically and notify listener
CREATE OR REPLACE FUNCTION omc_core.enqueue_webhook_event(
  p_event_type text,
  p_entity_id uuid,
  p_payload jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = omc_core, public, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO omc_core.webhook_outbox (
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

GRANT EXECUTE ON FUNCTION omc_core.enqueue_webhook_event(text, uuid, jsonb)
  TO studio_artist, studio_director, studio_admin;

-- 2. User Preferences Table
CREATE TABLE IF NOT EXISTS omc_core.user_preferences (
  user_sub text PRIMARY KEY,
  prefs jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE omc_core.user_preferences ENABLE ROW LEVEL SECURITY;

-- Strict RLS: users can only see and modify their own preferences matching jwt.claims.sub
CREATE POLICY user_preferences_owner_all ON omc_core.user_preferences
  FOR ALL
  TO studio_anon, studio_artist, studio_director, studio_admin
  USING (user_sub = current_setting('jwt.claims.sub', true))
  WITH CHECK (user_sub = current_setting('jwt.claims.sub', true));

GRANT SELECT, INSERT, UPDATE ON omc_core.user_preferences
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- Expose RPCs via api schema
CREATE OR REPLACE FUNCTION api.get_my_preferences()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_sub text := omc_core.current_caller_sub();
  v_prefs jsonb;
BEGIN
  IF v_sub IS NULL OR btrim(v_sub) = '' THEN
    RETURN '{}'::jsonb;
  END IF;

  SELECT prefs INTO v_prefs
  FROM omc_core.user_preferences
  WHERE user_sub = v_sub;

  RETURN COALESCE(v_prefs, '{}'::jsonb);
END;
$$;

COMMENT ON FUNCTION api.get_my_preferences() IS E'@resultFieldName preferences';

CREATE OR REPLACE FUNCTION api.upsert_my_preferences(
  p_prefs jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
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

  INSERT INTO omc_core.user_preferences (user_sub, prefs, updated_at)
  VALUES (v_sub, p_prefs, now())
  ON CONFLICT (user_sub) DO UPDATE
  SET
    prefs = omc_core.user_preferences.prefs || EXCLUDED.prefs,
    updated_at = now()
  RETURNING prefs INTO v_merged;

  RETURN v_merged;
END;
$$;

COMMENT ON FUNCTION api.upsert_my_preferences(jsonb) IS E'@resultFieldName preferences';

GRANT EXECUTE ON FUNCTION api.get_my_preferences()
  TO studio_anon, studio_artist, studio_director, studio_admin;

GRANT EXECUTE ON FUNCTION api.upsert_my_preferences(jsonb)
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- migrate:down
DROP FUNCTION IF EXISTS api.upsert_my_preferences(jsonb);
DROP FUNCTION IF EXISTS api.get_my_preferences();
DROP TABLE IF EXISTS omc_core.user_preferences CASCADE;
DROP FUNCTION IF EXISTS omc_core.enqueue_webhook_event(text, uuid, jsonb);
DROP TABLE IF EXISTS omc_core.webhook_outbox CASCADE;
