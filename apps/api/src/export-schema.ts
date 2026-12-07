import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { lexicographicSortSchema, printSchema } from "grafast/graphql";
import { Pool } from "pg";
import { makeSchema } from "postgraphile";
import { loadConfig } from "./config.js";
import { buildPostGraphilePreset } from "./postgraphile.config.js";

async function exportSchema(): Promise<void> {
  const config = loadConfig();
  const pool = new Pool({ connectionString: config.databaseUrl });

  try {
    const preset = buildPostGraphilePreset({
      nodeEnv: config.nodeEnv,
      pool,
    });
    const { schema } = await makeSchema(preset);
    const sorted = lexicographicSortSchema(schema);
    const sdl = `${printSchema(sorted)}\n`;

    const outputPath = resolve(import.meta.dirname, "../schema.graphql");
    await writeFile(outputPath, sdl, "utf8");
    console.log(`[@realm/api] exported GraphQL schema to ${outputPath}`);
  } finally {
    await pool.end();
  }
}

exportSchema().catch((error: unknown) => {
  console.error("[@realm/api] failed to export GraphQL schema:", error);
  process.exit(1);
});
