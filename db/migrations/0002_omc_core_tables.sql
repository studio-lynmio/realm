-- migrate:up
CREATE OR REPLACE FUNCTION omc_core.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TABLE omc_core.entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_kind text NOT NULL CHECK (
    entity_kind IN ('asset', 'task', 'context', 'participant', 'distribution_channel')
  ),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL,
  custom_attrs jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, entity_kind),
  CONSTRAINT chk_entities_status_by_kind CHECK (
    (entity_kind = 'asset' AND status IN ('draft', 'in_progress', 'in_review', 'approved', 'published', 'archived')) OR
    (entity_kind = 'task' AND status IN ('todo', 'in_progress', 'blocked', 'in_review', 'done', 'cancelled')) OR
    (entity_kind = 'context' AND status IN ('planned', 'active', 'locked', 'completed', 'archived')) OR
    (entity_kind = 'distribution_channel' AND status IN ('planned', 'submitted', 'live', 'deprecated', 'archived')) OR
    (entity_kind = 'participant' AND status IN ('active', 'inactive', 'archived'))
  )
);

CREATE TRIGGER trg_entities_updated_at
  BEFORE UPDATE ON omc_core.entities
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.touch_updated_at();

CREATE TABLE omc_core.contexts (
  entity_id uuid PRIMARY KEY,
  entity_kind text NOT NULL DEFAULT 'context' CHECK (entity_kind = 'context'),
  FOREIGN KEY (entity_id, entity_kind)
    REFERENCES omc_core.entities (id, entity_kind) ON DELETE CASCADE,
  context_type text NOT NULL CHECK (
    context_type IN ('project', 'episode', 'sequence', 'shot', 'virtual_stage')
  ),
  parent_context_id uuid REFERENCES omc_core.contexts (entity_id),
  frame_start int,
  frame_end int,
  fps numeric(6, 3),
  CHECK (frame_start IS NULL OR frame_end IS NULL OR frame_start <= frame_end),
  CHECK (fps IS NULL OR fps > 0)
);

CREATE TABLE omc_core.participants (
  entity_id uuid PRIMARY KEY,
  entity_kind text NOT NULL DEFAULT 'participant' CHECK (entity_kind = 'participant'),
  FOREIGN KEY (entity_id, entity_kind)
    REFERENCES omc_core.entities (id, entity_kind) ON DELETE CASCADE,
  participant_type text NOT NULL CHECK (
    participant_type IN ('artist', 'director', 'td', 'admin', 'pipeline_tool')
  ),
  oidc_sub text UNIQUE,
  role_tier text NOT NULL CHECK (
    role_tier IN ('studio_anon', 'studio_artist', 'studio_director', 'studio_admin')
  ),
  email text,
  department text,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE omc_core.assets (
  entity_id uuid PRIMARY KEY,
  entity_kind text NOT NULL DEFAULT 'asset' CHECK (entity_kind = 'asset'),
  FOREIGN KEY (entity_id, entity_kind)
    REFERENCES omc_core.entities (id, entity_kind) ON DELETE CASCADE,
  asset_type text NOT NULL CHECK (
    asset_type IN (
      'character',
      'prop',
      'environment',
      'rig',
      'lookdev',
      'texture',
      'groom',
      'animation_clip',
      'camera_rig',
      'fx_cache',
      'render_output',
      'audio_stem',
      'distribution_package'
    )
  ),
  version_label text NOT NULL DEFAULT 'v001',
  dcc_software text CHECK (
    dcc_software IS NULL OR dcc_software IN (
      'blender', 'maya', 'houdini', 'unreal', 'substance', 'nuke', 'zbrush', 'marvelous', 'other'
    )
  ),
  usd_path text,
  r2_object_key text,
  mime_type text,
  byte_size bigint CHECK (byte_size IS NULL OR byte_size >= 0),
  checksum_sha256 text,
  context_id uuid REFERENCES omc_core.contexts (entity_id)
);

CREATE TABLE omc_core.tasks (
  entity_id uuid PRIMARY KEY,
  entity_kind text NOT NULL DEFAULT 'task' CHECK (entity_kind = 'task'),
  FOREIGN KEY (entity_id, entity_kind)
    REFERENCES omc_core.entities (id, entity_kind) ON DELETE CASCADE,
  task_type text NOT NULL CHECK (
    task_type IN (
      'modeling',
      'rigging',
      'lookdev',
      'layout',
      'animation',
      'mocap_cleanup',
      'lighting',
      'fx',
      'rendering',
      'compositing',
      'review',
      'distribution'
    )
  ),
  priority text NOT NULL DEFAULT 'medium' CHECK (
    priority IN ('low', 'medium', 'high', 'urgent')
  ),
  assignee_id uuid REFERENCES omc_core.participants (entity_id),
  context_id uuid REFERENCES omc_core.contexts (entity_id),
  start_at timestamptz,
  due_at timestamptz,
  estimated_hours numeric(8, 2),
  actual_hours numeric(8, 2),
  frame_range text,
  CHECK (start_at IS NULL OR due_at IS NULL OR start_at <= due_at)
);

CREATE TABLE omc_core.distribution_channels (
  entity_id uuid PRIMARY KEY,
  entity_kind text NOT NULL DEFAULT 'distribution_channel' CHECK (
    entity_kind = 'distribution_channel'
  ),
  FOREIGN KEY (entity_id, entity_kind)
    REFERENCES omc_core.entities (id, entity_kind) ON DELETE CASCADE,
  channel_type text NOT NULL CHECK (
    channel_type IN (
      'app_store',
      'web_portal',
      'streaming_platform',
      'social_video',
      'internal_review',
      'package_registry',
      'other'
    )
  ),
  platform text NOT NULL,
  channel_url text,
  target_region text,
  owner_id uuid REFERENCES omc_core.participants (entity_id)
);

CREATE TABLE omc_core.relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES omc_core.entities (id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES omc_core.entities (id) ON DELETE CASCADE,
  relationship_type text NOT NULL CHECK (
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
  ),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source_id <> target_id),
  UNIQUE (source_id, target_id, relationship_type)
);

CREATE TABLE omc_core.prov_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_type text NOT NULL CHECK (
    activity_type IN (
      'create',
      'update',
      'status_transition',
      'clone',
      'attach_media',
      'relationship_link',
      'relationship_unlink',
      'legacy_import',
      'archive'
    )
  ),
  entity_id uuid REFERENCES omc_core.entities (id) ON DELETE SET NULL,
  actor_id uuid REFERENCES omc_core.participants (entity_id),
  actor_sub text NOT NULL,
  used_entity_ids uuid[] NOT NULL DEFAULT '{}',
  generated_entity_ids uuid[] NOT NULL DEFAULT '{}',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE omc_core.saved_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  target_kind text NOT NULL CHECK (
    target_kind IN ('asset', 'task', 'context', 'participant', 'distribution_channel')
  ),
  owner_sub text NOT NULL,
  is_shared boolean NOT NULL DEFAULT false,
  view_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_saved_views_updated_at
  BEFORE UPDATE ON omc_core.saved_views
  FOR EACH ROW
  EXECUTE FUNCTION omc_core.touch_updated_at();

CREATE TABLE omc_core.custom_attr_schemas (
  entity_kind text NOT NULL,
  subtype text NOT NULL,
  schema_json json NOT NULL,
  PRIMARY KEY (entity_kind, subtype)
);

CREATE INDEX idx_entities_kind_active ON omc_core.entities (entity_kind) WHERE deleted_at IS NULL;
CREATE INDEX idx_assets_context_id ON omc_core.assets (context_id);
CREATE INDEX idx_tasks_context_id ON omc_core.tasks (context_id);
CREATE INDEX idx_tasks_assignee_id ON omc_core.tasks (assignee_id);
CREATE INDEX idx_contexts_parent ON omc_core.contexts (parent_context_id);
CREATE INDEX idx_relationships_source ON omc_core.relationships (source_id);
CREATE INDEX idx_relationships_target ON omc_core.relationships (target_id);
CREATE INDEX idx_prov_activities_entity ON omc_core.prov_activities (entity_id);
CREATE INDEX idx_saved_views_owner ON omc_core.saved_views (owner_sub);

-- migrate:down
DROP TABLE IF EXISTS omc_core.custom_attr_schemas CASCADE;
DROP TABLE IF EXISTS omc_core.saved_views CASCADE;
DROP TABLE IF EXISTS omc_core.prov_activities CASCADE;
DROP TABLE IF EXISTS omc_core.relationships CASCADE;
DROP TABLE IF EXISTS omc_core.distribution_channels CASCADE;
DROP TABLE IF EXISTS omc_core.tasks CASCADE;
DROP TABLE IF EXISTS omc_core.assets CASCADE;
DROP TABLE IF EXISTS omc_core.participants CASCADE;
DROP TABLE IF EXISTS omc_core.contexts CASCADE;
DROP TABLE IF EXISTS omc_core.entities CASCADE;
DROP FUNCTION IF EXISTS omc_core.touch_updated_at() CASCADE;
