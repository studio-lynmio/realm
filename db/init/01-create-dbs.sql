-- Initialize local development and test databases for realm sandbox.
-- Executed automatically by PostgreSQL official entrypoint on first volume init.

SELECT 'CREATE DATABASE realm_dev'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'realm_dev')\gexec

SELECT 'CREATE DATABASE realm_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'realm_test')\gexec
