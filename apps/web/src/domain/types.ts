import type { RuleGroupType } from "./taskFilterEngine";
import {
  SERVICE_CONNECTOR_TYPES,
  type ServiceConnectorType,
  TASK_FUNCTIONAL_CLASSES,
  TASK_STRUCTURAL_CLASSES,
  type TaskFunctionalClass,
  type TaskStructuralClass,
} from "./taskTaxonomy";

export {
  SERVICE_CONNECTOR_TYPES,
  type ServiceConnectorType,
  TASK_FUNCTIONAL_CLASSES,
  TASK_STRUCTURAL_CLASSES,
  type TaskFunctionalClass,
  type TaskStructuralClass,
};

export type RoleTier =
  | "studio_anon"
  | "studio_artist"
  | "studio_director"
  | "studio_admin";

export type EntityKind =
  | "creative_work"
  | "asset"
  | "task"
  | "context"
  | "participant"
  | "omc_entity";

export type AnyEntityKind = EntityKind | "document" | "distribution_channel";

export const ENTITY_KINDS: readonly EntityKind[] = [
  "creative_work",
  "asset",
  "task",
  "context",
  "participant",
  "omc_entity",
] as const;

export type AssetType =
  | "character"
  | "prop"
  | "environment"
  | "rig"
  | "lookdev"
  | "texture"
  | "groom"
  | "animation_clip"
  | "camera_rig"
  | "fx_cache"
  | "render_output"
  | "audio_stem"
  | "distribution_package"
  | "script"
  | "concept_art"
  | "storyboard"
  | "animatic"
  | "reference_pack"
  | "narrative_element"
  | "editorial_cut"
  | "printmaster"
  | "pipeline_tool"
  | "procedural_asset"
  | "shader_library"
  | "pipeline_config"
  | "web_asset"
  | "cluster_manifest"
  | "infra_runbook_asset";

export const ASSET_TYPES: readonly AssetType[] = [
  "character",
  "prop",
  "environment",
  "rig",
  "lookdev",
  "texture",
  "groom",
  "animation_clip",
  "camera_rig",
  "fx_cache",
  "render_output",
  "audio_stem",
  "distribution_package",
  "script",
  "concept_art",
  "storyboard",
  "animatic",
  "reference_pack",
  "narrative_element",
  "editorial_cut",
  "printmaster",
  "pipeline_tool",
  "procedural_asset",
  "shader_library",
  "pipeline_config",
  "web_asset",
  "cluster_manifest",
  "infra_runbook_asset",
] as const;

export type DccSoftware =
  | "blender"
  | "maya"
  | "houdini"
  | "unreal"
  | "substance"
  | "nuke"
  | "zbrush"
  | "marvelous"
  | "other";

export const DCC_SOFTWARES: readonly DccSoftware[] = [
  "blender",
  "maya",
  "houdini",
  "unreal",
  "substance",
  "nuke",
  "zbrush",
  "marvelous",
  "other",
] as const;

export type TaskPriority = number | null;

export const TASK_PRIORITIES: readonly TaskPriority[] = [
  0,
  1,
  2,
  3,
  null,
] as const;

export function compareTaskPriority(a: TaskPriority, b: TaskPriority): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

export type ContextType =
  | "project"
  | "episode"
  | "sequence"
  | "shot"
  | "virtual_stage"
  | "narrative_arc"
  | "narrative_scene"
  | "editorial_sequence"
  | "reel"
  | "web_property"
  | "compute_cluster"
  | "studio_ops_system";

export const CONTEXT_TYPES: readonly ContextType[] = [
  "project",
  "episode",
  "sequence",
  "shot",
  "virtual_stage",
  "narrative_arc",
  "narrative_scene",
  "editorial_sequence",
  "reel",
  "web_property",
  "compute_cluster",
  "studio_ops_system",
] as const;

export type ParticipantType =
  | "artist"
  | "director"
  | "td"
  | "admin"
  | "pipeline_tool";

export const PARTICIPANT_TYPES: readonly ParticipantType[] = [
  "artist",
  "director",
  "td",
  "admin",
  "pipeline_tool",
] as const;

export type ChannelType =
  | "app_store"
  | "web_portal"
  | "streaming_platform"
  | "social_video"
  | "internal_review"
  | "package_registry"
  | "other";

export const CHANNEL_TYPES: readonly ChannelType[] = [
  "app_store",
  "web_portal",
  "streaming_platform",
  "social_video",
  "internal_review",
  "package_registry",
  "other",
] as const;

export type RelationshipType =
  | "DEPENDS_ON"
  | "PART_OF"
  | "INSTANCE_OF"
  | "DERIVED_FROM"
  | "INPUT_TO"
  | "OUTPUT_OF"
  | "ASSIGNED_TO"
  | "IN_CONTEXT"
  | "DELIVERED_TO"
  | "DOCUMENTS"
  | "REFERENCES"
  | "POTENTIAL_OWNER"
  | "EXCLUDED_OWNER"
  | "https://movielabs.com/omc/rdf/schema/v2.8#hasContext";

export const RELATIONSHIP_TYPES: readonly RelationshipType[] = [
  "DEPENDS_ON",
  "PART_OF",
  "INSTANCE_OF",
  "DERIVED_FROM",
  "INPUT_TO",
  "OUTPUT_OF",
  "ASSIGNED_TO",
  "IN_CONTEXT",
  "DELIVERED_TO",
  "DOCUMENTS",
  "REFERENCES",
  "POTENTIAL_OWNER",
  "EXCLUDED_OWNER",
] as const;

export type ProvActivityType =
  | "create"
  | "update"
  | "status_transition"
  | "clone"
  | "attach_media"
  | "relationship_link"
  | "relationship_unlink"
  | "legacy_import"
  | "archive";

export type AssetStatus =
  | "draft"
  | "in_progress"
  | "in_review"
  | "approved"
  | "published"
  | "archived";

export type TaskStatus =
  | "created"
  | "ready"
  | "reserved"
  | "in_progress"
  | "suspended_ready"
  | "suspended_reserved"
  | "suspended_in_progress"
  | "completed"
  | "failed"
  | "error"
  | "exited"
  | "obsolete";

export type ContextStatus =
  | "planned"
  | "active"
  | "locked"
  | "completed"
  | "archived";

export type DistributionStatus =
  | "planned"
  | "submitted"
  | "live"
  | "deprecated"
  | "archived";

export type ParticipantStatus = "active" | "inactive" | "archived";

export type DocumentType = "page" | "brief" | "meeting_note" | "spec";

export const DOCUMENT_TYPES: readonly DocumentType[] = [
  "page",
  "brief",
  "meeting_note",
  "spec",
] as const;

export type DocumentStatus = "draft" | "active" | "archived";

export const DOCUMENT_STATUSES: readonly DocumentStatus[] = [
  "draft",
  "active",
  "archived",
] as const;

export type EntityStatus =
  | AssetStatus
  | TaskStatus
  | ContextStatus
  | DistributionStatus
  | ParticipantStatus
  | DocumentStatus;

export type CustomAttrsValue = Record<string, unknown>;

export interface EntityExternalLink {
  id: string;
  url: string;
  label?: string;
}

export interface BaseEntity {
  id: string;
  entityKind: AnyEntityKind;
  code: string;
  name: string;
  description: string;
  status: string;
  lensKeys?: readonly string[] | undefined;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  archivedAt?: string | null;
  externalLinks?: EntityExternalLink[];
  notes?: string;
  entityIri?: string | null;
  entityType?: string | null;
  jsonldContextIri?: string | null;
  extraProperties?: Record<string, unknown> | null;
  customData?: Record<string, unknown> | null;
  asJsonld?: Record<string, unknown> | null;
}

export type LensGroupKind = "core" | "extensible";

export type CoreLensKey =
  | "creative_development"
  | "asset_creation"
  | "shot_creation"
  | "post_production"
  | "rnd";

export type LensKey = CoreLensKey | string;

export interface LensDefinition {
  lensKey: LensKey;
  displayName: string;
  groupKind: LensGroupKind;
  anchorOmcClass: string;
  contextTypes: readonly string[];
  sortOrder: number;
  isEnabled: boolean;
}

export interface Asset extends BaseEntity {
  entityKind: "asset";
  status: AssetStatus;
  assetType: AssetType;
  versionLabel: string;
  dccSoftware: DccSoftware | null;
  usdPath: string | null;
  r2ObjectKey: string | null;
  mimeType: string | null;
  byteSize: number | null;
  checksumSha256: string | null;
  contextId: string | null;
}

export interface Task extends BaseEntity {
  entityKind: "task";
  status: TaskStatus;
  hasTaskType?: string | null;
  hasTaskStatus?: string | null;
  hasTaskFunctionalClass?: string | null;
  hasServiceTaskImplementation?: string | null;
  priority: TaskPriority;
  assigneeId: string | null;
  contextId: string | null;
  startAt: string | null;
  deferUntil: string | null;
  plannedAt: string | null;
  dueAt: string | null;
  completedAt: string | null;
  estimatedHours: number | null;
  actualHours: number | null;
  frameRange: string | null;
  sortOrder: number;
  isSkipable: boolean;
  suspendUntil: string | null;
  outputData: Record<string, unknown> | null;
  faultName: string | null;
  faultData: Record<string, unknown> | null;
}

export interface TaskTransitionRule {
  fromStatusIri: string;
  fromStatus: string;
  toStatusIri: string | null;
  toStatus: string | null;
  operationCode: string;
  actorKind: string;
  requiresSkipable: boolean;
  allowedRoles: string[];
  targetResolver: string;
  requiresPayload: boolean;
  payloadSchemaHint: string | null;
  cascadesSubtasks: string;
  emitsWorkflowEvent: boolean;
  specRef: string;
}

export type TaskOperationName =
  | "activate"
  | "nominate"
  | "claim"
  | "start"
  | "stop"
  | "release"
  | "suspend"
  | "suspend_until"
  | "resume"
  | "complete"
  | "fail"
  | "skip"
  | "delegate"
  | "forward"
  | "exit"
  | "complete_and_request_review"
  | "approve_review"
  | "reject_review";

export type TaskOperationPayload =
  | { operation: "activate" }
  | { operation: "nominate"; potentialOwnerIds: string[] }
  | { operation: "claim" }
  | { operation: "start" }
  | { operation: "stop" }
  | { operation: "release" }
  | { operation: "suspend" }
  | { operation: "suspend_until"; until: string }
  | { operation: "resume" }
  | { operation: "complete"; outputData?: Record<string, unknown> | null }
  | {
      operation: "fail";
      faultName: string;
      faultData?: Record<string, unknown> | null;
    }
  | { operation: "skip"; reason?: string }
  | { operation: "delegate"; actualOwnerId: string }
  | { operation: "forward"; potentialOwnerIds: string[] }
  | { operation: "exit"; reason?: string }
  | {
      operation: "complete_and_request_review";
      outputData?: Record<string, unknown> | null;
      reviewerId?: string | null;
      excludeMaker?: boolean;
    }
  | { operation: "approve_review"; comment?: string }
  | { operation: "reject_review"; comment: string };

export interface Context extends BaseEntity {
  entityKind: "context";
  status: ContextStatus;
  contextType: ContextType;
  parentContextId: string | null;
  frameStart: number | null;
  frameEnd: number | null;
  fps: number | null;
  sortOrder?: number;
}

export interface Participant extends BaseEntity {
  entityKind: "participant";
  status: ParticipantStatus;
  participantType: ParticipantType;
  roleTier: RoleTier;
  department: string | null;
  isActive: boolean;
  email: string | null;
}

export interface DistributionChannel extends BaseEntity {
  entityKind: "distribution_channel";
  status: DistributionStatus;
  channelType: ChannelType;
  platform: string;
  channelUrl: string | null;
  targetRegion: string | null;
  ownerId: string | null;
}

export interface DocumentEntity extends BaseEntity {
  entityKind: "document";
  status: DocumentStatus;
  docType: DocumentType;
  parentDocId?: string | null;
  contextId?: string | null;
  sortOrder: number;
  icon?: string | null;
  contentJson: unknown;
  contentMd: string;
}

export type RealmEntity =
  | Asset
  | Task
  | Context
  | Participant
  | DistributionChannel
  | DocumentEntity;

export interface Relationship {
  id: string;
  sourceId: string;
  targetId: string;
  relationshipType: RelationshipType;
  metadata: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
}

export interface ProvActivity {
  id: string;
  activityType: ProvActivityType;
  entityId: string | null;
  actorId: string | null;
  actorSub: string;
  usedEntityIds: string[];
  generatedEntityIds: string[];
  payload: Record<string, unknown>;
  startedAt: string;
  endedAt: string;
}

export type ViewMode = "grid" | "datasheet" | "gantt" | "calendar" | "kanban";

export const VIEW_MODES: readonly ViewMode[] = [
  "grid",
  "datasheet",
  "gantt",
  "calendar",
  "kanban",
] as const;

export interface SavedViewState {
  viewMode: ViewMode;
  targetKind: EntityKind;
  search: string;
  filters: Record<string, string[]>;
  filter?: RuleGroupType;
  sortBy?: string;
  sortDir?: "asc" | "desc";
  visibleColumns?: string[];
}

export interface SavedView {
  id: string;
  name: string;
  targetKind: EntityKind;
  ownerSub: string;
  isShared: boolean;
  viewState: SavedViewState;
  createdAt: string;
  updatedAt: string;
}

export interface NeighborhoodRow {
  nodeId: string;
  entityKind: AnyEntityKind;
  code: string;
  name: string;
  status: string;
  hop: number;
  edgeId: string | null;
  sourceId: string | null;
  targetId: string | null;
  relationshipType: RelationshipType | null;
}

export interface NeighborhoodGraph {
  rootId: string;
  nodes: Array<{
    id: string;
    entityKind: AnyEntityKind;
    code: string;
    name: string;
    status: string;
    hop: number;
  }>;
  edges: Array<{
    id: string;
    sourceId: string;
    targetId: string;
    relationshipType: RelationshipType;
  }>;
}

export type MediaScope =
  | "page"
  | "attachment"
  | "comment"
  | "preview"
  | "avatar";

export interface PresignUploadRequest {
  ownerId: string;
  scope: MediaScope;
  filename: string;
  contentType: string;
  byteSize: number;
}

export interface PresignUploadResponse {
  uploadUrl: string;
  objectKey: string;
  readUrl: string;
  expiresInSeconds: number;
  requiredHeaders: {
    "Content-Type": string;
  };
}

export type SuspendedGroupMode = "combined" | "with_source";
export type OwnerDisplayMode = "avatar_only" | "avatar_name";

export interface ActionsColumnConfig {
  includeHumanTaskOps: boolean;
  includeAssignmentOps: boolean;
  includeSourceOps: boolean;
  hideWhenColumnVisible: boolean;
  ownerOpsScope: "auto" | "always" | "never";
  displayStyle: "split" | "menu";
}

export interface StatusColumnConfig {
  ownerOpsScope: "auto" | "always" | "never";
}

export interface SavedViewConfig {
  viewMode?: string;
  groupBy?: string;
  visibility?: string;
  subtasksDisplayMode?: string;
  showArchived?: boolean;
  showClosed?: boolean;
  dimUnavailable?: boolean;
  dimFinalized?: boolean;
  suspendedGroupMode?: SuspendedGroupMode;
  ownerDisplayMode?: OwnerDisplayMode;
  showNotes?: boolean;
  showDescriptions?: boolean;
  showContextBadge?: boolean;
  showDependencyBadges?: boolean;
  showSubtaskBadge?: boolean;
  columnPresetId?: string;
  pinCustom?: boolean;
  sortBy?: TaskSortBy;
  sortDir?: SortDirection;
  monochromeBullets?: boolean;
  filter?: RuleGroupType;
  actionsColumnConfig?: ActionsColumnConfig;
  statusColumnConfig?: StatusColumnConfig;
}

export type TaskSortBy = "manual" | "priority" | "completed_at";
export type SortDirection = "asc" | "desc";

export interface ViewConfigRecord {
  scopeKey: string;
  config: SavedViewConfig;
  autosave: boolean;
  updatedAt: string;
}

export interface TrashEntityItem {
  id: string;
  entityKind: AnyEntityKind;
  code: string;
  name: string;
  status: string;
  createdBy: string;
  deletedAt: string;
  deletedBy: string | null;
  cascadeChildCount: number;
}

export interface SoftDeleteBatchResult {
  batchId: string;
  requestedCount: number;
  totalDeletedCount: number;
  deletedEntityIds: string[];
}

export interface RestoreEntityResult {
  restoredCount: number;
  restoredEntityIds: string[];
  detachedFromDeletedParent?: boolean | undefined;
}

export interface PurgeEntityResult {
  purgedIds: string[];
  purgedCount: number;
}

export interface SkosConcept {
  conceptIri: string;
  schemeIri: string;
  exactMatchIri: string | null;
  notation: string;
  curie: string | null;
  prefLabel: string;
}

export interface ValidationSchemaRecord {
  entityType: string;
  jsonldContextIri: string;
  schemaJson: Record<string, unknown>;
  isActive: boolean;
  createdAt: string;
}

export function getEntitySubtype(entity: RealmEntity): string {
  switch (entity.entityKind) {
    case "asset":
      return entity.assetType;
    case "task":
      return entity.hasTaskFunctionalClass ?? "";
    case "context":
      return entity.contextType;
    case "participant":
      return entity.participantType;
    case "distribution_channel":
      return entity.channelType;
    case "document":
      return entity.docType;
  }
}
