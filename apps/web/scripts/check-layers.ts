import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, "../src");

type LayerName = "ui" | "domain" | "features" | "pages";

const ALLOWED_TARGETS: Record<LayerName, ReadonlySet<LayerName>> = {
  ui: new Set(["ui"]),
  domain: new Set(["domain"]),
  features: new Set(["ui", "domain", "features"]),
  pages: new Set(["ui", "domain", "features", "pages"]),
};

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx"]);

function walkSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "gql" || entry.name === "node_modules") {
        continue;
      }
      results.push(...walkSourceFiles(fullPath));
    } else if (
      entry.isFile() &&
      SOURCE_EXTENSIONS.has(path.extname(entry.name))
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

function getLayerForFile(filePath: string): LayerName | "root" {
  const rel = path.relative(SRC_ROOT, filePath).split(path.sep);
  const top = rel[0];
  if (
    top === "ui" ||
    top === "domain" ||
    top === "features" ||
    top === "pages"
  ) {
    return top;
  }
  return "root";
}

function stripComments(sourceText: string): string {
  return sourceText.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*$/gm, "");
}

function collectModuleSpecifiers(
  _filePath: string,
  sourceText: string,
): string[] {
  const cleaned = stripComments(sourceText);
  const specifiers: string[] = [];

  const patterns = [
    /\b(?:import|export)\s+(?:type\s+)?(?:[^"'`;]*?\s+from\s+)?["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];

  for (const pattern of patterns) {
    for (const match of cleaned.matchAll(pattern)) {
      const specifier = match[1];
      if (specifier) {
        specifiers.push(specifier);
      }
    }
  }

  return specifiers;
}

function resolveRelativeTarget(
  fromFile: string,
  specifier: string,
): string | null {
  if (!specifier.startsWith(".")) {
    return null;
  }
  return path.resolve(path.dirname(fromFile), specifier);
}

function main(): void {
  const files = walkSourceFiles(SRC_ROOT);
  const violations: string[] = [];

  for (const file of files) {
    const relFromSrc = path.relative(SRC_ROOT, file);
    const sourceLayer = getLayerForFile(file);
    const text = fs.readFileSync(file, "utf8");
    const specifiers = collectModuleSpecifiers(file, text);

    for (const specifier of specifiers) {
      if (
        specifier.includes("/gql") ||
        specifier === "../gql" ||
        specifier === "./gql"
      ) {
        violations.push(
          `${relFromSrc}: forbidden pre-M-INT import from generated gql directory ("${specifier}")`,
        );
        continue;
      }

      const resolved = resolveRelativeTarget(file, specifier);
      if (!resolved) {
        continue;
      }
      const targetRel = path.relative(SRC_ROOT, resolved);
      if (targetRel.startsWith("..")) {
        // Allow generated ontology metadata imports from root ontology/generated
        if (resolved.includes(path.join("ontology", "generated"))) {
          continue;
        }
        violations.push(
          `${relFromSrc}: escapes src/ boundary ("${specifier}")`,
        );
        continue;
      }

      const targetTop = targetRel.split(path.sep)[0];
      if (targetTop === "gql") {
        violations.push(
          `${relFromSrc}: forbidden pre-M-INT import from src/gql ("${specifier}")`,
        );
        continue;
      }

      if (sourceLayer === "root") {
        // src/main.tsx or src/App entrypoints may import from pages/ or ui/
        continue;
      }

      if (
        targetTop === "ui" ||
        targetTop === "domain" ||
        targetTop === "features" ||
        targetTop === "pages"
      ) {
        const allowed = ALLOWED_TARGETS[sourceLayer];
        if (!allowed.has(targetTop)) {
          violations.push(
            `${relFromSrc} (layer=${sourceLayer}): cannot import from layer=${targetTop} ("${specifier}")`,
          );
        }
      }
    }
  }

  if (violations.length > 0) {
    console.error("Layer architecture violations found:");
    for (const v of violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }

  console.log(
    `Layer check passed (${files.length} source files verified: ui -> domain -> features -> pages).`,
  );
}

main();
