#!/usr/bin/env python3
"""
Deterministically generate downstream artifacts from ontology/omc-profile.yaml
into ontology/generated/.

Artifacts:
1. SQL DDL skeleton (schema.sql)
2. JSON Schema (omc-profile.schema.json & schema.json)
3. JSON-LD @context (omc-profile.context.jsonld & context.jsonld)
"""

import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
ONTOLOGY_YAML = ROOT_DIR / "ontology" / "omc-profile.yaml"
OUTPUT_DIR = ROOT_DIR / "ontology" / "generated"


def main():
    if not ONTOLOGY_YAML.exists():
        print(f"Error: {ONTOLOGY_YAML} not found", file=sys.stderr)
        sys.exit(1)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    print(f"Generating ontology artifacts from {ONTOLOGY_YAML} -> {OUTPUT_DIR}...")

    # 1. SQL DDL skeleton
    sql_path = OUTPUT_DIR / "schema.sql"
    print("  - Generating SQL DDL (schema.sql)...")
    res = subprocess.run(
        ["gen-sqlddl", "--dialect", "postgresql", str(ONTOLOGY_YAML)],
        capture_output=True,
        text=True,
        check=True,
    )
    sql_path.write_text(res.stdout, encoding="utf-8")

    # 2. JSON Schema
    json_schema_path = OUTPUT_DIR / "omc-profile.schema.json"
    print("  - Generating JSON Schema (omc-profile.schema.json)...")
    res = subprocess.run(
        ["gen-json-schema", str(ONTOLOGY_YAML)],
        capture_output=True,
        text=True,
        check=True,
    )
    json_schema_path.write_text(res.stdout, encoding="utf-8")
    (OUTPUT_DIR / "schema.json").write_text(res.stdout, encoding="utf-8")

    # 3. JSON-LD @context
    context_path = OUTPUT_DIR / "omc-profile.context.jsonld"
    print("  - Generating JSON-LD @context (omc-profile.context.jsonld)...")
    res = subprocess.run(
        ["gen-jsonld-context", str(ONTOLOGY_YAML)],
        capture_output=True,
        text=True,
        check=True,
    )
    context_path.write_text(res.stdout, encoding="utf-8")
    (OUTPUT_DIR / "context.jsonld").write_text(res.stdout, encoding="utf-8")

    print("Ontology artifacts generated successfully.")


if __name__ == "__main__":
    main()
