# Ontology, Naming & PostgreSQL Invariants

Authoritative details: `docs/adr/002-pure-w3c-ontology-ssot.md` & `docs/standards/naming-conventions.md`.

1. **Pure W3C Dual-File SSOT (No LinkML)**:
   - `ontology/lynmio-profile.ttl` is owned exclusively by **VocBench 3** via incremental transactions (preserve `History`; never hand-edit in Git; never call `clearData` / `loadRDF`).
   - `ontology/lynmio-shapes.shacl.ttl` is Git-managed; always use explicit `lynmio:` prefix (never empty `""` prefix) and bind `sh:path` directly to concrete persisted sub-properties (never rely on `rdfs:subPropertyOf` inference).
2. **Native Reuse & Ontology Boundaries**:
   - Reuse native classes directly (`omc:Task`, `omc:Asset`, `omc:Participant`, `omc:MediaCreationContext`, `omc:DigitalDocument`, `omd:DistributionChannel`, `prov:Activity`). Never create private wrapper subclasses or non-existent `omc:Entity`.
   - Use `schema:domainIncludes` / `schema:rangeIncludes` on `lynmio:` properties (no `rdfs:domain` / `rdfs:range`). Model `TaskType` via two-layer specialization (`lynmio:TaskType subClassOf omc:TaskAsStructure`, `lynmio:hasTaskType subPropertyOf omc:hasTaskStructuralCharacteristic`).
   - Keep `SavedView`, `WorkflowDefinition`, `WorkflowInstance`, and UI metadata out of the ontology (sink to `app` / `workflow` schemas).
3. **Verbatim Cross-Layer Naming (Preserve `has_`)**:
   - All PG columns, GraphQL fields, and JSON-LD keys copy the ontology local name verbatim with mechanical `camelCase ↔ snake_case` conversion only (preserve `has_`; only shorten PG index/constraint names if >63 bytes). Retired aliases: `service_connector`, `context_url`, `custom_attrs`, `taskKind`, `omc_iri`.
   - UI labels read `skos:prefLabel` → `rdfs:label`; narrow-column overrides use SHACL `sh:name` only. WS-HumanTask spellings: single-p `isSkipable`, `exit`/`error`, terminal availability `"final"`.
4. **PostgreSQL Method B, Whole-Row Validation & SKOS FK**:
   - **PostGraphile v5 introspects ONLY the `api` schema** (versioned views + `VOLATILE` RPCs + RLS); never expose `omc_core` directly.
   - Domain tables use fixed columns + `jsonld_context_iri` + `extra_properties` (`jsonb`, no `@context` or fixed-column duplicates) + optional unvalidated `custom_data` (`jsonb`).
   - Define **one single** assembly helper `omc_core.<entity_singular>_to_jsonld(row)` per entity table (`jsonb_strip_nulls(...) || COALESCE(extra_properties, '{}'::jsonb)`), and reuse it in both the `BEFORE INSERT OR UPDATE` trigger and `api` views/computed fields (never duplicate assembly logic).
   - Validate writes via `BEFORE INSERT OR UPDATE` trigger assembling full JSON-LD against `omc_meta.validation_schemas` using `pg_jsonschema` with **OWL reasoning OFF** at runtime (offline graph analysis strictly: SHACL validate → OWL reason → optional SHACL recheck).
   - `omc_meta.skos_concepts` uses **Full Absolute IRI** PK/FK (`concept_iri`, `scheme_iri`, `UNIQUE (scheme_iri, concept_iri)`); never use CURIEs as DB keys. Compile JSON Schema with SHACL Play! `Ignore constant values` so dynamic SKOS validation stays on PG FKs.
5. **Workflow vs. UI Separation**:
   - Persist WS-HumanTask transitions in `workflow.task_transition_rules` (`from_status_iri`, `to_status_iri`, `operation_code`, `actor_kind IN ('human','system')`)—never in `omc_core` and never storing `ui_placement`. Keep popover/menu layout strictly in frontend config (or `app` schema).
6. **CI & Codegen Gate**:
   - `pnpm verify` runs containerized `ROBOT` (OWL consistency/report) + `pyshacl -m` (Meta-SHACL) independently on model files; `pnpm generate:ontology` runs containerized `SHACL Play! CLI` + `robot query`.
