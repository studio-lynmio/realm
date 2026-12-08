-- migrate:up

-- 1. Update entities_entity_kind_check
ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS entities_entity_kind_check;

ALTER TABLE omc_core.entities
  ADD CONSTRAINT entities_entity_kind_check CHECK (
    entity_kind IN ('asset', 'task', 'context', 'participant', 'distribution_channel', 'document')
  );

-- 2. Update chk_entities_status_by_kind (preserving paused on task from 0008)
ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS chk_entities_status_by_kind;

ALTER TABLE omc_core.entities
  ADD CONSTRAINT chk_entities_status_by_kind CHECK (
    (entity_kind = 'asset' AND status IN ('draft', 'in_progress', 'in_review', 'approved', 'published', 'archived')) OR
    (entity_kind = 'task' AND status IN ('todo', 'in_progress', 'paused', 'blocked', 'in_review', 'done', 'cancelled')) OR
    (entity_kind = 'context' AND status IN ('planned', 'active', 'locked', 'completed', 'archived')) OR
    (entity_kind = 'distribution_channel' AND status IN ('planned', 'submitted', 'live', 'deprecated', 'archived')) OR
    (entity_kind = 'participant' AND status IN ('active', 'inactive', 'archived')) OR
    (entity_kind = 'document' AND status IN ('draft', 'active', 'archived'))
  );

-- 3. Update relationships_relationship_type_check
ALTER TABLE omc_core.relationships
  DROP CONSTRAINT IF EXISTS relationships_relationship_type_check;

ALTER TABLE omc_core.relationships
  ADD CONSTRAINT relationships_relationship_type_check CHECK (
    relationship_type IN (
      'DEPENDS_ON',
      'PART_OF',
      'INSTANCE_OF',
      'DERIVED_FROM',
      'INPUT_TO',
      'OUTPUT_OF',
      'ASSIGNED_TO',
      'IN_CONTEXT',
      'DELIVERED_TO',
      'DOCUMENTS',
      'REFERENCES'
    )
  );

-- 4. Update entities_insert_policy & entities_update_policy
DROP POLICY IF EXISTS entities_insert_policy ON omc_core.entities;
CREATE POLICY entities_insert_policy ON omc_core.entities
  FOR INSERT
  WITH CHECK (
    pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER')
    OR (
      entity_kind IN ('context', 'distribution_channel')
      AND pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    )
    OR (
      entity_kind IN ('asset', 'task', 'document')
      AND pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
    )
  );

DROP POLICY IF EXISTS entities_update_policy ON omc_core.entities;
CREATE POLICY entities_update_policy ON omc_core.entities
  FOR UPDATE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND entity_kind IN ('asset', 'task', 'document')
      AND (
        created_by = omc_core.current_caller_sub()
        OR EXISTS (
          SELECT 1
          FROM omc_core.tasks t
          JOIN omc_core.participants p ON p.entity_id = t.assignee_id
          WHERE t.entity_id = entities.id
            AND p.oidc_sub = omc_core.current_caller_sub()
        )
        OR EXISTS (
          SELECT 1
          FROM omc_core.relationships r
          JOIN omc_core.participants p ON p.entity_id = r.target_id
          WHERE r.source_id = entities.id
            AND r.relationship_type = 'ASSIGNED_TO'
            AND p.oidc_sub = omc_core.current_caller_sub()
        )
      )
    )
  )
  WITH CHECK (
    pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
  );

-- 5. Create omc_core.documents
CREATE TABLE omc_core.documents (
  entity_id uuid PRIMARY KEY,
  entity_kind text NOT NULL DEFAULT 'document' CHECK (entity_kind = 'document'),
  FOREIGN KEY (entity_id, entity_kind)
    REFERENCES omc_core.entities (id, entity_kind) ON DELETE CASCADE,
  doc_type text NOT NULL DEFAULT 'page' CHECK (
    doc_type IN ('page', 'brief', 'meeting_note', 'spec')
  ),
  parent_doc_id uuid REFERENCES omc_core.documents (entity_id) ON DELETE SET NULL,
  context_id uuid REFERENCES omc_core.contexts (entity_id) ON DELETE SET NULL,
  sort_order double precision NOT NULL DEFAULT 0,
  icon text,
  content_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  content_md text NOT NULL DEFAULT '',
  yjs_state bytea,
  CONSTRAINT chk_documents_parent_not_self CHECK (parent_doc_id IS NULL OR parent_doc_id <> entity_id)
);

CREATE INDEX idx_documents_tree ON omc_core.documents (context_id, parent_doc_id, sort_order);
CREATE INDEX idx_documents_parent ON omc_core.documents (parent_doc_id);
CREATE INDEX idx_documents_fts ON omc_core.documents USING gin (to_tsvector('simple', content_md));

-- 6. RLS and Grants for omc_core.documents
ALTER TABLE omc_core.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE omc_core.documents FORCE ROW LEVEL SECURITY;

CREATE POLICY documents_select_policy ON omc_core.documents
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM omc_core.entities e
      WHERE e.id = documents.entity_id
        AND (e.deleted_at IS NULL OR pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER'))
    )
  );

CREATE POLICY documents_insert_policy ON omc_core.documents
  FOR INSERT
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

CREATE POLICY documents_update_policy ON omc_core.documents
  FOR UPDATE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND EXISTS (
        SELECT 1 FROM omc_core.entities e
        WHERE e.id = documents.entity_id
          AND e.created_by = omc_core.current_caller_sub()
      )
    )
  )
  WITH CHECK (pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER'));

CREATE POLICY documents_delete_policy ON omc_core.documents
  FOR DELETE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND EXISTS (
        SELECT 1 FROM omc_core.entities e
        WHERE e.id = documents.entity_id
          AND e.created_by = omc_core.current_caller_sub()
      )
    )
  );

GRANT SELECT (
  entity_id, entity_kind, doc_type, parent_doc_id, context_id, sort_order, icon, content_json, content_md
) ON omc_core.documents TO studio_anon, studio_artist, studio_director, studio_admin;

-- 7. View api.v1_documents
CREATE OR REPLACE VIEW api.v1_documents
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.entity_kind,
  e.code,
  e.name,
  e.description,
  e.status,
  e.custom_attrs,
  e.created_by,
  e.created_at,
  e.updated_at,
  e.deleted_at,
  d.doc_type,
  d.parent_doc_id,
  d.context_id,
  d.sort_order,
  d.icon,
  d.content_json,
  d.content_md,
  e.archived_at,
  e.external_links,
  e.notes
FROM omc_core.entities e
JOIN omc_core.documents d ON d.entity_id = e.id;

COMMENT ON VIEW api.v1_documents IS E'@primaryKey id\n@foreignKey (parent_doc_id) references api.v1_documents (id)\n@foreignKey (context_id) references api.v1_contexts (id)';

GRANT SELECT ON api.v1_documents
  TO studio_anon, studio_artist, studio_director, studio_admin;

-- migrate:down
DROP VIEW IF EXISTS api.v1_documents CASCADE;
DROP TABLE IF EXISTS omc_core.documents CASCADE;

DROP POLICY IF EXISTS entities_update_policy ON omc_core.entities;
CREATE POLICY entities_update_policy ON omc_core.entities
  FOR UPDATE
  USING (
    pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    OR (
      pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
      AND entity_kind IN ('asset', 'task')
      AND (
        created_by = omc_core.current_caller_sub()
        OR EXISTS (
          SELECT 1
          FROM omc_core.tasks t
          JOIN omc_core.participants p ON p.entity_id = t.assignee_id
          WHERE t.entity_id = entities.id
            AND p.oidc_sub = omc_core.current_caller_sub()
        )
        OR EXISTS (
          SELECT 1
          FROM omc_core.relationships r
          JOIN omc_core.participants p ON p.entity_id = r.target_id
          WHERE r.source_id = entities.id
            AND r.relationship_type = 'ASSIGNED_TO'
            AND p.oidc_sub = omc_core.current_caller_sub()
        )
      )
    )
  )
  WITH CHECK (
    pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
  );

DROP POLICY IF EXISTS entities_insert_policy ON omc_core.entities;
CREATE POLICY entities_insert_policy ON omc_core.entities
  FOR INSERT
  WITH CHECK (
    pg_has_role(omc_core.current_caller_role(), 'studio_admin', 'MEMBER')
    OR (
      entity_kind IN ('context', 'distribution_channel')
      AND pg_has_role(omc_core.current_caller_role(), 'studio_director', 'MEMBER')
    )
    OR (
      entity_kind IN ('asset', 'task')
      AND pg_has_role(omc_core.current_caller_role(), 'studio_artist', 'MEMBER')
    )
  );

ALTER TABLE omc_core.relationships
  DROP CONSTRAINT IF EXISTS relationships_relationship_type_check;

ALTER TABLE omc_core.relationships
  ADD CONSTRAINT relationships_relationship_type_check CHECK (
    relationship_type IN (
      'DEPENDS_ON',
      'PART_OF',
      'INSTANCE_OF',
      'DERIVED_FROM',
      'INPUT_TO',
      'OUTPUT_OF',
      'ASSIGNED_TO',
      'IN_CONTEXT',
      'DELIVERED_TO'
    )
  );

ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS chk_entities_status_by_kind;

ALTER TABLE omc_core.entities
  ADD CONSTRAINT chk_entities_status_by_kind CHECK (
    (entity_kind = 'asset' AND status IN ('draft', 'in_progress', 'in_review', 'approved', 'published', 'archived')) OR
    (entity_kind = 'task' AND status IN ('todo', 'in_progress', 'paused', 'blocked', 'in_review', 'done', 'cancelled')) OR
    (entity_kind = 'context' AND status IN ('planned', 'active', 'locked', 'completed', 'archived')) OR
    (entity_kind = 'distribution_channel' AND status IN ('planned', 'submitted', 'live', 'deprecated', 'archived')) OR
    (entity_kind = 'participant' AND status IN ('active', 'inactive', 'archived'))
  );

ALTER TABLE omc_core.entities
  DROP CONSTRAINT IF EXISTS entities_entity_kind_check;

ALTER TABLE omc_core.entities
  ADD CONSTRAINT entities_entity_kind_check CHECK (
    entity_kind IN ('asset', 'task', 'context', 'participant', 'distribution_channel')
  );
