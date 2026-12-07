-- migrate:up
CREATE EXTENSION IF NOT EXISTS pg_jsonschema;

CREATE SCHEMA IF NOT EXISTS omc_core;
CREATE SCHEMA IF NOT EXISTS api;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'studio_anon') THEN
    CREATE ROLE studio_anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'studio_artist') THEN
    CREATE ROLE studio_artist NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'studio_director') THEN
    CREATE ROLE studio_director NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'studio_admin') THEN
    CREATE ROLE studio_admin NOLOGIN;
  END IF;
END
$$;

GRANT studio_anon TO studio_artist;
GRANT studio_artist TO studio_director;
GRANT studio_director TO studio_admin;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'realm') THEN
    EXECUTE 'GRANT studio_anon, studio_artist, studio_director, studio_admin TO realm';
  END IF;
  IF current_user <> 'realm' THEN
    EXECUTE format(
      'GRANT studio_anon, studio_artist, studio_director, studio_admin TO %I',
      current_user
    );
  END IF;
END
$$;

-- migrate:down
DROP SCHEMA IF EXISTS api CASCADE;
DROP SCHEMA IF EXISTS omc_core CASCADE;
