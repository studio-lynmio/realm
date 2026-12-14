import type {
  Asset,
  AssetType,
  ChannelType,
  Context,
  ContextType,
  DccSoftware,
  DistributionChannel,
  DocumentEntity,
  DocumentType,
  EntityExternalLink,
  EntityKind,
  LensDefinition,
  NeighborhoodGraph,
  Participant,
  PresignUploadRequest,
  PresignUploadResponse,
  ProvActivity,
  PurgeEntityResult,
  RealmEntity,
  Relationship,
  RelationshipType,
  RestoreEntityResult,
  RoleTier,
  SavedView,
  SavedViewConfig,
  SavedViewState,
  ServiceConnectorType,
  SkosConcept,
  SoftDeleteBatchResult,
  Task,
  TaskFunctionalClass,
  TaskOperationPayload,
  TaskPriority,
  TaskStructuralClass,
  TaskTransitionRule,
  TrashEntityItem,
  ValidationSchemaRecord,
  ViewConfigRecord,
} from "../types";

export interface AuthSessionContext {
  role: RoleTier;
  sub: string | null;
  actorId: string | null;
  accessToken: string | null;
}

export interface CreateAssetInput {
  code: string;
  name: string;
  assetType: AssetType;
  description?: string;
  dccSoftware?: DccSoftware | null;
  usdPath?: string | null;
  contextId?: string | null;
  customAttrs?: Record<string, unknown>;
  lensKeys?: readonly string[];
}

export interface CreateTaskInput {
  code: string;
  name: string;
  taskFunctionalClass?: TaskFunctionalClass;
  taskStructuralClass?: TaskStructuralClass;
  serviceConnectorType?: ServiceConnectorType | null;
  hasTaskType?: string | null;
  hasTaskStatus?: string | null;
  hasTaskFunctionalClass?: string | null;
  hasServiceTaskImplementation?: string | null;
  extraProperties?: Record<string, unknown>;
  customData?: Record<string, unknown>;
  priority?: TaskPriority;
  assigneeId?: string | null;
  contextId?: string | null;
  startAt?: string | null;
  deferUntil?: string | null;
  plannedAt?: string | null;
  dueAt?: string | null;
  estimatedHours?: number | null;
  frameRange?: string | null;
  customAttrs?: Record<string, unknown>;
  parentTaskId?: string | null;
  lensKeys?: readonly string[];
  isSkipable?: boolean;
}

export interface CreateContextInput {
  code: string;
  name: string;
  contextType: ContextType;
  parentContextId?: string | null;
  frameStart?: number | null;
  frameEnd?: number | null;
  fps?: number | null;
  customAttrs?: Record<string, unknown>;
  lensKeys?: readonly string[];
}

export interface CreateChannelInput {
  code: string;
  name: string;
  channelType: ChannelType;
  platform: string;
  channelUrl?: string | null;
  targetRegion?: string | null;
  ownerId?: string | null;
  customAttrs?: Record<string, unknown>;
}

export interface CreateDocumentInput {
  name: string;
  code?: string;
  docType?: DocumentType;
  parentDocId?: string | null;
  contextId?: string | null;
  icon?: string | null;
  contentJson?: unknown;
  contentMd?: string;
}

export interface UpdateDocumentContentInput {
  name?: string;
  contentJson?: unknown;
  contentMd?: string;
  icon?: string | null;
  expectedUpdatedAt?: string;
}

export interface UpdateEntityInput {
  id: string;
  entityKind: EntityKind;
  name?: string;
  description?: string;
  customAttrs?: Record<string, unknown>;
  // Asset fields
  dccSoftware?: DccSoftware | null;
  usdPath?: string | null;
  contextId?: string | null;
  // Task fields
  taskFunctionalClass?: TaskFunctionalClass;
  taskStructuralClass?: TaskStructuralClass;
  serviceConnectorType?: ServiceConnectorType | null;
  hasTaskType?: string | null;
  hasTaskStatus?: string | null;
  hasTaskFunctionalClass?: string | null;
  hasServiceTaskImplementation?: string | null;
  extraProperties?: Record<string, unknown>;
  customData?: Record<string, unknown>;
  clearServiceConnectorType?: boolean;
  priority?: TaskPriority;
  assigneeId?: string | null;
  startAt?: string | null;
  deferUntil?: string | null;
  plannedAt?: string | null;
  dueAt?: string | null;
  estimatedHours?: number | null;
  actualHours?: number | null;
  frameRange?: string | null;
  isSkipable?: boolean;
  clearDeferUntil?: boolean;
  clearPlannedAt?: boolean;
  clearDueAt?: boolean;
  clearEstimatedHours?: boolean;
  // Context fields
  parentContextId?: string | null;
  frameStart?: number | null;
  frameEnd?: number | null;
  fps?: number | null;
  // Channel fields
  platform?: string;
  channelUrl?: string | null;
  targetRegion?: string | null;
  ownerId?: string | null;
}

export interface UpsertSavedViewInput {
  id?: string | null;
  name: string;
  targetKind: EntityKind;
  isShared: boolean;
  viewState: SavedViewState;
}

export interface RealmDataClient {
  getCurrentParticipant?(auth: AuthSessionContext): Promise<Participant | null>;
  listLensDefinitions?(auth: AuthSessionContext): Promise<LensDefinition[]>;
  listEntities(
    kind: EntityKind,
    auth: AuthSessionContext,
  ): Promise<RealmEntity[]>;
  listAllEntities(auth: AuthSessionContext): Promise<RealmEntity[]>;
  getEntityById(
    id: string,
    auth: AuthSessionContext,
  ): Promise<RealmEntity | null>;
  createAsset(
    input: CreateAssetInput,
    auth: AuthSessionContext,
  ): Promise<Asset>;
  createTask(input: CreateTaskInput, auth: AuthSessionContext): Promise<Task>;
  listTaskTransitionRules(
    auth: AuthSessionContext,
  ): Promise<TaskTransitionRule[]>;
  listSkosConcepts(schemeIri?: string): Promise<SkosConcept[]>;
  listValidationSchemas(entityType?: string): Promise<ValidationSchemaRecord[]>;
  getTaskAvailableOperations(
    taskId: string,
    auth: AuthSessionContext,
  ): Promise<TaskTransitionRule[]>;
  executeTaskOperation(
    taskId: string,
    payload: TaskOperationPayload,
    auth: AuthSessionContext,
  ): Promise<Task>;
  createContext(
    input: CreateContextInput,
    auth: AuthSessionContext,
  ): Promise<Context>;
  createDistributionChannel(
    input: CreateChannelInput,
    auth: AuthSessionContext,
  ): Promise<DistributionChannel>;
  updateEntity(
    input: UpdateEntityInput,
    auth: AuthSessionContext,
  ): Promise<RealmEntity>;
  moveTask(
    taskId: string,
    newParentTaskId: string | null,
    sortOrder: number | null,
    auth: AuthSessionContext,
  ): Promise<Task>;
  moveContext(
    contextId: string,
    newParentContextId: string | null,
    sortOrder: number | null,
    auth: AuthSessionContext,
  ): Promise<Context>;
  transitionEntityStatus(
    entityId: string,
    toStatus: string,
    reason: string,
    auth: AuthSessionContext,
  ): Promise<RealmEntity>;
  setEntityArchived(
    entityId: string,
    archived: boolean,
    auth: AuthSessionContext,
  ): Promise<RealmEntity>;
  setEntityExternalLinks(
    entityId: string,
    links: readonly EntityExternalLink[],
    auth: AuthSessionContext,
  ): Promise<RealmEntity>;
  setEntityNotes(
    entityId: string,
    notes: string,
    auth: AuthSessionContext,
  ): Promise<RealmEntity>;
  deleteEntity(entityId: string, auth: AuthSessionContext): Promise<boolean>;
  listRelationships(auth: AuthSessionContext): Promise<Relationship[]>;
  linkEntities(
    sourceId: string,
    targetId: string,
    relationshipType: RelationshipType,
    auth: AuthSessionContext,
  ): Promise<Relationship>;
  unlinkEntities(
    relationshipId: string,
    auth: AuthSessionContext,
  ): Promise<boolean>;
  getEntityNeighborhood(
    rootId: string,
    maxHops: number,
    relationshipTypes: RelationshipType[] | null,
    auth: AuthSessionContext,
  ): Promise<NeighborhoodGraph>;
  listProvActivities(
    entityId: string,
    auth: AuthSessionContext,
  ): Promise<ProvActivity[]>;
  listStatusTransitions(auth: AuthSessionContext): Promise<ProvActivity[]>;
  presignUpload(
    req: PresignUploadRequest,
    auth: AuthSessionContext,
  ): Promise<PresignUploadResponse>;
  resolveMediaUrl(readUrl: string, auth: AuthSessionContext): Promise<string>;
  attachAssetMedia(
    assetId: string,
    r2ObjectKey: string,
    mimeType: string,
    byteSize: number,
    checksumSha256: string,
    auth: AuthSessionContext,
  ): Promise<Asset>;
  listSavedViews(auth: AuthSessionContext): Promise<SavedView[]>;
  upsertSavedView(
    input: UpsertSavedViewInput,
    auth: AuthSessionContext,
  ): Promise<SavedView>;
  deleteSavedView(id: string, auth: AuthSessionContext): Promise<boolean>;
  listViewConfigs(auth: AuthSessionContext): Promise<ViewConfigRecord[]>;
  upsertViewConfig(
    scopeKey: string,
    config: SavedViewConfig,
    autosave: boolean | undefined,
    auth: AuthSessionContext,
  ): Promise<ViewConfigRecord>;
  listDocuments(
    contextId: string | null | undefined,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity[]>;
  createDocument(
    input: CreateDocumentInput,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity>;
  updateDocumentContent(
    entityId: string,
    input: UpdateDocumentContentInput,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity>;
  moveDocument(
    entityId: string,
    newParentDocId: string | null,
    sortOrder: number,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity>;
  syncDocumentMentions(
    docId: string,
    targetIds: string[],
    auth: AuthSessionContext,
  ): Promise<void>;
  promoteEntityNotesToDocument(
    entityId: string,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity>;
  softDeleteEntities(
    entityIds: string[],
    auth: AuthSessionContext,
  ): Promise<SoftDeleteBatchResult>;
  restoreEntity(
    entityId: string,
    restoreAncestors: boolean | undefined,
    auth: AuthSessionContext,
  ): Promise<RestoreEntityResult>;
  restoreEntities(
    entityIds: string[],
    restoreAncestors: boolean | undefined,
    auth: AuthSessionContext,
  ): Promise<RestoreEntityResult>;
  listTrashEntities(
    entityKind: string | null | undefined,
    limit: number | undefined,
    offset: number | undefined,
    auth: AuthSessionContext,
  ): Promise<TrashEntityItem[]>;
  purgeEntity(
    entityId: string,
    auth: AuthSessionContext,
  ): Promise<PurgeEntityResult>;
}
