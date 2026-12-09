#!/usr/bin/env python3
"""
Deterministically generate downstream artifacts from ontology/omc-profile.yaml
into ontology/generated/.

Artifacts:
1. SQL DDL skeleton (schema.sql)
2. JSON Schema (omc-profile.schema.json & schema.json)
3. JSON-LD @context (omc-profile.context.jsonld & context.jsonld)
4. SKOS Concepts (skos_concepts.json)
"""

import json
import subprocess
import sys
from pathlib import Path
import yaml

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
ONTOLOGY_YAML = ROOT_DIR / "ontology" / "omc-profile.yaml"
OUTPUT_DIR = ROOT_DIR / "ontology" / "generated"


def generate_skos_concepts(ontology_data: dict, output_path: Path) -> None:
    """Extract SKOS taxonomy concepts from LinkML enums into a deterministic JSON export."""
    hierarchical_schemes = [
        ("asset_function", "AssetFunctionCategory", "AssetType"),
        ("task_function", "TaskFunctionCategory", "TaskFunctionalClass"),
    ]
    flat_schemes = [
        ("task_structural", "TaskStructuralClass"),
        ("service_connector", "ServiceConnectorType"),
    ]

    enums = ontology_data.get("enums", {})
    exported_data: dict[str, list[dict]] = {}

    for scheme, cat_enum_name, item_enum_name in hierarchical_schemes:
        scheme_concepts: list[dict] = []
        cat_enum = enums.get(cat_enum_name, {})
        cat_values = cat_enum.get("permissible_values", {})

        cat_lens_map: dict[str, str | None] = {}

        # 1. Broad categories (roots)
        for cat_id, cat_info in sorted(cat_values.items(), key=lambda kv: kv[0]):
            ann = cat_info.get("annotations", {}) or {}
            lens_key = ann.get("default_lens_key") or None
            if lens_key == "":
                lens_key = None
            omc_iri = ann.get("omc_iri") or cat_info.get("meaning") or None
            pref_label = cat_info.get("title") or cat_id
            cat_lens_map[cat_id] = lens_key

            scheme_concepts.append(
                {
                    "ancestor_ids": [cat_id],
                    "broader_id": None,
                    "concept_id": cat_id,
                    "default_lens_key": lens_key,
                    "omc_iri": omc_iri,
                    "pref_label": pref_label,
                    "scheme": scheme,
                }
            )

        # 2. Permissible values (children)
        item_enum = enums.get(item_enum_name, {})
        item_values = item_enum.get("permissible_values", {})

        for item_id, item_info in sorted(item_values.items(), key=lambda kv: kv[0]):
            ann = item_info.get("annotations", {}) or {}
            broader_id = ann.get("skos_broader") or None
            omc_iri = ann.get("omc_class") or item_info.get("meaning") or None
            pref_label = item_info.get("title") or item_id
            default_lens_key = cat_lens_map.get(broader_id) if broader_id else None

            ancestors = [item_id]
            if broader_id:
                ancestors.append(broader_id)

            scheme_concepts.append(
                {
                    "ancestor_ids": ancestors,
                    "broader_id": broader_id,
                    "concept_id": item_id,
                    "default_lens_key": default_lens_key,
                    "omc_iri": omc_iri,
                    "pref_label": pref_label,
                    "scheme": scheme,
                }
            )

        # Stable sort: root concepts first (broader_id is None), then alphabetical by concept_id
        scheme_concepts.sort(key=lambda x: (x["broader_id"] is not None, x["concept_id"]))
        exported_data[scheme] = scheme_concepts

    for scheme, enum_name in flat_schemes:
        scheme_concepts = []
        enum_def = enums.get(enum_name, {})
        values = enum_def.get("permissible_values", {})

        for item_id, item_info in sorted(values.items(), key=lambda kv: kv[0]):
            ann = item_info.get("annotations", {}) or {}
            omc_iri = ann.get("omc_class") or item_info.get("meaning") or None
            pref_label = item_info.get("title") or item_id

            scheme_concepts.append(
                {
                    "ancestor_ids": [item_id],
                    "broader_id": None,
                    "concept_id": item_id,
                    "default_lens_key": None,
                    "omc_iri": omc_iri,
                    "pref_label": pref_label,
                    "scheme": scheme,
                }
            )

        scheme_concepts.sort(key=lambda x: (x["broader_id"] is not None, x["concept_id"]))
        exported_data[scheme] = scheme_concepts

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(exported_data, f, indent=2, sort_keys=True)
        f.write("\n")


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

    # 4. SKOS Concepts JSON
    skos_path = OUTPUT_DIR / "skos_concepts.json"
    print("  - Generating SKOS concepts (skos_concepts.json)...")
    with open(ONTOLOGY_YAML, encoding="utf-8") as f:
        ontology_data = yaml.safe_load(f)
    generate_skos_concepts(ontology_data, skos_path)

    print("Ontology artifacts generated successfully.")


if __name__ == "__main__":
    main()
