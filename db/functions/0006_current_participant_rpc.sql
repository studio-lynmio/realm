-- =============================================================================
-- 0006_current_participant_rpc.sql
-- Single-Source-of-Truth participant lookup RPC for authenticated callers.
-- Resolves the calling user's participant profile via oidc_sub without
-- exposing oidc_sub to all participants across api.v1_participants.
-- =============================================================================

CREATE OR REPLACE FUNCTION api.current_participant()
RETURNS api.v1_participants
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = api, omc_core, public, pg_temp
AS $$
DECLARE
  v_role text := omc_core.current_caller_role();
  v_sub  text := omc_core.current_caller_sub();
  v_row  api.v1_participants;
BEGIN
  IF NOT pg_has_role(v_role, 'studio_artist', 'MEMBER') OR v_sub IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT vp.*
    INTO v_row
  FROM api.v1_participants vp
  JOIN omc_core.participants p ON p.entity_id = vp.id
  WHERE p.oidc_sub = v_sub
    AND p.is_active = true
    AND vp.deleted_at IS NULL
  LIMIT 1;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION api.current_participant() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.current_participant() TO studio_anon, studio_artist, studio_director, studio_admin;

COMMENT ON FUNCTION api.current_participant() IS
  'Returns the active api.v1_participants row corresponding to the current authenticated caller (oidc_sub). Returns NULL for studio_anon or unknown callers.';
