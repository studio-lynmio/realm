CREATE TYPE "EntityKind" AS ENUM ('asset', 'task', 'context', 'participant', 'distribution_channel', 'document');
CREATE TYPE "ContextType" AS ENUM ('project', 'episode', 'sequence', 'shot', 'virtual_stage', 'narrative_arc', 'narrative_scene', 'editorial_sequence', 'reel', 'web_property', 'compute_cluster', 'studio_ops_system');
CREATE TYPE "ContextStatus" AS ENUM ('planned', 'active', 'locked', 'completed', 'archived');
CREATE TYPE "ParticipantType" AS ENUM ('artist', 'director', 'td', 'admin', 'pipeline_tool');
CREATE TYPE "RoleTier" AS ENUM ('studio_anon', 'studio_artist', 'studio_director', 'studio_admin');
CREATE TYPE "ParticipantStatus" AS ENUM ('active', 'inactive', 'archived');
CREATE TYPE "AssetType" AS ENUM ('script', 'concept_art', 'storyboard', 'animatic', 'reference_pack', 'narrative_element', 'character', 'prop', 'environment', 'rig', 'lookdev', 'texture', 'groom', 'animation_clip', 'camera_rig', 'fx_cache', 'render_output', 'editorial_cut', 'audio_stem', 'printmaster', 'distribution_package', 'pipeline_tool', 'procedural_asset', 'shader_library', 'pipeline_config', 'web_asset', 'cluster_manifest', 'infra_runbook_asset');
CREATE TYPE "DccSoftware" AS ENUM ('blender', 'maya', 'houdini', 'unreal', 'substance', 'nuke', 'zbrush', 'marvelous', 'other');
CREATE TYPE "AssetStatus" AS ENUM ('draft', 'in_progress', 'in_review', 'approved', 'published', 'archived');
CREATE TYPE "TaskFunctionalClass" AS ENUM ('writing', 'concept_design', 'storyboarding', 'previs', 'modeling', 'rigging', 'lookdev', 'layout', 'animation', 'mocap_cleanup', 'lighting', 'fx', 'rendering', 'editorial', 'conform_finish', 'titles_graphics', 'audio_post', 'dailies_packaging', 'distribution', 'tool_dev', 'pipeline_td', 'shader_rd', 'ci_automation', 'web_maintenance', 'server_ops', 'backup_security', 'compositing', 'review');
CREATE TYPE "TaskStructuralClass" AS ENUM ('abstract_task', 'user_task', 'manual_task', 'service_task', 'script_task', 'business_rule_task', 'send_task', 'receive_task', 'milestone');
CREATE TYPE "ServiceConnectorType" AS ENUM ('mail', 'http', 'shell', 'dmn_decision', 'case', 'send_event', 'external_worker', 'ai_agent', 'rag_vector', 'a2a_agent');
CREATE TYPE "TaskPriority" AS ENUM ('low', 'medium', 'high', 'urgent');
CREATE TYPE "TaskStatus" AS ENUM ('created', 'ready', 'reserved', 'in_progress', 'suspended_ready', 'suspended_reserved', 'suspended_in_progress', 'completed', 'failed', 'error', 'exited', 'obsolete');
CREATE TYPE "ChannelType" AS ENUM ('app_store', 'web_portal', 'streaming_platform', 'social_video', 'internal_review', 'package_registry', 'other');
CREATE TYPE "DistributionStatus" AS ENUM ('planned', 'submitted', 'live', 'deprecated', 'archived');
CREATE TYPE "DocumentType" AS ENUM ('page', 'brief', 'meeting_note', 'spec');
CREATE TYPE "DocumentStatus" AS ENUM ('draft', 'active', 'archived');
CREATE TYPE "RelationshipType" AS ENUM ('DEPENDS_ON', 'PART_OF', 'INSTANCE_OF', 'DERIVED_FROM', 'INPUT_TO', 'OUTPUT_OF', 'ASSIGNED_TO', 'IN_CONTEXT', 'DELIVERED_TO', 'DOCUMENTS', 'REFERENCES', 'POTENTIAL_OWNER', 'EXCLUDED_OWNER');
CREATE TYPE "ProvActivityType" AS ENUM ('create', 'update', 'status_transition', 'clone', 'attach_media', 'relationship_link', 'relationship_unlink', 'legacy_import', 'archive');
CREATE TYPE "WorkflowDefinitionStatus" AS ENUM ('draft', 'published', 'archived');
CREATE TYPE "WorkflowInstanceStatus" AS ENUM ('running', 'waiting', 'completed', 'failed', 'cancelled');

CREATE TABLE "Entity" (
	id TEXT NOT NULL,
	entity_kind "EntityKind" NOT NULL,
	code TEXT NOT NULL,
	name TEXT NOT NULL,
	description TEXT NOT NULL,
	status TEXT NOT NULL,
	custom_attrs TEXT NOT NULL,
	created_by TEXT NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	deleted_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	UNIQUE (code)
);
CREATE INDEX "Entity_code_idx" ON "Entity" (code);
CREATE INDEX "ix_Entity_id" ON "Entity" (id);
COMMENT ON TABLE "Entity" IS 'Base class for all core OMC production entities stored via class-table inheritance.';
COMMENT ON COLUMN "Entity".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "Entity".entity_kind IS 'Concrete entity discriminator matching the subclass table.';
COMMENT ON COLUMN "Entity".code IS 'Unique human-readable studio code identifier.';
COMMENT ON COLUMN "Entity".name IS 'Display name of the entity or saved view.';
COMMENT ON COLUMN "Entity".description IS 'Detailed human-readable description.';
COMMENT ON COLUMN "Entity".status IS 'Lifecycle status string constrained per entity subclass.';
COMMENT ON COLUMN "Entity".custom_attrs IS 'Subtype-specific JSON attributes validated against custom_attrs.schema.json.';
COMMENT ON COLUMN "Entity".created_by IS 'OIDC subject identifier of the creating actor.';
COMMENT ON COLUMN "Entity".created_at IS 'Timestamp when the record was created.';
COMMENT ON COLUMN "Entity".updated_at IS 'Timestamp when the record was last updated.';
COMMENT ON COLUMN "Entity".deleted_at IS 'Soft-deletion timestamp when archived or removed.';

CREATE TABLE "Context" (
	context_type "ContextType" NOT NULL,
	parent_context_id TEXT,
	frame_start INTEGER,
	frame_end INTEGER,
	fps NUMERIC,
	id TEXT NOT NULL,
	entity_kind TEXT NOT NULL,
	code TEXT NOT NULL,
	name TEXT NOT NULL,
	description TEXT NOT NULL,
	status "ContextStatus" NOT NULL,
	custom_attrs TEXT NOT NULL,
	created_by TEXT NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	deleted_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(parent_context_id) REFERENCES "Context" (id)
);
CREATE INDEX "ix_Context_id" ON "Context" (id);
COMMENT ON TABLE "Context" IS 'Production context node such as project, episode, sequence, shot, or virtual stage.';
COMMENT ON COLUMN "Context".context_type IS 'Structural subtype of the production context.';
COMMENT ON COLUMN "Context".parent_context_id IS 'Optional parent context forming the project-episode-sequence-shot tree.';
COMMENT ON COLUMN "Context".frame_start IS 'Starting frame number for shot or sequence context.';
COMMENT ON COLUMN "Context".frame_end IS 'Ending frame number for shot or sequence context.';
COMMENT ON COLUMN "Context".fps IS 'Frames per second for the context timeline.';
COMMENT ON COLUMN "Context".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "Context".entity_kind IS 'Concrete entity discriminator matching the subclass table.';
COMMENT ON COLUMN "Context".code IS 'Unique human-readable studio code identifier.';
COMMENT ON COLUMN "Context".name IS 'Display name of the entity or saved view.';
COMMENT ON COLUMN "Context".description IS 'Detailed human-readable description.';
COMMENT ON COLUMN "Context".status IS 'Lifecycle status string constrained per entity subclass.';
COMMENT ON COLUMN "Context".custom_attrs IS 'Subtype-specific JSON attributes validated against custom_attrs.schema.json.';
COMMENT ON COLUMN "Context".created_by IS 'OIDC subject identifier of the creating actor.';
COMMENT ON COLUMN "Context".created_at IS 'Timestamp when the record was created.';
COMMENT ON COLUMN "Context".updated_at IS 'Timestamp when the record was last updated.';
COMMENT ON COLUMN "Context".deleted_at IS 'Soft-deletion timestamp when archived or removed.';

CREATE TABLE "Participant" (
	participant_type "ParticipantType" NOT NULL,
	oidc_sub TEXT,
	role_tier "RoleTier" NOT NULL,
	email TEXT,
	department TEXT,
	is_active BOOLEAN NOT NULL,
	id TEXT NOT NULL,
	entity_kind TEXT NOT NULL,
	code TEXT NOT NULL,
	name TEXT NOT NULL,
	description TEXT NOT NULL,
	status "ParticipantStatus" NOT NULL,
	custom_attrs TEXT NOT NULL,
	created_by TEXT NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	deleted_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	UNIQUE (oidc_sub)
);
CREATE INDEX "ix_Participant_id" ON "Participant" (id);
CREATE INDEX "Participant_oidc_sub_idx" ON "Participant" (oidc_sub);
COMMENT ON TABLE "Participant" IS 'Studio person or automated pipeline software agent participating in production.';
COMMENT ON COLUMN "Participant".participant_type IS 'Classification of the studio participant.';
COMMENT ON COLUMN "Participant".oidc_sub IS 'Unique OIDC subject identifier from Authentik.';
COMMENT ON COLUMN "Participant".role_tier IS 'Assigned PostgreSQL RBAC role tier.';
COMMENT ON COLUMN "Participant".email IS 'Contact email address restricted from anonymous roles.';
COMMENT ON COLUMN "Participant".department IS 'Studio department or discipline name.';
COMMENT ON COLUMN "Participant".is_active IS 'Whether the participant account is active.';
COMMENT ON COLUMN "Participant".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "Participant".entity_kind IS 'Concrete entity discriminator matching the subclass table.';
COMMENT ON COLUMN "Participant".code IS 'Unique human-readable studio code identifier.';
COMMENT ON COLUMN "Participant".name IS 'Display name of the entity or saved view.';
COMMENT ON COLUMN "Participant".description IS 'Detailed human-readable description.';
COMMENT ON COLUMN "Participant".status IS 'Lifecycle status string constrained per entity subclass.';
COMMENT ON COLUMN "Participant".custom_attrs IS 'Subtype-specific JSON attributes validated against custom_attrs.schema.json.';
COMMENT ON COLUMN "Participant".created_by IS 'OIDC subject identifier of the creating actor.';
COMMENT ON COLUMN "Participant".created_at IS 'Timestamp when the record was created.';
COMMENT ON COLUMN "Participant".updated_at IS 'Timestamp when the record was last updated.';
COMMENT ON COLUMN "Participant".deleted_at IS 'Soft-deletion timestamp when archived or removed.';

CREATE TABLE "SavedView" (
	id TEXT NOT NULL,
	name TEXT NOT NULL,
	target_kind "EntityKind" NOT NULL,
	owner_sub TEXT NOT NULL,
	is_shared BOOLEAN NOT NULL,
	view_state TEXT NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	PRIMARY KEY (id)
);
CREATE INDEX "ix_SavedView_id" ON "SavedView" (id);
COMMENT ON TABLE "SavedView" IS 'Persisted workbench view configuration synchronized with URL query state.';
COMMENT ON COLUMN "SavedView".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "SavedView".name IS 'Display name of the entity or saved view.';
COMMENT ON COLUMN "SavedView".target_kind IS 'Target entity kind displayed by the saved workbench view.';
COMMENT ON COLUMN "SavedView".owner_sub IS 'OIDC subject of the user who owns the saved view.';
COMMENT ON COLUMN "SavedView".is_shared IS 'Whether the saved view is shared across the studio.';
COMMENT ON COLUMN "SavedView".view_state IS 'Serialized JSON workbench view state (filters, sorting, viewMode).';
COMMENT ON COLUMN "SavedView".created_at IS 'Timestamp when the record was created.';
COMMENT ON COLUMN "SavedView".updated_at IS 'Timestamp when the record was last updated.';

CREATE TABLE "WorkflowDefinition" (
	id TEXT NOT NULL,
	workflow_key TEXT NOT NULL,
	workflow_version INTEGER NOT NULL,
	name TEXT NOT NULL,
	description TEXT,
	bpmn_xml TEXT NOT NULL,
	status "WorkflowDefinitionStatus" NOT NULL,
	created_by TEXT NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	UNIQUE (workflow_key, workflow_version)
);
CREATE INDEX "WorkflowDefinition_workflow_key_workflow_version_idx" ON "WorkflowDefinition" (workflow_key, workflow_version);
CREATE INDEX "ix_WorkflowDefinition_id" ON "WorkflowDefinition" (id);
COMMENT ON TABLE "WorkflowDefinition" IS 'Versioned BPMN 2.0 workflow process definition with lynmio extensions.';
COMMENT ON COLUMN "WorkflowDefinition".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "WorkflowDefinition".workflow_key IS 'Unique machine identifier for workflow definition family.';
COMMENT ON COLUMN "WorkflowDefinition".workflow_version IS 'Monotonically increasing version number for workflow definition.';
COMMENT ON COLUMN "WorkflowDefinition".name IS 'Display name of the entity or saved view.';
COMMENT ON COLUMN "WorkflowDefinition".description IS 'Detailed human-readable description.';
COMMENT ON COLUMN "WorkflowDefinition".bpmn_xml IS 'Raw BPMN 2.0 XML with lynmio extension elements.';
COMMENT ON COLUMN "WorkflowDefinition".status IS 'Lifecycle status string constrained per entity subclass.';
COMMENT ON COLUMN "WorkflowDefinition".created_by IS 'OIDC subject identifier of the creating actor.';
COMMENT ON COLUMN "WorkflowDefinition".created_at IS 'Timestamp when the record was created.';
COMMENT ON COLUMN "WorkflowDefinition".updated_at IS 'Timestamp when the record was last updated.';

CREATE TABLE "Asset" (
	asset_type "AssetType" NOT NULL,
	version_label TEXT NOT NULL,
	dcc_software "DccSoftware",
	usd_path TEXT,
	r2_object_key TEXT,
	mime_type TEXT,
	byte_size INTEGER,
	checksum_sha256 TEXT,
	context_id TEXT,
	id TEXT NOT NULL,
	entity_kind TEXT NOT NULL,
	code TEXT NOT NULL,
	name TEXT NOT NULL,
	description TEXT NOT NULL,
	status "AssetStatus" NOT NULL,
	custom_attrs TEXT NOT NULL,
	created_by TEXT NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	deleted_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(context_id) REFERENCES "Context" (id)
);
CREATE INDEX "ix_Asset_id" ON "Asset" (id);
COMMENT ON TABLE "Asset" IS 'Digital 3D animation asset, USD layer, render output, or distribution package.';
COMMENT ON COLUMN "Asset".asset_type IS '3D animation asset subtype.';
COMMENT ON COLUMN "Asset".version_label IS 'Immutable or rolling version label such as v001.';
COMMENT ON COLUMN "Asset".dcc_software IS 'Primary DCC software used to author the asset.';
COMMENT ON COLUMN "Asset".usd_path IS 'Universal Scene Description layer or prim path.';
COMMENT ON COLUMN "Asset".r2_object_key IS 'Cloudflare R2 object key for stored media payload.';
COMMENT ON COLUMN "Asset".mime_type IS 'IANA media type of the stored asset payload.';
COMMENT ON COLUMN "Asset".byte_size IS 'Size of the stored asset payload in bytes.';
COMMENT ON COLUMN "Asset".checksum_sha256 IS 'Lowercase hex SHA-256 checksum of the stored payload.';
COMMENT ON COLUMN "Asset".context_id IS 'Associated production context for the asset or task.';
COMMENT ON COLUMN "Asset".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "Asset".entity_kind IS 'Concrete entity discriminator matching the subclass table.';
COMMENT ON COLUMN "Asset".code IS 'Unique human-readable studio code identifier.';
COMMENT ON COLUMN "Asset".name IS 'Display name of the entity or saved view.';
COMMENT ON COLUMN "Asset".description IS 'Detailed human-readable description.';
COMMENT ON COLUMN "Asset".status IS 'Lifecycle status string constrained per entity subclass.';
COMMENT ON COLUMN "Asset".custom_attrs IS 'Subtype-specific JSON attributes validated against custom_attrs.schema.json.';
COMMENT ON COLUMN "Asset".created_by IS 'OIDC subject identifier of the creating actor.';
COMMENT ON COLUMN "Asset".created_at IS 'Timestamp when the record was created.';
COMMENT ON COLUMN "Asset".updated_at IS 'Timestamp when the record was last updated.';
COMMENT ON COLUMN "Asset".deleted_at IS 'Soft-deletion timestamp when archived or removed.';

CREATE TABLE "Task" (
	task_functional_class "TaskFunctionalClass" NOT NULL,
	task_structural_class "TaskStructuralClass" NOT NULL,
	service_connector_type "ServiceConnectorType",
	priority "TaskPriority" NOT NULL,
	assignee_id TEXT,
	context_id TEXT,
	start_at TIMESTAMP WITHOUT TIME ZONE,
	due_at TIMESTAMP WITHOUT TIME ZONE,
	completed_at TIMESTAMP WITHOUT TIME ZONE,
	estimated_hours NUMERIC,
	actual_hours NUMERIC,
	frame_range TEXT,
	is_skipable BOOLEAN NOT NULL,
	suspend_until TIMESTAMP WITHOUT TIME ZONE,
	output_data TEXT,
	fault_name TEXT,
	fault_data TEXT,
	id TEXT NOT NULL,
	entity_kind TEXT NOT NULL,
	code TEXT NOT NULL,
	name TEXT NOT NULL,
	description TEXT NOT NULL,
	status "TaskStatus" NOT NULL,
	custom_attrs TEXT NOT NULL,
	created_by TEXT NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	deleted_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(assignee_id) REFERENCES "Participant" (id),
	FOREIGN KEY(context_id) REFERENCES "Context" (id)
);
CREATE INDEX "ix_Task_id" ON "Task" (id);
COMMENT ON TABLE "Task" IS 'Production workflow task scheduled across artists, contexts, and time ranges.';
COMMENT ON COLUMN "Task".task_functional_class IS 'Creative or engineering pipeline discipline of the task.';
COMMENT ON COLUMN "Task".task_structural_class IS 'BPMN 2.0 structural execution form of the task.';
COMMENT ON COLUMN "Task".service_connector_type IS 'Execution adapter connector for service tasks.';
COMMENT ON COLUMN "Task".priority IS 'Scheduling priority of the task.';
COMMENT ON COLUMN "Task".assignee_id IS 'Participant assigned to execute the task.';
COMMENT ON COLUMN "Task".context_id IS 'Associated production context for the asset or task.';
COMMENT ON COLUMN "Task".start_at IS 'Planned or actual start timestamp for Gantt and Calendar scheduling.';
COMMENT ON COLUMN "Task".due_at IS 'Target due timestamp for Gantt and Calendar scheduling.';
COMMENT ON COLUMN "Task".completed_at IS 'Completion timestamp automatically recorded when transitioning to completed.';
COMMENT ON COLUMN "Task".estimated_hours IS 'Estimated effort in person-hours.';
COMMENT ON COLUMN "Task".actual_hours IS 'Recorded actual effort in person-hours.';
COMMENT ON COLUMN "Task".frame_range IS 'Frame range string associated with the task, e.g. 1001-1120.';
COMMENT ON COLUMN "Task".is_skipable IS 'Whether the task can be skipped (WS-HumanTask 1.1).';
COMMENT ON COLUMN "Task".suspend_until IS 'Optional target timestamp until which the task is suspended.';
COMMENT ON COLUMN "Task".output_data IS 'Output data payload produced upon normal task completion.';
COMMENT ON COLUMN "Task".fault_name IS 'Fault identifier or error name if the task failed or erred.';
COMMENT ON COLUMN "Task".fault_data IS 'Fault payload or error details if the task failed or erred.';
COMMENT ON COLUMN "Task".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "Task".entity_kind IS 'Concrete entity discriminator matching the subclass table.';
COMMENT ON COLUMN "Task".code IS 'Unique human-readable studio code identifier.';
COMMENT ON COLUMN "Task".name IS 'Display name of the entity or saved view.';
COMMENT ON COLUMN "Task".description IS 'Detailed human-readable description.';
COMMENT ON COLUMN "Task".status IS 'Lifecycle status string constrained per entity subclass.';
COMMENT ON COLUMN "Task".custom_attrs IS 'Subtype-specific JSON attributes validated against custom_attrs.schema.json.';
COMMENT ON COLUMN "Task".created_by IS 'OIDC subject identifier of the creating actor.';
COMMENT ON COLUMN "Task".created_at IS 'Timestamp when the record was created.';
COMMENT ON COLUMN "Task".updated_at IS 'Timestamp when the record was last updated.';
COMMENT ON COLUMN "Task".deleted_at IS 'Soft-deletion timestamp when archived or removed.';

CREATE TABLE "DistributionChannel" (
	channel_type "ChannelType" NOT NULL,
	platform TEXT NOT NULL,
	channel_url TEXT,
	target_region TEXT,
	owner_id TEXT,
	id TEXT NOT NULL,
	entity_kind TEXT NOT NULL,
	code TEXT NOT NULL,
	name TEXT NOT NULL,
	description TEXT NOT NULL,
	status "DistributionStatus" NOT NULL,
	custom_attrs TEXT NOT NULL,
	created_by TEXT NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	deleted_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(owner_id) REFERENCES "Participant" (id)
);
CREATE INDEX "ix_DistributionChannel_id" ON "DistributionChannel" (id);
COMMENT ON TABLE "DistributionChannel" IS 'Target publication, storefront, streaming, or internal review distribution channel.';
COMMENT ON COLUMN "DistributionChannel".channel_type IS 'Classification of the distribution channel.';
COMMENT ON COLUMN "DistributionChannel".platform IS 'Target platform or service name.';
COMMENT ON COLUMN "DistributionChannel".channel_url IS 'Canonical URL of the distribution destination.';
COMMENT ON COLUMN "DistributionChannel".target_region IS 'Target geographic or storefront region code.';
COMMENT ON COLUMN "DistributionChannel".owner_id IS 'Participant responsible for managing the distribution channel.';
COMMENT ON COLUMN "DistributionChannel".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "DistributionChannel".entity_kind IS 'Concrete entity discriminator matching the subclass table.';
COMMENT ON COLUMN "DistributionChannel".code IS 'Unique human-readable studio code identifier.';
COMMENT ON COLUMN "DistributionChannel".name IS 'Display name of the entity or saved view.';
COMMENT ON COLUMN "DistributionChannel".description IS 'Detailed human-readable description.';
COMMENT ON COLUMN "DistributionChannel".status IS 'Lifecycle status string constrained per entity subclass.';
COMMENT ON COLUMN "DistributionChannel".custom_attrs IS 'Subtype-specific JSON attributes validated against custom_attrs.schema.json.';
COMMENT ON COLUMN "DistributionChannel".created_by IS 'OIDC subject identifier of the creating actor.';
COMMENT ON COLUMN "DistributionChannel".created_at IS 'Timestamp when the record was created.';
COMMENT ON COLUMN "DistributionChannel".updated_at IS 'Timestamp when the record was last updated.';
COMMENT ON COLUMN "DistributionChannel".deleted_at IS 'Soft-deletion timestamp when archived or removed.';

CREATE TABLE "Document" (
	doc_type "DocumentType" NOT NULL,
	parent_doc_id TEXT,
	context_id TEXT,
	sort_order FLOAT,
	icon TEXT,
	content_json TEXT NOT NULL,
	content_md TEXT NOT NULL,
	id TEXT NOT NULL,
	entity_kind TEXT NOT NULL,
	code TEXT NOT NULL,
	name TEXT NOT NULL,
	description TEXT NOT NULL,
	status "DocumentStatus" NOT NULL,
	custom_attrs TEXT NOT NULL,
	created_by TEXT NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	deleted_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(parent_doc_id) REFERENCES "Document" (id),
	FOREIGN KEY(context_id) REFERENCES "Context" (id)
);
CREATE INDEX "ix_Document_id" ON "Document" (id);
COMMENT ON TABLE "Document" IS 'Production document, brief, meeting note, or technical specification.';
COMMENT ON COLUMN "Document".doc_type IS 'Production document content subtype.';
COMMENT ON COLUMN "Document".parent_doc_id IS 'Optional parent document for hierarchical nested document trees.';
COMMENT ON COLUMN "Document".context_id IS 'Associated production context for the asset or task.';
COMMENT ON COLUMN "Document".sort_order IS 'Sibling sort order key for drag-and-drop manual ordering.';
COMMENT ON COLUMN "Document".icon IS 'Optional emoji character or Phosphor icon name for document tree display.';
COMMENT ON COLUMN "Document".content_json IS 'Structured BlockNote JSON blocks array representing document content.';
COMMENT ON COLUMN "Document".content_md IS 'Synchronized markdown representation of document content for full-text search and export.';
COMMENT ON COLUMN "Document".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "Document".entity_kind IS 'Concrete entity discriminator matching the subclass table.';
COMMENT ON COLUMN "Document".code IS 'Unique human-readable studio code identifier.';
COMMENT ON COLUMN "Document".name IS 'Display name of the entity or saved view.';
COMMENT ON COLUMN "Document".description IS 'Detailed human-readable description.';
COMMENT ON COLUMN "Document".status IS 'Lifecycle status string constrained per entity subclass.';
COMMENT ON COLUMN "Document".custom_attrs IS 'Subtype-specific JSON attributes validated against custom_attrs.schema.json.';
COMMENT ON COLUMN "Document".created_by IS 'OIDC subject identifier of the creating actor.';
COMMENT ON COLUMN "Document".created_at IS 'Timestamp when the record was created.';
COMMENT ON COLUMN "Document".updated_at IS 'Timestamp when the record was last updated.';
COMMENT ON COLUMN "Document".deleted_at IS 'Soft-deletion timestamp when archived or removed.';

CREATE TABLE "Relationship" (
	id TEXT NOT NULL,
	source_id TEXT NOT NULL,
	target_id TEXT NOT NULL,
	relationship_type "RelationshipType" NOT NULL,
	metadata TEXT NOT NULL,
	created_by TEXT NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	UNIQUE (source_id, target_id, relationship_type),
	FOREIGN KEY(source_id) REFERENCES "Entity" (id),
	FOREIGN KEY(target_id) REFERENCES "Entity" (id)
);
CREATE INDEX "Relationship_source_id_target_id_relationship_type_idx" ON "Relationship" (source_id, target_id, relationship_type);
CREATE INDEX "ix_Relationship_id" ON "Relationship" (id);
COMMENT ON TABLE "Relationship" IS 'Directed typed edge connecting two entities in the studio ontology graph.';
COMMENT ON COLUMN "Relationship".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "Relationship".source_id IS 'Source entity UUID in a directed relationship.';
COMMENT ON COLUMN "Relationship".target_id IS 'Target entity UUID in a directed relationship.';
COMMENT ON COLUMN "Relationship".relationship_type IS 'Controlled semantic predicate of the relationship edge.';
COMMENT ON COLUMN "Relationship".metadata IS 'Structured JSON metadata attached to the relationship edge.';
COMMENT ON COLUMN "Relationship".created_by IS 'OIDC subject identifier of the creating actor.';
COMMENT ON COLUMN "Relationship".created_at IS 'Timestamp when the record was created.';

CREATE TABLE "ProvActivity" (
	id TEXT NOT NULL,
	activity_type "ProvActivityType" NOT NULL,
	entity_id TEXT,
	actor_id TEXT,
	actor_sub TEXT NOT NULL,
	payload TEXT NOT NULL,
	started_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	ended_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(entity_id) REFERENCES "Entity" (id),
	FOREIGN KEY(actor_id) REFERENCES "Participant" (id)
);
CREATE INDEX "ix_ProvActivity_id" ON "ProvActivity" (id);
COMMENT ON TABLE "ProvActivity" IS 'W3C PROV-O provenance audit activity capturing mutations and lineage.';
COMMENT ON COLUMN "ProvActivity".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "ProvActivity".activity_type IS 'Controlled provenance activity type.';
COMMENT ON COLUMN "ProvActivity".entity_id IS 'Primary subject entity affected by the provenance activity.';
COMMENT ON COLUMN "ProvActivity".actor_id IS 'Participant record corresponding to the initiating actor.';
COMMENT ON COLUMN "ProvActivity".actor_sub IS 'OIDC subject string of the actor performing the activity.';
COMMENT ON COLUMN "ProvActivity".payload IS 'Structured JSON diff or audit context payload.';
COMMENT ON COLUMN "ProvActivity".started_at IS 'Timestamp when the provenance activity started.';
COMMENT ON COLUMN "ProvActivity".ended_at IS 'Timestamp when the provenance activity ended.';

CREATE TABLE "WorkflowInstance" (
	id TEXT NOT NULL,
	definition_id TEXT NOT NULL,
	context_id TEXT,
	subject_entity_id TEXT,
	status "WorkflowInstanceStatus" NOT NULL,
	execution_summary TEXT NOT NULL,
	error_detail TEXT,
	lock_version INTEGER NOT NULL,
	started_by TEXT NOT NULL,
	started_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	completed_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(context_id) REFERENCES "Context" (id)
);
CREATE INDEX "ix_WorkflowInstance_id" ON "WorkflowInstance" (id);
COMMENT ON TABLE "WorkflowInstance" IS 'Execution instance of a BPMN workflow definition.';
COMMENT ON COLUMN "WorkflowInstance".id IS 'Primary UUID identifier of the record.';
COMMENT ON COLUMN "WorkflowInstance".definition_id IS 'Foreign key reference to WorkflowDefinition.';
COMMENT ON COLUMN "WorkflowInstance".context_id IS 'Associated production context for the asset or task.';
COMMENT ON COLUMN "WorkflowInstance".subject_entity_id IS 'Optional realm entity this workflow instance operates upon.';
COMMENT ON COLUMN "WorkflowInstance".status IS 'Lifecycle status string constrained per entity subclass.';
COMMENT ON COLUMN "WorkflowInstance".execution_summary IS 'High-level node state projection for fast UI rendering.';
COMMENT ON COLUMN "WorkflowInstance".error_detail IS 'Structured fault and diagnostic payload when instance fails.';
COMMENT ON COLUMN "WorkflowInstance".lock_version IS 'Optimistic concurrency lock version.';
COMMENT ON COLUMN "WorkflowInstance".started_by IS 'User sub or automated trigger actor that started the instance.';
COMMENT ON COLUMN "WorkflowInstance".started_at IS 'Timestamp when the provenance activity started.';
COMMENT ON COLUMN "WorkflowInstance".completed_at IS 'Completion timestamp automatically recorded when transitioning to completed.';

CREATE TABLE "ProvActivity_used_entity_ids" (
	"ProvActivity_id" TEXT,
	used_entity_ids_id TEXT,
	PRIMARY KEY ("ProvActivity_id", used_entity_ids_id),
	FOREIGN KEY("ProvActivity_id") REFERENCES "ProvActivity" (id),
	FOREIGN KEY(used_entity_ids_id) REFERENCES "Entity" (id)
);
CREATE INDEX "ix_ProvActivity_used_entity_ids_ProvActivity_id" ON "ProvActivity_used_entity_ids" ("ProvActivity_id");
CREATE INDEX "ix_ProvActivity_used_entity_ids_used_entity_ids_id" ON "ProvActivity_used_entity_ids" (used_entity_ids_id);
COMMENT ON TABLE "ProvActivity_used_entity_ids" IS 'None';
COMMENT ON COLUMN "ProvActivity_used_entity_ids"."ProvActivity_id" IS 'Autocreated FK slot';
COMMENT ON COLUMN "ProvActivity_used_entity_ids".used_entity_ids_id IS 'Entities consumed as inputs by the provenance activity.';

CREATE TABLE "ProvActivity_generated_entity_ids" (
	"ProvActivity_id" TEXT,
	generated_entity_ids_id TEXT,
	PRIMARY KEY ("ProvActivity_id", generated_entity_ids_id),
	FOREIGN KEY("ProvActivity_id") REFERENCES "ProvActivity" (id),
	FOREIGN KEY(generated_entity_ids_id) REFERENCES "Entity" (id)
);
CREATE INDEX "ix_ProvActivity_generated_entity_ids_generated_entity_ids_id" ON "ProvActivity_generated_entity_ids" (generated_entity_ids_id);
CREATE INDEX "ix_ProvActivity_generated_entity_ids_ProvActivity_id" ON "ProvActivity_generated_entity_ids" ("ProvActivity_id");
COMMENT ON TABLE "ProvActivity_generated_entity_ids" IS 'None';
COMMENT ON COLUMN "ProvActivity_generated_entity_ids"."ProvActivity_id" IS 'Autocreated FK slot';
COMMENT ON COLUMN "ProvActivity_generated_entity_ids".generated_entity_ids_id IS 'Entities generated or mutated by the provenance activity.';

