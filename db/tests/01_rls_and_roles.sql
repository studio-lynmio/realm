BEGIN;
SELECT plan(15);

-- Seed test entities as superuser (realm)
INSERT INTO omc_core.entities (id, entity_kind, code, name, status, created_by)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'asset', 'AST-OWNED', 'Owned Asset', 'draft', 'artist-1'),
  ('11111111-1111-4111-8111-111111111102', 'asset', 'AST-OTHER', 'Other Asset', 'draft', 'artist-2'),
  ('11111111-1111-4111-8111-111111111103', 'asset', 'AST-DELETED', 'Deleted Asset', 'archived', 'admin-1'),
  ('11111111-1111-4111-8111-111111111104', 'participant', 'PRT-ART1', 'Artist 1', 'active', 'admin-1');

UPDATE omc_core.entities
SET deleted_at = now()
WHERE id = '11111111-1111-4111-8111-111111111103';

INSERT INTO omc_core.assets (entity_id, entity_kind, asset_type)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'asset', 'character'),
  ('11111111-1111-4111-8111-111111111102', 'asset', 'prop'),
  ('11111111-1111-4111-8111-111111111103', 'asset', 'prop');

INSERT INTO omc_core.participants (entity_id, entity_kind, participant_type, oidc_sub, role_tier)
VALUES
  ('11111111-1111-4111-8111-111111111104', 'participant', 'artist', 'artist-1', 'studio_artist');

-- 1-3: studio_anon cannot write or read private participant columns
SET LOCAL ROLE studio_anon;
SELECT set_config('jwt.claims.sub', '', true);

SELECT throws_ok(
  $$SELECT api.create_asset('AST-ANON', 'Anon Asset', 'character')$$,
  '42501',
  NULL,
  'studio_anon cannot execute api.create_asset'
);

SELECT throws_ok(
  $$SELECT email FROM omc_core.participants LIMIT 1$$,
  '42501',
  NULL,
  'studio_anon cannot select participants.email'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_assets WHERE code = 'AST-DELETED'),
  0,
  'studio_anon cannot see soft-deleted assets'
);

-- 4-8: studio_artist can create asset, update own asset, but not other asset or context
RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-1', true);

SELECT lives_ok(
  $$SELECT api.create_asset('AST-ART1', 'Artist 1 Asset', 'character', 'desc', 'blender', NULL, NULL, '{"poly_budget": 1000}'::jsonb)$$,
  'studio_artist can create asset'
);

SELECT lives_ok(
  $$SELECT api.update_asset('11111111-1111-4111-8111-111111111101', 'Owned Asset Renamed')$$,
  'studio_artist can update own asset'
);

SELECT throws_ok(
  $$SELECT api.update_asset('11111111-1111-4111-8111-111111111102', 'Hijack Other Asset')$$,
  '42501',
  NULL,
  'studio_artist cannot update another artist asset'
);

SELECT throws_ok(
  $$SELECT api.create_context('CTX-ART', 'Artist Context', 'project')$$,
  '42501',
  NULL,
  'studio_artist cannot create context'
);

SELECT is(
  (SELECT count(*)::int FROM api.v1_assets WHERE code = 'AST-DELETED'),
  0,
  'studio_artist cannot see soft-deleted assets'
);

-- 9-10: studio_director can create context and update any asset
RESET ROLE;
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);

SELECT lives_ok(
  $$SELECT api.create_context('CTX-DIR1', 'Director Project', 'project')$$,
  'studio_director can create context'
);

SELECT lives_ok(
  $$SELECT api.update_asset('11111111-1111-4111-8111-111111111102', 'Director Updated Asset')$$,
  'studio_director can update any asset'
);

-- 11-12: studio_admin can see soft-deleted assets and update contexts
RESET ROLE;
SET LOCAL ROLE studio_admin;
SELECT set_config('jwt.claims.sub', 'admin-1', true);

SELECT is(
  (SELECT count(*)::int FROM api.v1_assets WHERE code = 'AST-DELETED'),
  1,
  'studio_admin can see soft-deleted assets'
);

SELECT throws_ok(
  $$INSERT INTO omc_core.entities (entity_kind, code, name, status, created_by) VALUES ('asset', 'AST-RAW', 'Raw', 'draft', 'admin-1')$$,
  '42501',
  NULL,
  'direct table INSERT on omc_core.entities is blocked even for studio_admin'
);

-- 13-15: ASSIGNED_TO relationship privilege escalation regression
RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-1', true);

SELECT throws_ok(
  $$SELECT api.link_entities('11111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111104', 'ASSIGNED_TO')$$,
  '42501',
  NULL,
  'studio_artist cannot create ASSIGNED_TO relationship to escalate privileges'
);

RESET ROLE;
SET LOCAL ROLE studio_director;
SELECT set_config('jwt.claims.sub', 'director-1', true);

SELECT lives_ok(
  $$SELECT api.link_entities('11111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111104', 'ASSIGNED_TO')$$,
  'studio_director can assign asset to artist via ASSIGNED_TO'
);

RESET ROLE;
SET LOCAL ROLE studio_artist;
SELECT set_config('jwt.claims.sub', 'artist-1', true);

SELECT lives_ok(
  $$SELECT api.update_asset('11111111-1111-4111-8111-111111111102', 'Assigned Artist Updated')$$,
  'assigned studio_artist can update asset after director assigns ASSIGNED_TO'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
