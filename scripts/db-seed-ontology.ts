import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

const DEFAULT_DEV_URL =
  "postgres://realm:realm_local_dev_only@127.0.0.1:5432/realm_dev";
const DEFAULT_TEST_URL =
  "postgres://realm:realm_local_dev_only@127.0.0.1:5432/realm_test";

export const DEFAULT_CONTEXT_IRI =
  "https://lynmio.com/contexts/v1.0/realm.jsonld";

interface SkosConceptSeed {
  concept_iri: string;
  scheme_iri: string;
  notation: string;
  pref_label: string;
}

const SCHEMA_FILES: ReadonlyArray<{ entityType: string; file: string }> = [
  { entityType: "omc:Task", file: "omc-task.schema.json" },
  { entityType: "omc:Asset", file: "omc-asset.schema.json" },
  { entityType: "omc:Participant", file: "omc-participant.schema.json" },
  {
    entityType: "omc:MediaCreationContext",
    file: "omc-media-creation-context.schema.json",
  },
  {
    entityType: "omc:DigitalDocument",
    file: "omc-digital-document.schema.json",
  },
  {
    entityType: "omc:CreativeWork",
    file: "omc-creative-work.schema.json",
  },
  { entityType: "prov:Activity", file: "prov-activity.schema.json" },
];

export async function seedOntology(databaseUrl: string): Promise<{
  skosCount: number;
  schemaCount: number;
}> {
  const rootDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
  );
  const generatedDir = path.join(rootDir, "ontology", "generated");
  const skosPath = path.join(generatedDir, "skos-concepts.json");
  const skosRaw = await readFile(skosPath, "utf8");
  const skosConcepts = JSON.parse(skosRaw) as SkosConceptSeed[];

  const schemas: Array<{ entityType: string; schemaJson: unknown }> = [];
  for (const entry of SCHEMA_FILES) {
    const schemaPath = path.join(generatedDir, "json-schema", entry.file);
    const schemaRaw = await readFile(schemaPath, "utf8");
    schemas.push({
      entityType: entry.entityType,
      schemaJson: JSON.parse(schemaRaw) as unknown,
    });
  }

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("BEGIN");

    for (const c of skosConcepts) {
      const localName = c.concept_iri.split("/").pop() ?? c.concept_iri;
      const curie = `lynmio:${localName}`;
      await client.query(
        `
          INSERT INTO omc_meta.skos_concepts
            (concept_iri, scheme_iri, exact_match_iri, notation, curie, pref_label)
          VALUES ($1, $2, NULL, $3, $4, $5)
          ON CONFLICT (concept_iri) DO UPDATE SET
            scheme_iri = EXCLUDED.scheme_iri,
            notation = EXCLUDED.notation,
            curie = EXCLUDED.curie,
            pref_label = EXCLUDED.pref_label
        `,
        [c.concept_iri, c.scheme_iri, c.notation, curie, c.pref_label],
      );
    }

    await client.query(
      `DELETE FROM omc_meta.skos_concepts WHERE NOT (concept_iri = ANY($1::text[]))`,
      [skosConcepts.map((c) => c.concept_iri)],
    );

    for (const s of schemas) {
      await client.query(
        `
          INSERT INTO omc_meta.validation_schemas
            (entity_type, jsonld_context_iri, schema_json, is_active)
          VALUES ($1, $2, $3::jsonb, true)
          ON CONFLICT (entity_type, jsonld_context_iri) DO UPDATE SET
            schema_json = EXCLUDED.schema_json,
            is_active = true
        `,
        [s.entityType, DEFAULT_CONTEXT_IRI, JSON.stringify(s.schemaJson)],
      );
    }

    await client.query(
      `DELETE FROM omc_meta.validation_schemas WHERE jsonld_context_iri = $1 AND NOT (entity_type = ANY($2::text[]))`,
      [DEFAULT_CONTEXT_IRI, schemas.map((s) => s.entityType)],
    );

    await client.query("COMMIT");
    return { skosCount: skosConcepts.length, schemaCount: schemas.length };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

function parseTarget(argv: string[]): "dev" | "test" | "all" {
  const idx = argv.indexOf("--target");
  if (idx !== -1) {
    const val = argv[idx + 1];
    if (val === "dev" || val === "test" || val === "all") {
      return val;
    }
  }
  return "dev";
}

async function main(): Promise<void> {
  const target = parseTarget(process.argv.slice(2));
  const devUrl = process.env.DATABASE_URL ?? DEFAULT_DEV_URL;
  const testUrl = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_URL;

  const targets: Array<{ name: string; url: string }> =
    target === "all"
      ? [
          { name: "dev", url: devUrl },
          { name: "test", url: testUrl },
        ]
      : [{ name: target, url: target === "dev" ? devUrl : testUrl }];

  for (const t of targets) {
    const res = await seedOntology(t.url);
    console.log(
      `[db-seed-ontology] ${t.name}: upserted ${res.skosCount} SKOS concepts and ${res.schemaCount} validation schemas.`,
    );
  }
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().catch((error: unknown) => {
    console.error("[db-seed-ontology] error:", error);
    process.exitCode = 1;
  });
}
