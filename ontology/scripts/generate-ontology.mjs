import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const CACHE_DIR = path.join(ROOT, ".cache", "ontology-tools");
const GENERATED_DIR = path.join(ROOT, "ontology", "generated");
const JSON_SCHEMA_DIR = path.join(GENERATED_DIR, "json-schema");

const ROBOT_JAR = process.env.ROBOT_JAR ?? path.join(CACHE_DIR, "robot.jar");
const SHACL_PLAY_JAR =
  process.env.SHACL_PLAY_JAR ??
  path.join(CACHE_DIR, "shacl-play-app-0.12.7-onejar.jar");

const ROBOT_VERSION = "v1.9.7";
const SHACL_PLAY_VERSION = "0.12.7";

function ensureTool(jarPath, url) {
  if (existsSync(jarPath)) {
    return;
  }
  mkdirSync(path.dirname(jarPath), { recursive: true });
  console.log(`Downloading ${url} -> ${jarPath}`);
  execFileSync("curl", ["-fsSL", "-o", jarPath, url], { stdio: "inherit" });
}

function run(cmd, args) {
  execFileSync(cmd, args, { cwd: ROOT, stdio: "inherit" });
}

function parseCsvLine(line) {
  const fields = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

ensureTool(
  ROBOT_JAR,
  `https://github.com/ontodev/robot/releases/download/${ROBOT_VERSION}/robot.jar`,
);
ensureTool(
  SHACL_PLAY_JAR,
  `https://github.com/sparna-git/shacl-play/releases/download/${SHACL_PLAY_VERSION}/shacl-play-app-${SHACL_PLAY_VERSION}-onejar.jar`,
);

mkdirSync(CACHE_DIR, { recursive: true });
rmSync(GENERATED_DIR, { recursive: true, force: true });
mkdirSync(JSON_SCHEMA_DIR, { recursive: true });

const profilePath = path.join(ROOT, "ontology", "lynmio-profile.ttl");
const shapesPath = path.join(ROOT, "ontology", "lynmio-shapes.shacl.ttl");
const contextOutPath = path.join(GENERATED_DIR, "context.jsonld");
const innerContextPath = path.join(CACHE_DIR, "context-inner.json");
const sparqlQueryPath = path.join(
  ROOT,
  "ontology",
  "scripts",
  "export-skos.rq",
);
const skosCsvPath = path.join(GENERATED_DIR, "skos-concepts.csv");
const skosJsonPath = path.join(GENERATED_DIR, "skos-concepts.json");
const tsTypesPath = path.join(GENERATED_DIR, "ontology.types.ts");

console.log("1/4 Generating JSON-LD @context via SHACL Play! CLI...");
run("java", [
  "-jar",
  SHACL_PLAY_JAR,
  "generatecontext",
  "-i",
  shapesPath,
  "-o",
  contextOutPath,
]);

const contextDoc = JSON.parse(readFileSync(contextOutPath, "utf8"));
writeFileSync(
  innerContextPath,
  `${JSON.stringify(contextDoc["@context"], null, 2)}\n`,
);

console.log("2/4 Generating Draft 2020-12 JSON Schemas via SHACL Play! CLI...");
const shapes = [
  {
    file: "omc-task.schema.json",
    uri: "https://lynmio.com/ontology/TaskShape",
  },
  {
    file: "omc-asset.schema.json",
    uri: "https://lynmio.com/ontology/AssetShape",
  },
  {
    file: "omc-participant.schema.json",
    uri: "https://lynmio.com/ontology/ParticipantShape",
  },
  {
    file: "omc-media-creation-context.schema.json",
    uri: "https://lynmio.com/ontology/MediaCreationContextShape",
  },
  {
    file: "omc-digital-document.schema.json",
    uri: "https://lynmio.com/ontology/DigitalDocumentShape",
  },
  {
    file: "omd-distribution-channel.schema.json",
    uri: "https://lynmio.com/ontology/DistributionChannelShape",
  },
  {
    file: "prov-activity.schema.json",
    uri: "https://lynmio.com/ontology/ProvActivityShape",
  },
];

for (const shape of shapes) {
  run("java", [
    "-jar",
    SHACL_PLAY_JAR,
    "jsonschema",
    "-c",
    innerContextPath,
    "-i",
    shapesPath,
    "-o",
    path.join(JSON_SCHEMA_DIR, shape.file),
    "-u",
    shape.uri,
  ]);
}

console.log("3/4 Exporting Full-IRI SKOS seed data via robot query...");
run("java", [
  "-jar",
  ROBOT_JAR,
  "query",
  "--input",
  profilePath,
  "--query",
  sparqlQueryPath,
  skosCsvPath,
]);

const csvLines = readFileSync(skosCsvPath, "utf8")
  .replace(/\r\n/g, "\n")
  .trim()
  .split("\n");
const headers = parseCsvLine(csvLines[0] ?? "");
const idxConcept = headers.indexOf("concept_iri");
const idxScheme = headers.indexOf("scheme_iri");
const idxNotation = headers.indexOf("notation");
const idxPrefLabel = headers.indexOf("pref_label");

const skosRecords = csvLines
  .slice(1)
  .filter((line) => line.trim().length > 0)
  .map((line) => {
    const cols = parseCsvLine(line);
    const conceptIri = cols[idxConcept] ?? "";
    const schemeIri = cols[idxScheme] ?? "";
    const notation =
      (cols[idxNotation] ?? "").trim() ||
      conceptIri.split("/").pop()?.split("#").pop() ||
      conceptIri;
    const prefLabel = (cols[idxPrefLabel] ?? "").trim() || notation;
    return {
      concept_iri: conceptIri,
      scheme_iri: schemeIri,
      notation,
      pref_label: prefLabel,
    };
  })
  .sort((a, b) =>
    `${a.scheme_iri}|${a.notation}|${a.concept_iri}`.localeCompare(
      `${b.scheme_iri}|${b.notation}|${b.concept_iri}`,
    ),
  );

writeFileSync(skosJsonPath, `${JSON.stringify(skosRecords, null, 2)}\n`);

console.log("4/4 Generating TypeScript definitions...");
const schemes = Array.from(
  new Set(skosRecords.map((r) => r.scheme_iri)),
).sort();
const byScheme = (schemeLocalName) =>
  skosRecords
    .filter(
      (r) => r.scheme_iri === `https://lynmio.com/ontology/${schemeLocalName}`,
    )
    .map((r) => r.notation);

const formatUnion = (items) =>
  items.length > 0 ? items.map((v) => `  | "${v}"`).join("\n") : "  never";

const tsOutput = `// Auto-generated by pnpm generate:ontology. Do NOT edit manually.

export interface SkosConceptRecord {
  readonly concept_iri: string;
  readonly scheme_iri: string;
  readonly notation: string;
  readonly pref_label: string;
}

export const SKOS_SCHEME_IRIS = {
${schemes
  .map((s) => {
    const key = s.split("/").pop() ?? s;
    return `  ${key}: "${s}",`;
  })
  .join("\n")}
} as const;

export type SkosSchemeKey = keyof typeof SKOS_SCHEME_IRIS;
export type SkosSchemeIri = (typeof SKOS_SCHEME_IRIS)[SkosSchemeKey];

export type EntityTypeIri =
  | "https://movielabs.com/omc/rdf/schema/v2.8#Task"
  | "https://movielabs.com/omc/rdf/schema/v2.8#Asset"
  | "https://movielabs.com/omc/rdf/schema/v2.8#Participant"
  | "https://movielabs.com/omc/rdf/schema/v2.8#MediaCreationContext"
  | "https://movielabs.com/omc/rdf/schema/v2.8#DigitalDocument"
  | "https://movielabs.com/omd/rdf/schema/v2.8#DistributionChannel"
  | "http://www.w3.org/ns/prov#Activity";

export type TaskFunctionalClassNotation =
${formatUnion(byScheme("TaskFunctionalClassScheme"))};

export type TaskTypeNotation =
${formatUnion(byScheme("TaskTypeScheme"))};

export type ServiceTaskImplementationNotation =
${formatUnion(byScheme("ServiceTaskImplementationScheme"))};

export type TaskStatusNotation =
${formatUnion(byScheme("TaskStatusScheme"))};

export type ContextTypeNotation =
${formatUnion(byScheme("ContextTypeScheme"))};

export type AssetFunctionalClassNotation =
${formatUnion(byScheme("AssetFunctionalClassScheme"))};

export type AssetStructuralClassNotation =
${formatUnion(byScheme("AssetStructuralClassScheme"))};
`;

writeFileSync(tsTypesPath, tsOutput);
console.log("Ontology artifacts generated in ontology/generated/.");
