# Phase 1 Modeling Decisions Log (`lynmio-ontology`)

> **Architecture Notice**: Current ontology architecture, toolchain, and Phase 2 storage/validation contracts are governed by [ADR 002: Pure W3C Ontology SSOT & Whole-Row JSON-LD Validation](../../adr/002-pure-w3c-ontology-ssot.md). Historical notes below (such as `generate.py` or `lynmio:Entity`) are superseded where they conflict with ADR 002.

- **Date**: 2026-12-13
- **Status**: Approved for Phase 1 Incremental Execution
- **SSOT**: VocBench 3 (`https://ontology.lynmio.com`, project `lynmio-ontology`, base URI `https://lynmio.com/ontology/`)

---

## 1. Single Source of Truth (SSOT) & Synchronization Pipeline

- **Sole Write Authority**: VocBench 3 (`lynmio-ontology`, main graph `<https://lynmio.com/ontology/>`) is the sole write source of truth for the Studio Lynmio ontology.
- **Incremental Transactions Only**: All ontology mutations must be executed via incremental `sparql_update` (`DELETE`/`INSERT`) or `skos_ops` transactions so Semantic Turkey records full `History` and supports `Undo`. Full-graph clears or overwrites (`InputOutput/clearData`, `loadRDF`) are strictly prohibited.
- **One-Way Downstream Export**: Synchronization to Git and application code is strictly one-way:
  `VocBench 3 Export (includeInferred=false) → ontology/lynmio-profile.ttl → generate.py → PostgreSQL / TypeScript / Docs`

---

## 2. Language Policy

- **English-Only (`@en`)**: All ontology labels (`skos:prefLabel`, `skos:altLabel`), definitions (`skos:definition`), editorial notes, and annotations in `lynmio-ontology` are strictly `@en`.
- **Cleanup**: All legacy `@zh` language-tagged literals are removed from the main graph.

---

## 3. Task Modeling (`omc:Task` + BPMN 2.0)

- **Functional Classification (`TaskFunctionalClassScheme`)**: Retains the 14 official OMC v2.8 `omc:TaskAsFunction` individuals.
- **Structural Execution (`BpmnTaskTypeScheme`)**: Mounted independently under `lynmio:hasTaskStructuralCharacteristic` (`rdfs:subPropertyOf omc:hasTaskStructuralCharacteristic`) via `lynmio:hasBpmnTaskType`, keeping BPMN 2.0 execution semantics orthogonal to OMC functional classification without replacing `omc:TaskAsStructure`.
- **Service Task Adapters (`ServiceTaskImplementationScheme`)**: Formally promoted to production status (10 BPMN 2.0 service task implementation adapters under `lynmio:` namespace—custom Studio Lynmio extensions outside the BPMN 2.0 standard itself). All `PENDING REVIEW` `skos:editorialNote` markers on `lynmio:ServiceTaskImplementationScheme` and `lynmio:hasServiceTaskImplementation` are removed.

---

## 4. Asset Modeling (Option A: Orthogonal FC × SC)

- **Deprecation of Legacy `AssetTypeScheme`**: The legacy monolithic `lynmio:AssetTypeScheme` (including non-production IT items such as `rd_tool_asset` and `infra_asset`) and `lynmio:hasAssetType` are removed.
- **Orthogonal Split**:
  1. **`lynmio:AssetFunctionalClassScheme`** (`skos:exactMatch omc:AssetAsFunction`) via `lynmio:hasAssetFunctionalClass` (`rdfs:subPropertyOf omc:hasAssetFunctionalCharacteristic`) — captures production role/purpose aligned with OMC v2.8 `Asset.md` (`functionalType`: Artwork, Script & Reference, CG Model/Rig/Volume/PointCloud/Material/Shader/Map/UDIM, Production Character/Prop/SetDressing/Costume, Shot, Proxy, Audio, Color LUT/CDL, etc.).
  2. **`lynmio:AssetStructuralClassScheme`** (`skos:exactMatch omc:AssetAsStructure`) via `lynmio:hasAssetStructuralClass` (`rdfs:subPropertyOf omc:hasAssetStructuralCharacteristic`) — captures underlying technical form aligned with OMC v2.8 `AssetSC.md` (`structuralType`: `assetGroup`, `digital.image`, `digital.imageSequence`, `digital.movingImage`, `digital.audio`, `digital.audioVisual`, `digital.volume`, `digital.pointCloud`, `digital.procedural`, `digital.document`, `digital.structuredDocument`, `digital.data`, `geometry`, etc.).
- **Software-Agnostic Top-Level Ontology**: The top-level ontology remains OMC-native and software-agnostic. Pipeline-specific mappings (e.g., AYON `ProductType × Representation`) are handled in the pipeline integration layer rather than polluting the core ontology.

---

## 5. Context Modeling (Option A: Pure OMC v2.8 `omc:MediaCreationContext`)

- **Strict OMC Alignment**: `lynmio:ContextTypeScheme` is refactored to align strictly with OMC v2.8 `omc:MediaCreationContext` official subclasses and `Context.md` `contextType` values:
  - `lynmio:concept_context` (OMC `contextType = concept`)
  - `lynmio:narrative_context` (`skos:exactMatch omc:NarrativeContext`)
    - `lynmio:narrative_scene_context` (`skos:broader lynmio:narrative_context`, `skos:exactMatch omc:NarrativeSceneContext`)
  - `lynmio:production_context` (`skos:exactMatch omc:ProductionContext`)
    - `lynmio:production_scene_context` (`skos:broader lynmio:production_context`, `skos:exactMatch omc:ProductionSceneContext`)
      - `lynmio:editorial_sequence_context` (`skos:broader lynmio:production_scene_context`, `skos:exactMatch omc:EditorialSequenceContext`)
  - `lynmio:shoot_day_context` (`skos:exactMatch omc:ShootDayContext`)
- **Removal of Non-OMC / Misplaced Concepts**:
  - IT/infrastructure concepts (`web_property`, `compute_cluster`, `studio_ops_system`) and ad-hoc terms (`virtual_stage`, `narrative_arc`, `reel`) are removed from `ContextTypeScheme`.
  - Work hierarchy concepts (`project`, `episode`, `sequence`, `shot`) are not mixed into OMC `Context`: creative work hierarchy belongs to `cw:CreativeWork` / `schema:CreativeWorkSeries`, and shots belong to `omc:Asset` (`omc:Shot`).

---

## 6. Relationship Modeling (Standard OWL `owl:ObjectProperty` Architecture)

- **Removal of Fabricated `lynmio:Relationship`**: OMC v2.8 has no `omc:Relationship` class. The fabricated `lynmio:Relationship` class (with erroneous `skos:exactMatch omc:Relationship`) and `lynmio:RelationshipTypeScheme` (13 `skos:Concept` individuals) are removed.
- **13 Standard `owl:ObjectProperty` Predicates**: Replaced by a unified super-property `lynmio:realmRelation a owl:ObjectProperty` (`rdfs:domain lynmio:Entity`, `rdfs:range lynmio:Entity`) with 13 `rdfs:subPropertyOf lynmio:realmRelation` object properties:
  1. `lynmio:dependsOn` (`DEPENDS_ON`)
  2. `lynmio:partOf` (`PART_OF`, `rdfs:subPropertyOf dct:isPartOf`)
  3. `lynmio:instanceOf` (`INSTANCE_OF`)
  4. `lynmio:derivedFrom` (`DERIVED_FROM`, `owl:equivalentProperty prov:wasDerivedFrom`)
  5. `lynmio:inputTo` (`INPUT_TO`, inverse direction of `prov:used`)
  6. `lynmio:outputOf` (`OUTPUT_OF`, `owl:equivalentProperty prov:wasGeneratedBy`)
  7. `lynmio:assignedTo` (`ASSIGNED_TO`, `rdfs:subPropertyOf prov:wasAssociatedWith`)
  8. `lynmio:inContext` (`IN_CONTEXT`)
  9. `lynmio:deliveredTo` (`DELIVERED_TO`)
  10. `lynmio:documents` (`DOCUMENTS`)
  11. `lynmio:references` (`REFERENCES`, `rdfs:subPropertyOf dct:references`)
  12. `lynmio:potentialOwner` (`POTENTIAL_OWNER`, WS-HumanTask 1.1)
  13. `lynmio:excludedOwner` (`EXCLUDED_OWNER`, WS-HumanTask 1.1)
- **Phase 2 Projection**: In Phase 2, `generate.py` will read `skos:notation` on each `rdfs:subPropertyOf lynmio:realmRelation` property to project PostgreSQL `omc_core.relationships` constraints and TypeScript `RelationshipType` enums.
