import { spawnSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { runMigrations } from "./db-migrate.ts";
import { seedOntology } from "./db-seed-ontology.ts";

const DEFAULT_TEST_URL =
  "postgres://realm:realm_local_dev_only@127.0.0.1:5432/realm_test";

async function resetAndMigrateTestDb(testDatabaseUrl: string): Promise<void> {
  const client = new Client({ connectionString: testDatabaseUrl });
  await client.connect();
  try {
    await client.query(`
      DROP SCHEMA IF EXISTS api CASCADE;
      DROP SCHEMA IF EXISTS omc_core CASCADE;
      DROP SCHEMA IF EXISTS omc_meta CASCADE;
      DROP SCHEMA IF EXISTS workflow CASCADE;
      DROP SCHEMA IF EXISTS app CASCADE;
      DROP TABLE IF EXISTS public.schema_migrations;
      CREATE EXTENSION IF NOT EXISTS pgtap;
    `);
  } finally {
    await client.end();
  }

  await runMigrations(testDatabaseUrl);
  await seedOntology(testDatabaseUrl);
}

function hasLocalPgProve(): boolean {
  const check = spawnSync("which", ["pg_prove"], { stdio: "ignore" });
  return check.status === 0;
}

async function listTestFiles(testsDir: string): Promise<string[]> {
  const entries = await readdir(testsDir);
  return entries.filter((name) => name.endsWith(".sql")).sort();
}

async function main(): Promise<void> {
  const testDatabaseUrl = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_URL;

  await resetAndMigrateTestDb(testDatabaseUrl);

  const testsDir = path.join(process.cwd(), "db", "tests");
  const testFiles = await listTestFiles(testsDir);
  if (testFiles.length === 0) {
    throw new Error("No pgTAP .sql test files found in db/tests/");
  }

  const parsedUrl = new URL(testDatabaseUrl);
  const pgUser = decodeURIComponent(parsedUrl.username || "realm");
  const pgPassword = decodeURIComponent(
    parsedUrl.password || "realm_local_dev_only",
  );
  const pgHost = parsedUrl.hostname || "127.0.0.1";
  const pgPort = parsedUrl.port || "5432";
  const pgDb = parsedUrl.pathname.replace(/^\//, "") || "realm_test";

  if (hasLocalPgProve()) {
    const localPaths = testFiles.map((file) => path.join(testsDir, file));
    const result = spawnSync("pg_prove", localPaths, {
      stdio: "inherit",
      env: {
        ...process.env,
        PGHOST: pgHost,
        PGPORT: pgPort,
        PGUSER: pgUser,
        PGPASSWORD: pgPassword,
        PGDATABASE: pgDb,
      },
    });
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
    }
    return;
  }

  const containerPaths = testFiles.map((file) => `/tests/${file}`);
  const result = spawnSync(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "postgres",
      "pg_prove",
      "-U",
      pgUser,
      "-d",
      pgDb,
      ...containerPaths,
    ],
    {
      stdio: "inherit",
    },
  );
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
  }
}

main().catch((error: unknown) => {
  console.error("[db-test] error:", error);
  process.exitCode = 1;
});
