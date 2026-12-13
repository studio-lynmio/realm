import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const CACHE_DIR = path.join(ROOT, ".cache", "ontology-tools");
const ROBOT_JAR = process.env.ROBOT_JAR ?? path.join(CACHE_DIR, "robot.jar");
const ROBOT_VERSION = "v1.9.7";

function ensureRobotJar() {
  if (existsSync(ROBOT_JAR)) {
    return;
  }
  mkdirSync(path.dirname(ROBOT_JAR), { recursive: true });
  const url = `https://github.com/ontodev/robot/releases/download/${ROBOT_VERSION}/robot.jar`;
  console.log(`Downloading ${url} -> ${ROBOT_JAR}`);
  execFileSync("curl", ["-fsSL", "-o", ROBOT_JAR, url], { stdio: "inherit" });
}

function run(cmd, args) {
  execFileSync(cmd, args, { cwd: ROOT, stdio: "inherit" });
}

ensureRobotJar();
mkdirSync(CACHE_DIR, { recursive: true });

const profilePath = path.join(ROOT, "ontology", "lynmio-profile.ttl");
const shapesPath = path.join(ROOT, "ontology", "lynmio-shapes.shacl.ttl");
const reportProfilePath = path.join(ROOT, "ontology", "robot-profile.txt");
const reasonedPath = path.join(CACHE_DIR, "reasoned.ttl");
const reportOutPath = path.join(CACHE_DIR, "robot-report.tsv");
const validFixture = path.join(
  ROOT,
  "ontology",
  "tests",
  "fixtures",
  "valid.ttl",
);
const invalidFixture = path.join(
  ROOT,
  "ontology",
  "tests",
  "fixtures",
  "invalid.ttl",
);

console.log("1/4 Running ROBOT ELK reasoner on ontology/lynmio-profile.ttl...");
run("java", [
  "-jar",
  ROBOT_JAR,
  "reason",
  "--input",
  profilePath,
  "--reasoner",
  "ELK",
  "--output",
  reasonedPath,
]);

console.log("2/4 Running ROBOT report on ontology/lynmio-profile.ttl...");
run("java", [
  "-jar",
  ROBOT_JAR,
  "report",
  "--input",
  profilePath,
  "--profile",
  reportProfilePath,
  "--fail-on",
  "error",
  "--output",
  reportOutPath,
]);

console.log("3/4 Running pySHACL Meta-SHACL + valid fixture check...");
run("uvx", [
  "--from",
  "pyshacl",
  "pyshacl",
  "-m",
  "-s",
  shapesPath,
  validFixture,
]);

console.log("4/4 Running pySHACL negative fixture check (must reject)...");
let rejected = false;
try {
  execFileSync(
    "uvx",
    ["--from", "pyshacl", "pyshacl", "-m", "-s", shapesPath, invalidFixture],
    { cwd: ROOT, stdio: "pipe" },
  );
} catch {
  rejected = true;
}

if (!rejected) {
  console.error("ERROR: pySHACL unexpectedly accepted invalid.ttl!");
  process.exit(1);
}

console.log("Ontology lint & SHACL fixture checks passed.");
