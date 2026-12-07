import { validateCustomAttrs } from "./customAttrsSchemas";
import {
  ALL_FIXTURE_ENTITIES,
  FIXTURE_PROV_ACTIVITIES,
  FIXTURE_RELATIONSHIPS,
  FIXTURE_SAVED_VIEWS,
} from "./fixtures";
import { canEditEntity, canTransitionStatus } from "./stateMachine";
import {
  type Asset,
  type AssetType,
  type ChannelType,
  type Context,
  type ContextType,
  type DccSoftware,
  type DistributionChannel,
  type EntityExternalLink,
  type EntityKind,
  getEntitySubtype,
  type NeighborhoodGraph,
  type Participant,
  type PresignUploadRequest,
  type PresignUploadResponse,
  type ProvActivity,
  type RealmEntity,
  type Relationship,
  type RelationshipType,
  type RoleTier,
  type SavedView,
  type SavedViewState,
  type Task,
  type TaskKind,
  type TaskPriority,
  type TaskType,
} from "./types";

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
}

export interface CreateTaskInput {
  code: string;
  name: string;
  taskType: TaskType;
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
  taskKind?: TaskKind;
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
  taskType?: TaskType;
  priority?: TaskPriority;
  assigneeId?: string | null;
  startAt?: string | null;
  deferUntil?: string | null;
  plannedAt?: string | null;
  dueAt?: string | null;
  estimatedHours?: number | null;
  actualHours?: number | null;
  frameRange?: string | null;
  taskKind?: TaskKind;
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
}

function makeUuid(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `00000000-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, "0")}`;
}

export class MockRealmClient implements RealmDataClient {
  private entities: Map<string, RealmEntity>;
  private relationships: Relationship[];
  private provActivities: ProvActivity[];
  private savedViews: SavedView[];

  constructor() {
    this.entities = new Map(
      ALL_FIXTURE_ENTITIES.map((e) => [e.id, structuredClone(e)]),
    );
    this.relationships = structuredClone(FIXTURE_RELATIONSHIPS);
    this.provActivities = structuredClone(FIXTURE_PROV_ACTIVITIES);
    this.savedViews = structuredClone(FIXTURE_SAVED_VIEWS);
  }

  private sanitizeEntityForAuth(
    entity: RealmEntity,
    auth: AuthSessionContext,
  ): RealmEntity {
    const cloned = structuredClone(entity);
    if (cloned.entityKind === "participant" && auth.role === "studio_anon") {
      cloned.email = null;
    }
    return cloned;
  }

  async listEntities(
    kind: EntityKind,
    auth: AuthSessionContext,
  ): Promise<RealmEntity[]> {
    const result: RealmEntity[] = [];
    for (const entity of this.entities.values()) {
      if (entity.entityKind === kind && entity.deletedAt === null) {
        result.push(this.sanitizeEntityForAuth(entity, auth));
      }
    }
    return result;
  }

  async listAllEntities(auth: AuthSessionContext): Promise<RealmEntity[]> {
    const result: RealmEntity[] = [];
    for (const entity of this.entities.values()) {
      if (entity.deletedAt === null) {
        result.push(this.sanitizeEntityForAuth(entity, auth));
      }
    }
    return result;
  }

  async getEntityById(
    id: string,
    auth: AuthSessionContext,
  ): Promise<RealmEntity | null> {
    const found = this.entities.get(id);
    if (!found || found.deletedAt !== null) {
      return null;
    }
    return this.sanitizeEntityForAuth(found, auth);
  }

  async createAsset(
    input: CreateAssetInput,
    auth: AuthSessionContext,
  ): Promise<Asset> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_anon cannot create assets");
    }
    const customAttrs = input.customAttrs ?? {};
    const errs = validateCustomAttrs("asset", input.assetType, customAttrs);
    if (errs.length > 0) {
      throw new Error(errs.map((e) => e.message).join("; "));
    }
    const now = new Date().toISOString();
    const created: Asset = {
      id: makeUuid(),
      entityKind: "asset",
      code: input.code,
      name: input.name,
      description: input.description ?? "",
      status: "draft",
      assetType: input.assetType,
      versionLabel: "v001",
      dccSoftware: input.dccSoftware ?? null,
      usdPath: input.usdPath ?? null,
      r2ObjectKey: null,
      mimeType: null,
      byteSize: null,
      checksumSha256: null,
      contextId: input.contextId ?? null,
      customAttrs,
      createdBy: auth.sub ?? `dev:${auth.role}`,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.entities.set(created.id, created);
    this.recordProv("create", created.id, auth, { code: created.code });
    return structuredClone(created);
  }

  async createTask(
    input: CreateTaskInput,
    auth: AuthSessionContext,
  ): Promise<Task> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_anon cannot create tasks");
    }
    const customAttrs = input.customAttrs ?? {};
    const errs = validateCustomAttrs("task", input.taskType, customAttrs);
    if (errs.length > 0) {
      throw new Error(errs.map((e) => e.message).join("; "));
    }
    if (input.parentTaskId) {
      const parent = this.entities.get(input.parentTaskId);
      if (!parent || parent.entityKind !== "task" || parent.deletedAt) {
        throw new Error(`Parent task ${input.parentTaskId} not found`);
      }
    }
    const now = new Date().toISOString();
    const created: Task = {
      id: makeUuid(),
      entityKind: "task",
      code: input.code,
      name: input.name,
      description: "",
      status: "todo",
      taskType: input.taskType,
      priority: input.priority ?? "none",
      assigneeId: input.assigneeId ?? null,
      contextId: input.contextId ?? null,
      startAt: input.startAt ?? null,
      deferUntil: input.deferUntil ?? null,
      plannedAt: input.plannedAt ?? null,
      dueAt: input.dueAt ?? null,
      estimatedHours: input.estimatedHours ?? null,
      actualHours: null,
      frameRange: input.frameRange ?? null,
      sortOrder: 1000,
      taskKind: input.taskKind ?? "task",
      customAttrs,
      createdBy: auth.sub ?? `dev:${auth.role}`,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.entities.set(created.id, created);
    this.recordProv("create", created.id, auth, { code: created.code });
    if (input.parentTaskId) {
      const rel: Relationship = {
        id: makeUuid(),
        sourceId: created.id,
        targetId: input.parentTaskId,
        relationshipType: "PART_OF",
        metadata: {},
        createdBy: auth.sub ?? `dev:${auth.role}`,
        createdAt: now,
      };
      this.relationships.push(rel);
      this.recordProv("relationship_link", created.id, auth, {
        relationship_id: rel.id,
        relationship_type: "PART_OF",
        target_id: input.parentTaskId,
      });
    }
    return structuredClone(created);
  }

  async createContext(
    input: CreateContextInput,
    auth: AuthSessionContext,
  ): Promise<Context> {
    if (auth.role !== "studio_director" && auth.role !== "studio_admin") {
      throw new Error(
        "Permission denied: context creation requires director/admin",
      );
    }
    const customAttrs = input.customAttrs ?? {};
    const errs = validateCustomAttrs("context", input.contextType, customAttrs);
    if (errs.length > 0) {
      throw new Error(errs.map((e) => e.message).join("; "));
    }
    const now = new Date().toISOString();
    const created: Context = {
      id: makeUuid(),
      entityKind: "context",
      code: input.code,
      name: input.name,
      description: "",
      status: "planned",
      contextType: input.contextType,
      parentContextId: input.parentContextId ?? null,
      frameStart: input.frameStart ?? null,
      frameEnd: input.frameEnd ?? null,
      fps: input.fps ?? 24,
      customAttrs,
      createdBy: auth.sub ?? `dev:${auth.role}`,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.entities.set(created.id, created);
    this.recordProv("create", created.id, auth, { code: created.code });
    return structuredClone(created);
  }

  async createDistributionChannel(
    input: CreateChannelInput,
    auth: AuthSessionContext,
  ): Promise<DistributionChannel> {
    if (auth.role !== "studio_director" && auth.role !== "studio_admin") {
      throw new Error(
        "Permission denied: channel creation requires director/admin",
      );
    }
    const customAttrs = input.customAttrs ?? {};
    const errs = validateCustomAttrs(
      "distribution_channel",
      input.channelType,
      customAttrs,
    );
    if (errs.length > 0) {
      throw new Error(errs.map((e) => e.message).join("; "));
    }
    const now = new Date().toISOString();
    const created: DistributionChannel = {
      id: makeUuid(),
      entityKind: "distribution_channel",
      code: input.code,
      name: input.name,
      description: "",
      status: "planned",
      channelType: input.channelType,
      platform: input.platform,
      channelUrl: input.channelUrl ?? null,
      targetRegion: input.targetRegion ?? null,
      ownerId: input.ownerId ?? null,
      customAttrs,
      createdBy: auth.sub ?? `dev:${auth.role}`,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.entities.set(created.id, created);
    this.recordProv("create", created.id, auth, { code: created.code });
    return structuredClone(created);
  }

  async updateEntity(
    input: UpdateEntityInput,
    auth: AuthSessionContext,
  ): Promise<RealmEntity> {
    const existing = this.entities.get(input.id);
    if (!existing) {
      throw new Error(`Entity not found: ${input.id}`);
    }
    if (
      !canEditEntity({
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        entity: existing,
      })
    ) {
      throw new Error("Permission denied: cannot edit this entity");
    }

    const nextAttrs = input.customAttrs ?? existing.customAttrs;
    const errs = validateCustomAttrs(
      existing.entityKind,
      getEntitySubtype(existing),
      nextAttrs,
    );
    if (errs.length > 0) {
      throw new Error(errs.map((e) => e.message).join("; "));
    }

    const now = new Date().toISOString();
    const updated: RealmEntity = {
      ...existing,
      name: input.name ?? existing.name,
      description: input.description ?? existing.description,
      customAttrs: nextAttrs,
      updatedAt: now,
    } as RealmEntity;

    if (updated.entityKind === "asset") {
      if (input.dccSoftware !== undefined)
        updated.dccSoftware = input.dccSoftware;
      if (input.usdPath !== undefined) updated.usdPath = input.usdPath;
      if (input.contextId !== undefined) updated.contextId = input.contextId;
    } else if (updated.entityKind === "task") {
      if (input.taskType !== undefined) updated.taskType = input.taskType;
      if (input.priority !== undefined) updated.priority = input.priority;
      if (input.assigneeId !== undefined) updated.assigneeId = input.assigneeId;
      if (input.startAt !== undefined) updated.startAt = input.startAt;
      if (input.clearDeferUntil) {
        updated.deferUntil = null;
      } else if (input.deferUntil !== undefined) {
        updated.deferUntil = input.deferUntil;
      }
      if (input.clearPlannedAt) {
        updated.plannedAt = null;
      } else if (input.plannedAt !== undefined) {
        updated.plannedAt = input.plannedAt;
      }
      if (input.clearDueAt) {
        updated.dueAt = null;
      } else if (input.dueAt !== undefined) {
        updated.dueAt = input.dueAt;
      }
      if (input.clearEstimatedHours) {
        updated.estimatedHours = null;
      } else if (input.estimatedHours !== undefined) {
        updated.estimatedHours = input.estimatedHours;
      }
      if (input.actualHours !== undefined)
        updated.actualHours = input.actualHours;
      if (input.frameRange !== undefined) updated.frameRange = input.frameRange;
      if (input.taskKind !== undefined) updated.taskKind = input.taskKind;
      if (
        updated.deferUntil &&
        updated.dueAt &&
        new Date(updated.deferUntil).getTime() >
          new Date(updated.dueAt).getTime()
      ) {
        throw new Error("deferUntil must be earlier than or equal to dueAt");
      }
      if (
        updated.startAt &&
        updated.dueAt &&
        new Date(updated.startAt).getTime() > new Date(updated.dueAt).getTime()
      ) {
        throw new Error("startAt must be earlier than or equal to dueAt");
      }
    } else if (updated.entityKind === "context") {
      if (input.parentContextId !== undefined)
        updated.parentContextId = input.parentContextId;
      if (input.frameStart !== undefined) updated.frameStart = input.frameStart;
      if (input.frameEnd !== undefined) updated.frameEnd = input.frameEnd;
      if (input.fps !== undefined) updated.fps = input.fps;
    } else if (updated.entityKind === "distribution_channel") {
      if (input.platform !== undefined) updated.platform = input.platform;
      if (input.channelUrl !== undefined) updated.channelUrl = input.channelUrl;
      if (input.targetRegion !== undefined)
        updated.targetRegion = input.targetRegion;
      if (input.ownerId !== undefined) updated.ownerId = input.ownerId;
    }

    this.entities.set(updated.id, updated);
    this.recordProv("update", updated.id, auth, {
      updatedFields: Object.keys(input),
    });
    return structuredClone(updated);
  }

  async moveTask(
    taskId: string,
    newParentTaskId: string | null,
    sortOrder: number | null,
    auth: AuthSessionContext,
  ): Promise<Task> {
    const existing = this.entities.get(taskId);
    if (!existing || existing.entityKind !== "task" || existing.deletedAt) {
      throw new Error(`Task ${taskId} not found`);
    }
    if (
      !canEditEntity({
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        entity: existing,
      })
    ) {
      throw new Error(`Permission denied: caller cannot move task ${taskId}`);
    }
    if (newParentTaskId) {
      if (newParentTaskId === taskId) {
        throw new Error(`Cannot move task ${taskId} under itself`);
      }
      const parent = this.entities.get(newParentTaskId);
      if (!parent || parent.entityKind !== "task" || parent.deletedAt) {
        throw new Error(`Target parent task ${newParentTaskId} not found`);
      }
      // Cycle check
      let cursor: string | null = newParentTaskId;
      const visited = new Set<string>();
      while (cursor && !visited.has(cursor)) {
        visited.add(cursor);
        if (cursor === taskId) {
          throw new Error(
            `Cycle detected: cannot move task ${taskId} under descendant ${newParentTaskId}`,
          );
        }
        const rel = this.relationships.find(
          (r) => r.sourceId === cursor && r.relationshipType === "PART_OF",
        );
        cursor = rel?.targetId ?? null;
      }
    }

    const now = new Date().toISOString();
    const updated: Task = {
      ...existing,
      sortOrder: sortOrder ?? existing.sortOrder,
      updatedAt: now,
    };
    this.entities.set(taskId, updated);
    this.relationships = this.relationships.filter(
      (r) => !(r.sourceId === taskId && r.relationshipType === "PART_OF"),
    );
    if (newParentTaskId) {
      this.relationships.push({
        id: makeUuid(),
        sourceId: taskId,
        targetId: newParentTaskId,
        relationshipType: "PART_OF",
        metadata: {},
        createdBy: auth.sub ?? `dev:${auth.role}`,
        createdAt: now,
      });
    }
    this.recordProv("update", taskId, auth, {
      action: "move_task",
      new_parent_task_id: newParentTaskId,
      sort_order: sortOrder,
    });
    return structuredClone(updated);
  }

  async transitionEntityStatus(
    entityId: string,
    toStatus: string,
    reason: string,
    auth: AuthSessionContext,
  ): Promise<RealmEntity> {
    const existing = this.entities.get(entityId);
    if (!existing) {
      throw new Error(`Entity not found: ${entityId}`);
    }
    const check = canTransitionStatus(
      {
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        entity: existing,
      },
      toStatus,
    );
    if (!check.allowed) {
      throw new Error(check.reason ?? "Transition not allowed");
    }

    const fromStatus = existing.status;
    const now = new Date().toISOString();
    const next = {
      ...existing,
      status: toStatus,
      updatedAt: now,
    } as RealmEntity;
    this.entities.set(next.id, next);
    this.recordProv("status_transition", next.id, auth, {
      fromStatus,
      toStatus,
      reason,
    });
    return structuredClone(next);
  }

  async setEntityArchived(
    entityId: string,
    archived: boolean,
    auth: AuthSessionContext,
  ): Promise<RealmEntity> {
    const existing = this.entities.get(entityId);
    if (!existing || existing.deletedAt) {
      throw new Error(`Entity not found: ${entityId}`);
    }
    if (
      !canEditEntity({
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        entity: existing,
      })
    ) {
      throw new Error(
        `Permission denied: caller cannot archive ${existing.entityKind} ${entityId}`,
      );
    }
    const now = new Date().toISOString();
    const updated: RealmEntity = {
      ...existing,
      archivedAt: archived ? now : null,
      updatedAt: now,
    } as RealmEntity;
    this.entities.set(entityId, updated);
    this.recordProv("archive", entityId, auth, { archived });
    return structuredClone(updated);
  }

  async setEntityExternalLinks(
    entityId: string,
    links: readonly EntityExternalLink[],
    auth: AuthSessionContext,
  ): Promise<RealmEntity> {
    const existing = this.entities.get(entityId);
    if (!existing || existing.deletedAt) {
      throw new Error(`Entity not found: ${entityId}`);
    }
    if (
      !canEditEntity({
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        entity: existing,
      })
    ) {
      throw new Error(
        `Permission denied: caller cannot update external links for ${existing.entityKind} ${entityId}`,
      );
    }
    const now = new Date().toISOString();
    const updated: RealmEntity = {
      ...existing,
      externalLinks: links.map((l) => ({ ...l })),
      updatedAt: now,
    } as RealmEntity;
    this.entities.set(entityId, updated);
    this.recordProv("update", entityId, auth, {
      external_links_count: links.length,
    });
    return structuredClone(updated);
  }

  async deleteEntity(
    entityId: string,
    auth: AuthSessionContext,
  ): Promise<boolean> {
    const existing = this.entities.get(entityId);
    if (!existing || existing.deletedAt) {
      throw new Error(`Entity not found: ${entityId}`);
    }
    if (
      !canEditEntity({
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        entity: existing,
      })
    ) {
      throw new Error(
        `Permission denied: caller cannot delete ${existing.entityKind} ${entityId}`,
      );
    }

    const toDelete = new Set<string>([entityId]);
    const queue = [entityId];
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) {
        continue;
      }
      for (const rel of this.relationships) {
        if (rel.relationshipType === "PART_OF" && rel.targetId === current) {
          if (!toDelete.has(rel.sourceId)) {
            toDelete.add(rel.sourceId);
            queue.push(rel.sourceId);
          }
        }
      }
    }

    const now = new Date().toISOString();
    for (const id of toDelete) {
      const item = this.entities.get(id);
      if (item && !item.deletedAt) {
        this.entities.set(id, {
          ...item,
          deletedAt: now,
          updatedAt: now,
        } as RealmEntity);
      }
    }

    this.recordProv("archive", entityId, auth, {
      action: "soft_delete",
      entity_kind: existing.entityKind,
      deleted_count: toDelete.size,
    });
    return true;
  }

  async listRelationships(_auth: AuthSessionContext): Promise<Relationship[]> {
    return structuredClone(this.relationships);
  }

  async linkEntities(
    sourceId: string,
    targetId: string,
    relationshipType: RelationshipType,
    auth: AuthSessionContext,
  ): Promise<Relationship> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_anon cannot link entities");
    }
    if (sourceId === targetId) {
      throw new Error("Cannot link an entity to itself");
    }
    const existing = this.relationships.find(
      (r) =>
        r.sourceId === sourceId &&
        r.targetId === targetId &&
        r.relationshipType === relationshipType,
    );
    if (existing) {
      return structuredClone(existing);
    }
    const rel: Relationship = {
      id: makeUuid(),
      sourceId,
      targetId,
      relationshipType,
      metadata: {},
      createdBy: auth.sub ?? `dev:${auth.role}`,
      createdAt: new Date().toISOString(),
    };
    this.relationships.push(rel);
    this.recordProv("relationship_link", sourceId, auth, {
      targetId,
      relationshipType,
    });
    return structuredClone(rel);
  }

  async unlinkEntities(
    relationshipId: string,
    auth: AuthSessionContext,
  ): Promise<boolean> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied");
    }
    const idx = this.relationships.findIndex((r) => r.id === relationshipId);
    if (idx === -1) {
      return false;
    }
    const [removed] = this.relationships.splice(idx, 1);
    if (removed) {
      this.recordProv("relationship_unlink", removed.sourceId, auth, {
        relationshipId,
        relationshipType: removed.relationshipType,
      });
    }
    return true;
  }

  async getEntityNeighborhood(
    rootId: string,
    maxHops: number,
    relationshipTypes: RelationshipType[] | null,
    auth: AuthSessionContext,
  ): Promise<NeighborhoodGraph> {
    const root = this.entities.get(rootId);
    if (!root) {
      return { rootId, nodes: [], edges: [] };
    }

    const hops = Math.max(1, Math.min(4, maxHops));
    const visitedHop = new Map<string, number>([[rootId, 0]]);
    const queue: Array<{ id: string; hop: number }> = [{ id: rootId, hop: 0 }];
    const collectedEdges = new Map<string, Relationship>();

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current || current.hop >= hops) {
        continue;
      }

      for (const rel of this.relationships) {
        if (
          relationshipTypes &&
          relationshipTypes.length > 0 &&
          !relationshipTypes.includes(rel.relationshipType)
        ) {
          continue;
        }
        let neighborId: string | null = null;
        if (rel.sourceId === current.id) {
          neighborId = rel.targetId;
        } else if (rel.targetId === current.id) {
          neighborId = rel.sourceId;
        }
        if (!neighborId || !this.entities.has(neighborId)) {
          continue;
        }

        collectedEdges.set(rel.id, rel);
        if (!visitedHop.has(neighborId)) {
          visitedHop.set(neighborId, current.hop + 1);
          queue.push({ id: neighborId, hop: current.hop + 1 });
        }
      }
    }

    const nodes: NeighborhoodGraph["nodes"] = [];
    for (const [id, hop] of visitedHop.entries()) {
      const entity = this.entities.get(id);
      if (entity) {
        const sanitized = this.sanitizeEntityForAuth(entity, auth);
        nodes.push({
          id: sanitized.id,
          entityKind: sanitized.entityKind,
          code: sanitized.code,
          name: sanitized.name,
          status: sanitized.status,
          hop,
        });
      }
    }

    const edges: NeighborhoodGraph["edges"] = Array.from(
      collectedEdges.values(),
    ).map((rel) => ({
      id: rel.id,
      sourceId: rel.sourceId,
      targetId: rel.targetId,
      relationshipType: rel.relationshipType,
    }));

    return { rootId, nodes, edges };
  }

  async listProvActivities(
    entityId: string,
    _auth: AuthSessionContext,
  ): Promise<ProvActivity[]> {
    return structuredClone(
      this.provActivities
        .filter(
          (a) =>
            a.entityId === entityId ||
            a.usedEntityIds.includes(entityId) ||
            a.generatedEntityIds.includes(entityId),
        )
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    );
  }

  async listStatusTransitions(
    _auth: AuthSessionContext,
  ): Promise<ProvActivity[]> {
    return structuredClone(
      this.provActivities
        .filter((a) => a.activityType === "status_transition")
        .sort((a, b) => a.startedAt.localeCompare(b.startedAt)),
    );
  }

  async presignUpload(
    req: PresignUploadRequest,
    auth: AuthSessionContext,
  ): Promise<PresignUploadResponse> {
    if (auth.role === "studio_anon") {
      throw new Error(
        "Permission denied: presign upload requires studio_artist+",
      );
    }
    const safeName = req.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    return {
      uploadUrl: `https://mock-r2.local/upload/${req.assetId}/${safeName}`,
      objectKey: `assets/${req.assetId}/${safeName}`,
      expiresInSeconds: 300,
      requiredHeaders: {
        "Content-Type": req.contentType,
      },
    };
  }

  async attachAssetMedia(
    assetId: string,
    r2ObjectKey: string,
    mimeType: string,
    byteSize: number,
    checksumSha256: string,
    auth: AuthSessionContext,
  ): Promise<Asset> {
    const existing = this.entities.get(assetId);
    if (!existing || existing.entityKind !== "asset") {
      throw new Error(`Asset not found: ${assetId}`);
    }
    if (
      !canEditEntity({
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        entity: existing,
      })
    ) {
      throw new Error("Permission denied: cannot attach media to this asset");
    }
    const updated: Asset = {
      ...existing,
      r2ObjectKey,
      mimeType,
      byteSize,
      checksumSha256,
      updatedAt: new Date().toISOString(),
    };
    this.entities.set(assetId, updated);
    this.recordProv("attach_media", assetId, auth, {
      r2ObjectKey,
      mimeType,
      byteSize,
    });
    return structuredClone(updated);
  }

  async listSavedViews(auth: AuthSessionContext): Promise<SavedView[]> {
    return structuredClone(
      this.savedViews.filter(
        (v) =>
          v.isShared || v.ownerSub === auth.sub || auth.role === "studio_admin",
      ),
    );
  }

  async upsertSavedView(
    input: UpsertSavedViewInput,
    auth: AuthSessionContext,
  ): Promise<SavedView> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_anon cannot save views");
    }
    const now = new Date().toISOString();
    if (input.id) {
      const idx = this.savedViews.findIndex((v) => v.id === input.id);
      const existing = idx >= 0 ? this.savedViews[idx] : undefined;
      if (existing) {
        if (existing.ownerSub !== auth.sub && auth.role !== "studio_admin") {
          throw new Error(
            "Permission denied: cannot overwrite another user's saved view",
          );
        }
        const updated: SavedView = {
          ...existing,
          name: input.name,
          targetKind: input.targetKind,
          isShared: input.isShared,
          viewState: structuredClone(input.viewState),
          updatedAt: now,
        };
        this.savedViews[idx] = updated;
        return structuredClone(updated);
      }
    }

    const created: SavedView = {
      id: input.id ?? makeUuid(),
      name: input.name,
      targetKind: input.targetKind,
      ownerSub: auth.sub ?? `dev:${auth.role}`,
      isShared: input.isShared,
      viewState: structuredClone(input.viewState),
      createdAt: now,
      updatedAt: now,
    };
    this.savedViews.unshift(created);
    return structuredClone(created);
  }

  async deleteSavedView(
    id: string,
    auth: AuthSessionContext,
  ): Promise<boolean> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied");
    }
    const idx = this.savedViews.findIndex((v) => v.id === id);
    const existing = idx >= 0 ? this.savedViews[idx] : undefined;
    if (!existing) {
      return false;
    }
    if (existing.ownerSub !== auth.sub && auth.role !== "studio_admin") {
      throw new Error(
        "Permission denied: cannot delete another user's saved view",
      );
    }
    this.savedViews.splice(idx, 1);
    return true;
  }

  private recordProv(
    activityType: ProvActivity["activityType"],
    entityId: string,
    auth: AuthSessionContext,
    payload: Record<string, unknown>,
  ): void {
    const now = new Date().toISOString();
    this.provActivities.unshift({
      id: makeUuid(),
      activityType,
      entityId,
      actorId: auth.actorId,
      actorSub: auth.sub ?? `dev:${auth.role}`,
      usedEntityIds: [entityId],
      generatedEntityIds: [entityId],
      payload,
      startedAt: now,
      endedAt: now,
    });
  }
}

interface GraphqlResponse<TData> {
  data?: TData;
  errors?: Array<{ message: string }>;
}

const ENTITY_BASE_FIELDS = `
  id: rowId
  entityKind
  code
  name
  description
  status
  customAttrs
  createdBy
  createdAt
  updatedAt
  deletedAt
  archivedAt
`;

const ASSET_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  assetType
  versionLabel
  dccSoftware
  usdPath
  r2ObjectKey
  mimeType
  byteSize
  checksumSha256
  contextId
  externalLinks
`;

const TASK_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  taskType
  priority
  assigneeId
  contextId
  startAt
  deferUntil
  plannedAt
  dueAt
  estimatedHours
  actualHours
  frameRange
  sortOrder
  taskKind
  externalLinks
`;

const CONTEXT_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  contextType
  parentContextId
  frameStart
  frameEnd
  fps
  externalLinks
`;

const PARTICIPANT_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  participantType
  roleTier
  department
  isActive
`;

const CHANNEL_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  channelType
  platform
  channelUrl
  targetRegion
  ownerId
`;

function buildAuthHeaders(auth: AuthSessionContext): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (auth.accessToken) {
    headers.Authorization = `Bearer ${auth.accessToken}`;
  } else if (import.meta.env.DEV) {
    headers["x-dev-role"] = auth.role;
    if (auth.sub) {
      headers["x-dev-sub"] = auth.sub;
    }
  }
  return headers;
}

export class GraphqlRealmClient implements RealmDataClient {
  private readonly baseUrl: string;

  constructor(baseUrl = "") {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  private async execute<TData>(
    query: string,
    variables: Record<string, unknown>,
    auth: AuthSessionContext,
  ): Promise<TData> {
    const headers = buildAuthHeaders(auth);

    const res = await fetch(`${this.baseUrl}/graphql`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query, variables }),
    });

    if (!res.ok) {
      throw new Error(`GraphQL HTTP ${res.status}: ${await res.text()}`);
    }

    const payload = (await res.json()) as GraphqlResponse<TData>;
    if (payload.errors && payload.errors.length > 0) {
      throw new Error(payload.errors.map((e) => e.message).join("; "));
    }
    if (!payload.data) {
      throw new Error("GraphQL response missing data");
    }
    return payload.data;
  }

  async listEntities(
    kind: EntityKind,
    auth: AuthSessionContext,
  ): Promise<RealmEntity[]> {
    switch (kind) {
      case "asset": {
        const data = await this.execute<{ v1AssetsList: Asset[] }>(
          `query ListAssets { v1AssetsList { ${ASSET_FIELDS} } }`,
          {},
          auth,
        );
        return data.v1AssetsList;
      }
      case "task": {
        const data = await this.execute<{ v1TasksList: Task[] }>(
          `query ListTasks { v1TasksList { ${TASK_FIELDS} } }`,
          {},
          auth,
        );
        return data.v1TasksList;
      }
      case "context": {
        const data = await this.execute<{ v1ContextsList: Context[] }>(
          `query ListContexts { v1ContextsList { ${CONTEXT_FIELDS} } }`,
          {},
          auth,
        );
        return data.v1ContextsList;
      }
      case "participant": {
        const data = await this.execute<{ v1ParticipantsList: Participant[] }>(
          `query ListParticipants { v1ParticipantsList { ${PARTICIPANT_FIELDS} } }`,
          {},
          auth,
        );
        return data.v1ParticipantsList;
      }
      case "distribution_channel": {
        const data = await this.execute<{
          v1DistributionChannelsList: DistributionChannel[];
        }>(
          `query ListChannels { v1DistributionChannelsList { ${CHANNEL_FIELDS} } }`,
          {},
          auth,
        );
        return data.v1DistributionChannelsList;
      }
    }
  }

  async listAllEntities(auth: AuthSessionContext): Promise<RealmEntity[]> {
    const [assets, tasks, contexts, participants, channels] = await Promise.all(
      [
        this.listEntities("asset", auth),
        this.listEntities("task", auth),
        this.listEntities("context", auth),
        this.listEntities("participant", auth),
        this.listEntities("distribution_channel", auth),
      ],
    );
    return [...assets, ...tasks, ...contexts, ...participants, ...channels];
  }

  async getEntityById(
    id: string,
    auth: AuthSessionContext,
  ): Promise<RealmEntity | null> {
    const all = await this.listAllEntities(auth);
    return all.find((e) => e.id === id) ?? null;
  }

  async createAsset(
    input: CreateAssetInput,
    auth: AuthSessionContext,
  ): Promise<Asset> {
    const data = await this.execute<{
      createAsset: { result: Asset };
    }>(
      `mutation CreateAsset($input: CreateAssetInput!) {
        createAsset(input: $input) {
          result { ${ASSET_FIELDS} }
        }
      }`,
      {
        input: {
          pCode: input.code,
          pName: input.name,
          pAssetType: input.assetType,
          pDescription: input.description ?? "",
          pDccSoftware: input.dccSoftware ?? null,
          pUsdPath: input.usdPath ?? null,
          pContextId: input.contextId ?? null,
          pCustomAttrs: input.customAttrs ?? {},
        },
      },
      auth,
    );
    return data.createAsset.result;
  }

  async createTask(
    input: CreateTaskInput,
    auth: AuthSessionContext,
  ): Promise<Task> {
    const data = await this.execute<{
      createTask: { result: Task };
    }>(
      `mutation CreateTask($input: CreateTaskInput!) {
        createTask(input: $input) {
          result { ${TASK_FIELDS} }
        }
      }`,
      {
        input: {
          pCode: input.code,
          pName: input.name,
          pTaskType: input.taskType,
          pPriority: input.priority ?? "none",
          pAssigneeId: input.assigneeId ?? null,
          pContextId: input.contextId ?? null,
          pStartAt: input.startAt ?? null,
          pDueAt: input.dueAt ?? null,
          pEstimatedHours: input.estimatedHours ?? null,
          pFrameRange: input.frameRange ?? null,
          pCustomAttrs: input.customAttrs ?? {},
          pParentTaskId: input.parentTaskId ?? null,
          pDeferUntil: input.deferUntil ?? null,
          pPlannedAt: input.plannedAt ?? null,
          pTaskKind: input.taskKind ?? "task",
        },
      },
      auth,
    );
    return data.createTask.result;
  }

  async createContext(
    input: CreateContextInput,
    auth: AuthSessionContext,
  ): Promise<Context> {
    const data = await this.execute<{
      createContext: { result: Context };
    }>(
      `mutation CreateContext($input: CreateContextInput!) {
        createContext(input: $input) {
          result { ${CONTEXT_FIELDS} }
        }
      }`,
      {
        input: {
          pCode: input.code,
          pName: input.name,
          pContextType: input.contextType,
          pParentContextId: input.parentContextId ?? null,
          pFrameStart: input.frameStart ?? null,
          pFrameEnd: input.frameEnd ?? null,
          pFps: input.fps ?? null,
          pCustomAttrs: input.customAttrs ?? {},
        },
      },
      auth,
    );
    return data.createContext.result;
  }

  async createDistributionChannel(
    input: CreateChannelInput,
    auth: AuthSessionContext,
  ): Promise<DistributionChannel> {
    const data = await this.execute<{
      createDistributionChannel: { v1DistributionChannel: DistributionChannel };
    }>(
      `mutation CreateDistributionChannel($input: CreateDistributionChannelInput!) {
        createDistributionChannel(input: $input) {
          v1DistributionChannel { ${CHANNEL_FIELDS} }
        }
      }`,
      {
        input: {
          pCode: input.code,
          pName: input.name,
          pChannelType: input.channelType,
          pPlatform: input.platform,
          pChannelUrl: input.channelUrl ?? null,
          pTargetRegion: input.targetRegion ?? null,
          pOwnerId: input.ownerId ?? null,
          pCustomAttrs: input.customAttrs ?? {},
        },
      },
      auth,
    );
    return data.createDistributionChannel.v1DistributionChannel;
  }

  async updateEntity(
    input: UpdateEntityInput,
    auth: AuthSessionContext,
  ): Promise<RealmEntity> {
    switch (input.entityKind) {
      case "asset": {
        const data = await this.execute<{ updateAsset: { result: Asset } }>(
          `mutation UpdateAsset($input: UpdateAssetInput!) {
            updateAsset(input: $input) { result { ${ASSET_FIELDS} } }
          }`,
          {
            input: {
              pId: input.id,
              pName: input.name ?? null,
              pDescription: input.description ?? null,
              pDccSoftware: input.dccSoftware ?? null,
              pUsdPath: input.usdPath ?? null,
              pContextId: input.contextId ?? null,
              pCustomAttrs: input.customAttrs ?? null,
            },
          },
          auth,
        );
        return data.updateAsset.result;
      }
      case "task": {
        const data = await this.execute<{ updateTask: { result: Task } }>(
          `mutation UpdateTask($input: UpdateTaskInput!) {
            updateTask(input: $input) { result { ${TASK_FIELDS} } }
          }`,
          {
            input: {
              pId: input.id,
              pName: input.name ?? null,
              pDescription: input.description ?? null,
              pPriority: input.priority ?? null,
              pAssigneeId: input.assigneeId ?? null,
              pStartAt: input.startAt ?? null,
              pDueAt: input.dueAt ?? null,
              pEstimatedHours: input.estimatedHours ?? null,
              pActualHours: input.actualHours ?? null,
              pFrameRange: input.frameRange ?? null,
              pCustomAttrs: input.customAttrs ?? null,
              pDeferUntil: input.deferUntil ?? null,
              pPlannedAt: input.plannedAt ?? null,
              pTaskKind: input.taskKind ?? null,
              pTaskType: input.taskType ?? null,
              pClearDeferUntil: input.clearDeferUntil ?? false,
              pClearPlannedAt: input.clearPlannedAt ?? false,
              pClearDueAt: input.clearDueAt ?? false,
              pClearEstimatedHours: input.clearEstimatedHours ?? false,
            },
          },
          auth,
        );
        return data.updateTask.result;
      }
      case "context": {
        const data = await this.execute<{
          updateContext: { result: Context };
        }>(
          `mutation UpdateContext($input: UpdateContextInput!) {
            updateContext(input: $input) { result { ${CONTEXT_FIELDS} } }
          }`,
          {
            input: {
              pId: input.id,
              pName: input.name ?? null,
              pDescription: input.description ?? null,
              pParentContextId: input.parentContextId ?? null,
              pFrameStart: input.frameStart ?? null,
              pFrameEnd: input.frameEnd ?? null,
              pFps: input.fps ?? null,
              pCustomAttrs: input.customAttrs ?? null,
            },
          },
          auth,
        );
        return data.updateContext.result;
      }
      case "distribution_channel": {
        const data = await this.execute<{
          updateDistributionChannel: {
            v1DistributionChannel: DistributionChannel;
          };
        }>(
          `mutation UpdateChannel($input: UpdateDistributionChannelInput!) {
            updateDistributionChannel(input: $input) {
              v1DistributionChannel { ${CHANNEL_FIELDS} }
            }
          }`,
          {
            input: {
              pId: input.id,
              pName: input.name ?? null,
              pDescription: input.description ?? null,
              pPlatform: input.platform ?? null,
              pChannelUrl: input.channelUrl ?? null,
              pTargetRegion: input.targetRegion ?? null,
              pOwnerId: input.ownerId ?? null,
              pCustomAttrs: input.customAttrs ?? null,
            },
          },
          auth,
        );
        return data.updateDistributionChannel.v1DistributionChannel;
      }
      case "participant": {
        throw new Error("Participant updates use upsertParticipant admin RPC");
      }
    }
  }

  async moveTask(
    taskId: string,
    newParentTaskId: string | null,
    sortOrder: number | null,
    auth: AuthSessionContext,
  ): Promise<Task> {
    const data = await this.execute<{ moveTask: { result: Task } }>(
      `mutation MoveTask($input: MoveTaskInput!) {
        moveTask(input: $input) {
          result { ${TASK_FIELDS} }
        }
      }`,
      {
        input: {
          pTaskId: taskId,
          pNewParentTaskId: newParentTaskId,
          pSortOrder: sortOrder,
        },
      },
      auth,
    );
    return data.moveTask.result;
  }

  async transitionEntityStatus(
    entityId: string,
    toStatus: string,
    reason: string,
    auth: AuthSessionContext,
  ): Promise<RealmEntity> {
    await this.execute<{
      transitionEntityStatus: { result: { id: string } };
    }>(
      `mutation TransitionStatus($input: TransitionEntityStatusInput!) {
        transitionEntityStatus(input: $input) {
          result { id: rowId status updatedAt }
        }
      }`,
      {
        input: {
          pEntityId: entityId,
          pToStatus: toStatus,
          pReason: reason,
        },
      },
      auth,
    );
    const refreshed = await this.getEntityById(entityId, auth);
    if (!refreshed) {
      throw new Error(`Entity not found after status transition: ${entityId}`);
    }
    return refreshed;
  }

  async setEntityArchived(
    entityId: string,
    archived: boolean,
    auth: AuthSessionContext,
  ): Promise<RealmEntity> {
    await this.execute<{
      setEntityArchived: { result: { id: string; archivedAt: string | null } };
    }>(
      `mutation SetEntityArchived($input: SetEntityArchivedInput!) {
        setEntityArchived(input: $input) {
          result { id: rowId archivedAt }
        }
      }`,
      {
        input: {
          pEntityId: entityId,
          pArchived: archived,
        },
      },
      auth,
    );
    const refreshed = await this.getEntityById(entityId, auth);
    if (!refreshed) {
      throw new Error(`Entity not found after archive toggle: ${entityId}`);
    }
    return refreshed;
  }

  async setEntityExternalLinks(
    entityId: string,
    links: readonly EntityExternalLink[],
    auth: AuthSessionContext,
  ): Promise<RealmEntity> {
    await this.execute<{
      setEntityExternalLinks: {
        result: { id: string; externalLinks: EntityExternalLink[] };
      };
    }>(
      `mutation SetEntityExternalLinks($input: SetEntityExternalLinksInput!) {
        setEntityExternalLinks(input: $input) {
          result { id: rowId externalLinks }
        }
      }`,
      {
        input: {
          pEntityId: entityId,
          pLinks: links,
        },
      },
      auth,
    );
    const refreshed = await this.getEntityById(entityId, auth);
    if (!refreshed) {
      throw new Error(
        `Entity not found after external links update: ${entityId}`,
      );
    }
    return refreshed;
  }

  async deleteEntity(
    entityId: string,
    auth: AuthSessionContext,
  ): Promise<boolean> {
    const data = await this.execute<{
      softDeleteEntity: { result: boolean };
    }>(
      `mutation SoftDeleteEntity($input: SoftDeleteEntityInput!) {
        softDeleteEntity(input: $input) {
          result
        }
      }`,
      {
        input: {
          pEntityId: entityId,
        },
      },
      auth,
    );
    return data.softDeleteEntity.result;
  }

  async listRelationships(auth: AuthSessionContext): Promise<Relationship[]> {
    const data = await this.execute<{ v1RelationshipsList: Relationship[] }>(
      `query ListRelationships {
        v1RelationshipsList {
          id: rowId sourceId targetId relationshipType metadata createdBy createdAt
        }
      }`,
      {},
      auth,
    );
    return data.v1RelationshipsList;
  }

  async linkEntities(
    sourceId: string,
    targetId: string,
    relationshipType: RelationshipType,
    auth: AuthSessionContext,
  ): Promise<Relationship> {
    const data = await this.execute<{
      linkEntities: { result: Relationship };
    }>(
      `mutation LinkEntities($input: LinkEntitiesInput!) {
        linkEntities(input: $input) {
          result {
            id: rowId sourceId targetId relationshipType metadata createdBy createdAt
          }
        }
      }`,
      {
        input: {
          pSourceId: sourceId,
          pTargetId: targetId,
          pRelationshipType: relationshipType,
          pMetadata: {},
        },
      },
      auth,
    );
    return data.linkEntities.result;
  }

  async unlinkEntities(
    relationshipId: string,
    auth: AuthSessionContext,
  ): Promise<boolean> {
    const data = await this.execute<{ unlinkEntities: { result: boolean } }>(
      `mutation UnlinkEntities($input: UnlinkEntitiesInput!) {
        unlinkEntities(input: $input) { result }
      }`,
      { input: { pRelationshipId: relationshipId } },
      auth,
    );
    return data.unlinkEntities.result;
  }

  async getEntityNeighborhood(
    rootId: string,
    maxHops: number,
    relationshipTypes: RelationshipType[] | null,
    auth: AuthSessionContext,
  ): Promise<NeighborhoodGraph> {
    const data = await this.execute<{
      getEntityNeighborhoodList: Array<{
        nodeId: string;
        entityKind: EntityKind;
        code: string;
        name: string;
        status: string;
        hop: number;
        edgeId: string | null;
        sourceId: string | null;
        targetId: string | null;
        relationshipType: RelationshipType | null;
      }>;
    }>(
      `query GetNeighborhood($rootId: UUID!, $maxHops: Int, $types: [String!]) {
        getEntityNeighborhoodList(
          pRootId: $rootId
          pMaxHops: $maxHops
          pRelationshipTypes: $types
        ) {
          nodeId entityKind code name status hop edgeId sourceId targetId relationshipType
        }
      }`,
      {
        rootId,
        maxHops,
        types:
          relationshipTypes && relationshipTypes.length > 0
            ? relationshipTypes
            : null,
      },
      auth,
    );

    const nodeMap = new Map<string, NeighborhoodGraph["nodes"][number]>();
    const edgeMap = new Map<string, NeighborhoodGraph["edges"][number]>();
    for (const row of data.getEntityNeighborhoodList) {
      if (!nodeMap.has(row.nodeId)) {
        nodeMap.set(row.nodeId, {
          id: row.nodeId,
          entityKind: row.entityKind,
          code: row.code,
          name: row.name,
          status: row.status,
          hop: row.hop,
        });
      }
      if (row.edgeId && row.sourceId && row.targetId && row.relationshipType) {
        edgeMap.set(row.edgeId, {
          id: row.edgeId,
          sourceId: row.sourceId,
          targetId: row.targetId,
          relationshipType: row.relationshipType,
        });
      }
    }

    return {
      rootId,
      nodes: Array.from(nodeMap.values()),
      edges: Array.from(edgeMap.values()),
    };
  }

  async listProvActivities(
    entityId: string,
    auth: AuthSessionContext,
  ): Promise<ProvActivity[]> {
    const data = await this.execute<{ v1ProvActivitiesList: ProvActivity[] }>(
      `query ListProv($entityId: UUID!) {
        v1ProvActivitiesList(condition: { entityId: $entityId }) {
          id: rowId activityType entityId actorId actorSub usedEntityIds generatedEntityIds payload startedAt endedAt
        }
      }`,
      { entityId },
      auth,
    );
    return data.v1ProvActivitiesList;
  }

  async listStatusTransitions(
    auth: AuthSessionContext,
  ): Promise<ProvActivity[]> {
    const data = await this.execute<{ v1ProvActivitiesList: ProvActivity[] }>(
      `query ListStatusTransitions {
        v1ProvActivitiesList(condition: { activityType: "status_transition" }) {
          id: rowId activityType entityId actorId actorSub usedEntityIds generatedEntityIds payload startedAt endedAt
        }
      }`,
      {},
      auth,
    );
    return data.v1ProvActivitiesList;
  }

  async presignUpload(
    req: PresignUploadRequest,
    auth: AuthSessionContext,
  ): Promise<PresignUploadResponse> {
    const headers = buildAuthHeaders(auth);
    const res = await fetch(`${this.baseUrl}/ext/presign-upload`, {
      method: "POST",
      headers,
      body: JSON.stringify(req),
    });
    if (!res.ok) {
      throw new Error(
        `Presign upload failed (${res.status}): ${await res.text()}`,
      );
    }
    return (await res.json()) as PresignUploadResponse;
  }

  async attachAssetMedia(
    assetId: string,
    r2ObjectKey: string,
    mimeType: string,
    byteSize: number,
    checksumSha256: string,
    auth: AuthSessionContext,
  ): Promise<Asset> {
    const data = await this.execute<{ attachAssetMedia: { v1Asset: Asset } }>(
      `mutation AttachMedia($input: AttachAssetMediaInput!) {
        attachAssetMedia(input: $input) { v1Asset { ${ASSET_FIELDS} } }
      }`,
      {
        input: {
          pAssetId: assetId,
          pR2ObjectKey: r2ObjectKey,
          pMimeType: mimeType,
          pByteSize: String(byteSize),
          pChecksumSha256: checksumSha256,
        },
      },
      auth,
    );
    return data.attachAssetMedia.v1Asset;
  }

  async listSavedViews(auth: AuthSessionContext): Promise<SavedView[]> {
    const data = await this.execute<{ v1SavedViewsList: SavedView[] }>(
      `query ListSavedViews {
        v1SavedViewsList {
          id: rowId name targetKind ownerSub isShared viewState createdAt updatedAt
        }
      }`,
      {},
      auth,
    );
    return data.v1SavedViewsList;
  }

  async upsertSavedView(
    input: UpsertSavedViewInput,
    auth: AuthSessionContext,
  ): Promise<SavedView> {
    const data = await this.execute<{
      upsertSavedView: { v1SavedView: SavedView };
    }>(
      `mutation UpsertSavedView($input: UpsertSavedViewInput!) {
        upsertSavedView(input: $input) {
          v1SavedView {
            id: rowId name targetKind ownerSub isShared viewState createdAt updatedAt
          }
        }
      }`,
      {
        input: {
          pId: input.id ?? null,
          pName: input.name,
          pTargetKind: input.targetKind,
          pIsShared: input.isShared,
          pViewState: input.viewState,
        },
      },
      auth,
    );
    return data.upsertSavedView.v1SavedView;
  }

  async deleteSavedView(
    id: string,
    auth: AuthSessionContext,
  ): Promise<boolean> {
    const data = await this.execute<{ deleteSavedView: { boolean: boolean } }>(
      `mutation DeleteSavedView($input: DeleteSavedViewInput!) {
        deleteSavedView(input: $input) { boolean }
      }`,
      { input: { pId: id } },
      auth,
    );
    return data.deleteSavedView.boolean;
  }
}
