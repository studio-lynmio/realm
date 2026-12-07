import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "pg";

export type MigrateTarget = "dev" | "test" | "all";

interface MigrationFile {
  version: string;
  filename: string;
  upSql: string;
  downSql: string;
  checksum: string;
}

const DEFAULT_DEV_URL =
  "postgres://realm:realm_local_dev_only@127.0.0.1:5432/realm_dev";
const DEFAULT_TEST_URL =
  "postgres://realm:realm_local_dev_only@127.0.0.1:5432/realm_test";

export function parseMigrationSections(sql: string): {
  upSql: string;
  downSql: string;
} {
  const upMarker = /^--\s*migrate:up\b.*$/m;
  const downMarker = /^--\s*migrate:down\b.*$/m;

  const upMatch = upMarker.exec(sql);
  const downMatch = downMarker.exec(sql);

  if (!upMatch) {
    return {
      upSql: downMatch ? sql.slice(0, downMatch.index).trim() : sql.trim(),
      downSql: downMatch
        ? sql.slice(downMatch.index + downMatch[0].length).trim()
        : "",
    };
  }

  const upStart = upMatch.index + upMatch[0].length;
  if (!downMatch) {
    return {
      upSql: sql.slice(upStart).trim(),
      downSql: "",
    };
  }

  if (downMatch.index < upMatch.index) {
    throw new Error(
      "Invalid migration file: -- migrate:down precedes -- migrate:up",
    );
  }

  return {
    upSql: sql.slice(upStart, downMatch.index).trim(),
    downSql: sql.slice(downMatch.index + downMatch[0].length).trim(),
  };
}

async function loadMigrations(migrationsDir: string): Promise<MigrationFile[]> {
  const entries = await readdir(migrationsDir);
  const sqlFiles = entries.filter((name) => name.endsWith(".sql")).sort();

  const migrations: MigrationFile[] = [];
  for (const filename of sqlFiles) {
    const fullPath = path.join(migrationsDir, filename);
    const raw = await readFile(fullPath, "utf8");
    const { upSql, downSql } = parseMigrationSections(raw);
    const checksum = createHash("sha256").update(upSql).digest("hex");
    migrations.push({
      version: filename,
      filename,
      upSql,
      downSql,
      checksum,
    });
  }

  return migrations;
}

async function loadFunctionScripts(functionsDir: string): Promise<string[]> {
  const entries = await readdir(functionsDir);
  const sqlFiles = entries.filter((name) => name.endsWith(".sql")).sort();
  const scripts: string[] = [];
  for (const filename of sqlFiles) {
    const raw = await readFile(path.join(functionsDir, filename), "utf8");
    if (raw.trim().length > 0) {
      scripts.push(raw);
    }
  }
  return scripts;
}

export async function runMigrations(
  databaseUrl: string,
  options?: {
    migrationsDir?: string;
    functionsDir?: string;
  },
): Promise<{ applied: string[]; functionsLoaded: number }> {
  const rootDir = process.cwd();
  const migrationsDir =
    options?.migrationsDir ?? path.join(rootDir, "db", "migrations");
  const functionsDir =
    options?.functionsDir ?? path.join(rootDir, "db", "functions");

  const migrations = await loadMigrations(migrationsDir);
  const functionScripts = await loadFunctionScripts(functionsDir);

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  const applied: string[] = [];
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        version text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const existingResult = await client.query<{
      version: string;
      checksum: string;
    }>(
      "SELECT version, checksum FROM public.schema_migrations ORDER BY version",
    );

    const appliedMap = new Map<string, string>(
      existingResult.rows.map((row) => [row.version, row.checksum]),
    );

    for (const migration of migrations) {
      const existingChecksum = appliedMap.get(migration.version);
      if (existingChecksum !== undefined) {
        if (existingChecksum !== migration.checksum) {
          throw new Error(
            `Checksum mismatch for already-applied migration ${migration.version}`,
          );
        }
        continue;
      }

      if (migration.upSql.length === 0) {
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(migration.upSql);
        await client.query(
          "INSERT INTO public.schema_migrations (version, checksum) VALUES ($1, $2)",
          [migration.version, migration.checksum],
        );
        await client.query("COMMIT");
        applied.push(migration.version);
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(
          `Failed applying migration ${migration.filename}: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        );
      }
    }

    if (functionScripts.length > 0) {
      await client.query("BEGIN");
      try {
        for (const fnSql of functionScripts) {
          await client.query(fnSql);
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(
          `Failed applying db/functions scripts: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        );
      }
    }

    return { applied, functionsLoaded: functionScripts.length };
  } finally {
    await client.end();
  }
}

function parseCliTarget(argv: string[]): MigrateTarget {
  const targetIdx = argv.indexOf("--target");
  if (targetIdx !== -1) {
    const val = argv[targetIdx + 1];
    if (val === "dev" || val === "test" || val === "all") {
      return val;
    }
    throw new Error(`Invalid --target value: ${val ?? "(missing)"}`);
  }
  return "dev";
}

function resolveDatabaseUrls(target: MigrateTarget): Array<{
  label: string;
  url: string;
}> {
  const devUrl = process.env["DATABASE_URL"] ?? DEFAULT_DEV_URL;
  const testUrl = process.env["TEST_DATABASE_URL"] ?? DEFAULT_TEST_URL;

  if (target === "dev") {
    return [{ label: "dev", url: devUrl }];
  }
  if (target === "test") {
    return [{ label: "test", url: testUrl }];
  }
  return [
    { label: "dev", url: devUrl },
    { label: "test", url: testUrl },
  ];
}

async function main(): Promise<void> {
  const target = parseCliTarget(process.argv.slice(2));
  const targets = resolveDatabaseUrls(target);

  for (const item of targets) {
    const result = await runMigrations(item.url);
    const appliedSummary =
      result.applied.length > 0
        ? result.applied.join(", ")
        : "none (up to date)";
    console.log(
      `[db-migrate:${item.label}] applied: ${appliedSummary}; function scripts synced: ${result.functionsLoaded}`,
    );
  }
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  main().catch((error: unknown) => {
    console.error("[db-migrate] error:", error);
    process.exitCode = 1;
  });
}
