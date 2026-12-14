-- migrate:up
-- Phase 4C-1: Expose omc_meta.skos_concepts and omc_meta.validation_schemas
-- via strict read-only PostGraphile v5 views (security_invoker = true).

CREATE OR REPLACE VIEW api.v1_skos_concepts
WITH (security_invoker = true) AS
SELECT
  concept_iri,
  scheme_iri,
  exact_match_iri,
  notation,
  curie,
  pref_label
FROM omc_meta.skos_concepts
ORDER BY scheme_iri ASC, notation ASC, concept_iri ASC;

COMMENT ON VIEW api.v1_skos_concepts IS E'@primaryKey concept_iri\n@behavior -insert -update -delete';

GRANT SELECT ON api.v1_skos_concepts
  TO studio_anon, studio_artist, studio_director, studio_admin;

CREATE OR REPLACE VIEW api.v1_validation_schemas
WITH (security_invoker = true) AS
SELECT
  entity_type,
  jsonld_context_iri,
  schema_json,
  is_active,
  created_at
FROM omc_meta.validation_schemas
WHERE is_active = true
ORDER BY entity_type ASC, jsonld_context_iri ASC;

COMMENT ON VIEW api.v1_validation_schemas IS E'@primaryKey entity_type,jsonld_context_iri\n@behavior -insert -update -delete';

GRANT SELECT ON api.v1_validation_schemas
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- migrate:down
DROP VIEW IF EXISTS api.v1_validation_schemas;
DROP VIEW IF EXISTS api.v1_skos_concepts;
