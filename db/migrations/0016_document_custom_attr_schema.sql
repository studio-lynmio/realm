-- migrate:up
INSERT INTO omc_core.custom_attr_schemas (entity_kind, subtype, schema_json)
VALUES (
  'document',
  '*',
  '{"type":"object","additionalProperties":true}'::json
)
ON CONFLICT (entity_kind, subtype) DO NOTHING;

-- migrate:down
DELETE FROM omc_core.custom_attr_schemas
WHERE entity_kind = 'document' AND subtype = '*';
