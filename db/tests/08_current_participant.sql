BEGIN;
SELECT plan(6);

-- Seed test participants
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by)
VALUES
  ('22222222-2222-4222-8222-222222222201', 'participant', 'PRT-CURR-ART', 'Current Artist', 'active', 'admin-1'),
  ('22222222-2222-4222-8222-222222222202', 'participant', 'PRT-CURR-DIR', 'Current Director', 'active', 'admin-1'),
  ('22222222-2222-4222-8222-222222222203', 'participant', 'PRT-CURR-INACT', 'Inactive Artist', 'active', 'admin-1')
ON CONFLICT (id) DO NOTHING;

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, oidc_sub, role_tier, is_active)
VALUES
  ('22222222-2222-4222-8222-222222222201', 'participant', 'artist', 'test-current-art-sub', 'studio_artist', true),
  ('22222222-2222-4222-8222-222222222202', 'participant', 'director', 'test-current-dir-sub', 'studio_director', true),
  ('22222222-2222-4222-8222-222222222203', 'participant', 'artist', 'test-current-inact-sub', 'studio_artist', false)
ON CONFLICT (entity_id) DO NOTHING;

-- 1. studio_anon calling api.current_participant() returns NULL
SET LOCAL ROLE studio_anon;
SELECT set_config('jwt.claims.sub', 'test-current-art-sub', true);

SELECT is(
  (SELECT (api.current_participant()).id),
  NULL::uuid,
  'studio_anon calling api.current_participant() returns NULL'
);

-- 2. studio_artist with matching oidc_sub returns corresponding api.v1_participants row id
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'test-current-art-sub', true);

SELECT is(
  (SELECT (api.current_participant()).id),
  '22222222-2222-4222-8222-222222222201'::uuid,
  'studio_artist with matching sub returns participant entity_id'
);

SELECT is(
  (SELECT (api.current_participant()).code),
  'PRT-CURR-ART',
  'studio_artist returns participant code'
);

-- 3. studio_director with matching oidc_sub returns corresponding row
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'test-current-dir-sub', true);

SELECT is(
  (SELECT (api.current_participant()).id),
  '22222222-2222-4222-8222-222222222202'::uuid,
  'studio_director with matching sub returns participant entity_id'
);

-- 4. studio_artist with non-existent sub returns NULL
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'unknown-sub-non-existent', true);

SELECT is(
  (SELECT (api.current_participant()).id),
  NULL::uuid,
  'studio_artist with unknown sub returns NULL'
);

-- 5. studio_artist with inactive participant sub returns NULL
SELECT set_config('jwt.claims.sub', 'test-current-inact-sub', true);

SELECT is(
  (SELECT (api.current_participant()).id),
  NULL::uuid,
  'studio_artist with inactive participant returns NULL'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
