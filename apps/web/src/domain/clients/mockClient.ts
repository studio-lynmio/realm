import omcAssetSchema from "../../../../../ontology/generated/json-schema/omc-asset.schema.json";
import omcDigitalDocumentSchema from "../../../../../ontology/generated/json-schema/omc-digital-document.schema.json";
import omcMediaCreationContextSchema from "../../../../../ontology/generated/json-schema/omc-media-creation-context.schema.json";
import omcParticipantSchema from "../../../../../ontology/generated/json-schema/omc-participant.schema.json";
import omcTaskSchema from "../../../../../ontology/generated/json-schema/omc-task.schema.json";
import omdDistributionChannelSchema from "../../../../../ontology/generated/json-schema/omd-distribution-channel.schema.json";
import provActivitySchema from "../../../../../ontology/generated/json-schema/prov-activity.schema.json";
import skosConceptsJson from "../../../../../ontology/generated/skos-concepts.json";
import { validateCustomAttrs } from "../customAttrsSchemas";
import { isDescendantDoc } from "../docTree";
import {
  ALL_FIXTURE_ENTITIES,
  FIXTURE_PROV_ACTIVITIES,
  FIXTURE_RELATIONSHIPS,
  FIXTURE_SAVED_VIEWS,
} from "../fixtures";
import {
  canEditEntity,
  canTransitionStatus,
  DEFAULT_HUMAN_TRANSITION_RULES,
  evaluateAvailableTaskOperations,
} from "../stateMachine";
import {
  fromSkosConceptIri,
  fromTaskTypeIri,
  toServiceTaskImplementationIri,
  toTaskFunctionalClassIri,
  toTaskStatusIri,
  toTaskTypeIri,
} from "../taskTaxonomy";
import {
  type Asset,
  type Context,
  type DistributionChannel,
  type DocumentEntity,
  type EntityExternalLink,
  type EntityKind,
  getEntitySubtype,
  type LensDefinition,
  type NeighborhoodGraph,
  type Participant,
  type PresignUploadRequest,
  type PresignUploadResponse,
  type ProvActivity,
  type PurgeEntityResult,
  type RealmEntity,
  type Relationship,
  type RelationshipType,
  type RestoreEntityResult,
  type SavedView,
  type SavedViewConfig,
  type ServiceConnectorType,
  type SkosConcept,
  type SoftDeleteBatchResult,
  type Task,
  type TaskFunctionalClass,
  type TaskOperationPayload,
  type TaskStatus,
  type TaskStructuralClass,
  type TaskTransitionRule,
  type TrashEntityItem,
  type ValidationSchemaRecord,
  type ViewConfigRecord,
} from "../types";
import type {
  AuthSessionContext,
  CreateAssetInput,
  CreateChannelInput,
  CreateContextInput,
  CreateDocumentInput,
  CreateTaskInput,
  RealmDataClient,
  UpdateDocumentContentInput,
  UpdateEntityInput,
  UpsertSavedViewInput,
} from "./types";

export function makeUuid(): string {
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
  private viewConfigs: Map<string, ViewConfigRecord>;
  private userPreferencesBySub: Map<string, Record<string, unknown>>;

  constructor() {
    this.entities = new Map(
      ALL_FIXTURE_ENTITIES.map((e) => [e.id, structuredClone(e)]),
    );
    this.relationships = structuredClone(FIXTURE_RELATIONSHIPS);
    this.provActivities = structuredClone(FIXTURE_PROV_ACTIVITIES);
    this.savedViews = structuredClone(FIXTURE_SAVED_VIEWS);
    this.viewConfigs = new Map();
    this.userPreferencesBySub = new Map();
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

  async listLensDefinitions(
    _auth: AuthSessionContext,
  ): Promise<LensDefinition[]> {
    return [
      {
        lensKey: "creative_development",
        displayName: "Creative Development",
        groupKind: "core",
        anchorOmcClass: "omc:NarrativeContext",
        contextTypes: ["narrative_arc", "narrative_scene"],
        sortOrder: 10,
        isEnabled: true,
      },
      {
        lensKey: "asset_creation",
        displayName: "Asset Creation",
        groupKind: "core",
        anchorOmcClass: "omc:Asset",
        contextTypes: [],
        sortOrder: 20,
        isEnabled: true,
      },
      {
        lensKey: "shot_creation",
        displayName: "Shot Creation",
        groupKind: "core",
        anchorOmcClass: "omc:ProductionSceneContext",
        contextTypes: ["sequence", "shot", "virtual_stage"],
        sortOrder: 30,
        isEnabled: true,
      },
      {
        lensKey: "post_production",
        displayName: "Post Production",
        groupKind: "core",
        anchorOmcClass: "omc:EditorialSequenceContext",
        contextTypes: ["editorial_sequence", "reel"],
        sortOrder: 40,
        isEnabled: true,
      },
      {
        lensKey: "rnd",
        displayName: "R&D",
        groupKind: "core",
        anchorOmcClass: "omc:Software",
        contextTypes: [],
        sortOrder: 50,
        isEnabled: true,
      },
      {
        lensKey: "infra:web_ops",
        displayName: "Web Ops",
        groupKind: "extensible",
        anchorOmcClass: "lynmio:WebProperty",
        contextTypes: ["web_property"],
        sortOrder: 100,
        isEnabled: true,
      },
      {
        lensKey: "infra:cluster_ops",
        displayName: "Cluster Ops",
        groupKind: "extensible",
        anchorOmcClass: "lynmio:ComputeCluster",
        contextTypes: ["compute_cluster"],
        sortOrder: 110,
        isEnabled: true,
      },
      {
        lensKey: "infra:studio_ops",
        displayName: "Studio Ops",
        groupKind: "extensible",
        anchorOmcClass: "lynmio:StudioOpsSystem",
        contextTypes: ["studio_ops_system"],
        sortOrder: 120,
        isEnabled: true,
      },
    ];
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
      lensKeys: input.lensKeys,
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
    const structuralClass: TaskStructuralClass = input.hasTaskType
      ? fromTaskTypeIri(input.hasTaskType)
      : (input.taskStructuralClass ?? "abstract_task");

    const functionalClass: TaskFunctionalClass =
      (input.hasTaskFunctionalClass
        ? (fromSkosConceptIri(
            input.hasTaskFunctionalClass,
          ) as TaskFunctionalClass)
        : undefined) ??
      input.taskFunctionalClass ??
      "modeling";

    const connectorType: ServiceConnectorType | null =
      structuralClass === "service_task"
        ? ((input.hasServiceTaskImplementation
            ? (fromSkosConceptIri(
                input.hasServiceTaskImplementation,
              ) as ServiceConnectorType)
            : undefined) ??
          input.serviceConnectorType ??
          null)
        : null;

    const errs = validateCustomAttrs("task", functionalClass, customAttrs);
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
    const isDeferredFuture =
      input.deferUntil != null &&
      new Date(input.deferUntil).getTime() > Date.now();
    const status: TaskStatus = input.hasTaskStatus
      ? (fromSkosConceptIri(input.hasTaskStatus).replace(
          /^task_status_/,
          "",
        ) as TaskStatus)
      : isDeferredFuture
        ? "created"
        : input.assigneeId
          ? "reserved"
          : "ready";
    const created: Task = {
      id: makeUuid(),
      entityKind: "task",
      code: input.code,
      name: input.name,
      description: "",
      status,
      taskFunctionalClass: functionalClass,
      taskStructuralClass: structuralClass,
      serviceConnectorType: connectorType,
      hasTaskType: input.hasTaskType ?? toTaskTypeIri(structuralClass),
      hasTaskStatus: input.hasTaskStatus ?? toTaskStatusIri(status),
      hasTaskFunctionalClass:
        input.hasTaskFunctionalClass ??
        toTaskFunctionalClassIri(functionalClass),
      hasServiceTaskImplementation:
        input.hasServiceTaskImplementation ??
        toServiceTaskImplementationIri(connectorType),
      extraProperties: input.extraProperties ?? {},
      customData: input.customData ?? {},
      priority: input.priority ?? "none",
      assigneeId: input.assigneeId ?? null,
      contextId: input.contextId ?? null,
      startAt: input.startAt ?? null,
      deferUntil: input.deferUntil ?? null,
      plannedAt: input.plannedAt ?? null,
      dueAt: input.dueAt ?? null,
      completedAt: null,
      estimatedHours: input.estimatedHours ?? null,
      actualHours: null,
      frameRange: input.frameRange ?? null,
      sortOrder: 1000,
      isSkipable: input.isSkipable ?? false,
      suspendUntil: null,
      outputData: null,
      faultName: null,
      faultData: null,
      customAttrs,
      lensKeys: input.lensKeys,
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
    const existingContexts = Array.from(this.entities.values()).filter(
      (e): e is Context => e.entityKind === "context" && !e.deletedAt,
    );
    const maxSortOrder = existingContexts.reduce(
      (max, c) => Math.max(max, c.sortOrder ?? 1000),
      0,
    );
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
      sortOrder: maxSortOrder + 1000,
      customAttrs,
      lensKeys: input.lensKeys,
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
      const newFunctional = input.hasTaskFunctionalClass
        ? (fromSkosConceptIri(
            input.hasTaskFunctionalClass,
          ) as TaskFunctionalClass)
        : input.taskFunctionalClass;
      if (newFunctional !== undefined) {
        updated.taskFunctionalClass = newFunctional;
        updated.hasTaskFunctionalClass =
          input.hasTaskFunctionalClass ??
          toTaskFunctionalClassIri(newFunctional);
      }
      const rawStructural = input.hasTaskType
        ? fromTaskTypeIri(input.hasTaskType)
        : input.taskStructuralClass;
      if (rawStructural !== undefined) {
        const newStructural: TaskStructuralClass =
          (rawStructural as string) === "task"
            ? "abstract_task"
            : (rawStructural as TaskStructuralClass);
        updated.taskStructuralClass = newStructural;
        updated.hasTaskType = input.hasTaskType ?? toTaskTypeIri(newStructural);
        if (newStructural !== "service_task") {
          updated.serviceConnectorType = null;
          updated.hasServiceTaskImplementation = null;
        }
      }
      if (input.clearServiceConnectorType) {
        updated.serviceConnectorType = null;
        updated.hasServiceTaskImplementation = null;
      } else if (
        input.serviceConnectorType !== undefined ||
        input.hasServiceTaskImplementation !== undefined
      ) {
        if (updated.taskStructuralClass === "service_task") {
          const nextConnector = input.hasServiceTaskImplementation
            ? (fromSkosConceptIri(
                input.hasServiceTaskImplementation,
              ) as ServiceConnectorType)
            : (input.serviceConnectorType ?? null);
          updated.serviceConnectorType = nextConnector;
          updated.hasServiceTaskImplementation =
            input.hasServiceTaskImplementation ??
            toServiceTaskImplementationIri(nextConnector);
        }
      }
      if (input.priority !== undefined) updated.priority = input.priority;
      if (input.assigneeId !== undefined) updated.assigneeId = input.assigneeId;
      if (input.contextId !== undefined) updated.contextId = input.contextId;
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
      if (input.isSkipable !== undefined) {
        updated.isSkipable = input.isSkipable;
      }
      if (input.actualHours !== undefined)
        updated.actualHours = input.actualHours;
      if (input.frameRange !== undefined) updated.frameRange = input.frameRange;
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

    const changes: Record<string, Record<string, unknown>> = {};
    if (updated.name !== existing.name) {
      changes.name = { from: existing.name, to: updated.name };
    }
    if (updated.description !== existing.description) {
      changes.description = {
        from: existing.description,
        to: updated.description,
      };
    }
    if (updated.entityKind === "task" && existing.entityKind === "task") {
      if (updated.priority !== existing.priority) {
        changes.priority = { from: existing.priority, to: updated.priority };
      }
      if (updated.taskFunctionalClass !== existing.taskFunctionalClass) {
        changes.task_functional_class = {
          from: existing.taskFunctionalClass,
          to: updated.taskFunctionalClass,
        };
      }
      if (updated.taskStructuralClass !== existing.taskStructuralClass) {
        changes.task_structural_class = {
          from: existing.taskStructuralClass,
          to: updated.taskStructuralClass,
        };
      }
      if (updated.serviceConnectorType !== existing.serviceConnectorType) {
        changes.service_connector_type = {
          from: existing.serviceConnectorType,
          to: updated.serviceConnectorType,
        };
      }
      if ((updated.deferUntil ?? null) !== (existing.deferUntil ?? null)) {
        changes.defer_until = {
          from: existing.deferUntil ?? null,
          to: updated.deferUntil ?? null,
        };
      }
      if ((updated.plannedAt ?? null) !== (existing.plannedAt ?? null)) {
        changes.planned_at = {
          from: existing.plannedAt ?? null,
          to: updated.plannedAt ?? null,
        };
      }
      if ((updated.dueAt ?? null) !== (existing.dueAt ?? null)) {
        changes.due_at = {
          from: existing.dueAt ?? null,
          to: updated.dueAt ?? null,
        };
      }
      if (
        (updated.estimatedHours ?? null) !== (existing.estimatedHours ?? null)
      ) {
        changes.estimated_hours = {
          from: existing.estimatedHours ?? null,
          to: updated.estimatedHours ?? null,
        };
      }
      if ((updated.contextId ?? null) !== (existing.contextId ?? null)) {
        const fromId = existing.contextId ?? null;
        const toId = updated.contextId ?? null;
        changes.context_id = {
          from: fromId,
          to: toId,
          from_name: fromId ? (this.entities.get(fromId)?.name ?? null) : null,
          to_name: toId ? (this.entities.get(toId)?.name ?? null) : null,
        };
      }
    } else if (
      updated.entityKind === "asset" &&
      existing.entityKind === "asset"
    ) {
      if ((updated.dccSoftware ?? null) !== (existing.dccSoftware ?? null)) {
        changes.dcc_software = {
          from: existing.dccSoftware ?? null,
          to: updated.dccSoftware ?? null,
        };
      }
      if ((updated.usdPath ?? null) !== (existing.usdPath ?? null)) {
        changes.usd_path = {
          from: existing.usdPath ?? null,
          to: updated.usdPath ?? null,
        };
      }
      if ((updated.contextId ?? null) !== (existing.contextId ?? null)) {
        const fromId = existing.contextId ?? null;
        const toId = updated.contextId ?? null;
        changes.context_id = {
          from: fromId,
          to: toId,
          from_name: fromId ? (this.entities.get(fromId)?.name ?? null) : null,
          to_name: toId ? (this.entities.get(toId)?.name ?? null) : null,
        };
      }
    } else if (
      updated.entityKind === "context" &&
      existing.entityKind === "context"
    ) {
      if (
        (updated.parentContextId ?? null) !== (existing.parentContextId ?? null)
      ) {
        const fromId = existing.parentContextId ?? null;
        const toId = updated.parentContextId ?? null;
        changes.parent_context_id = {
          from: fromId,
          to: toId,
          from_name: fromId ? (this.entities.get(fromId)?.name ?? null) : null,
          to_name: toId ? (this.entities.get(toId)?.name ?? null) : null,
        };
      }
      if ((updated.frameStart ?? null) !== (existing.frameStart ?? null)) {
        changes.frame_start = {
          from: existing.frameStart ?? null,
          to: updated.frameStart ?? null,
        };
      }
      if ((updated.frameEnd ?? null) !== (existing.frameEnd ?? null)) {
        changes.frame_end = {
          from: existing.frameEnd ?? null,
          to: updated.frameEnd ?? null,
        };
      }
      if ((updated.fps ?? null) !== (existing.fps ?? null)) {
        changes.fps = {
          from: existing.fps ?? null,
          to: updated.fps ?? null,
        };
      }
    }

    if (Object.keys(changes).length > 0) {
      this.recordProv("update", updated.id, auth, {
        entity_kind: updated.entityKind,
        changes,
      });
    }
    return structuredClone(updated);
  }

  private cascadeExitSubtasks(
    parentTaskId: string,
    auth: AuthSessionContext,
    parentOperation: string,
    reason = "",
  ): void {
    const queue: string[] = [];
    for (const rel of this.relationships) {
      if (rel.relationshipType === "PART_OF" && rel.targetId === parentTaskId) {
        queue.push(rel.sourceId);
      }
    }

    const visited = new Set<string>([parentTaskId]);
    const finalStatuses = new Set([
      "completed",
      "failed",
      "error",
      "exited",
      "obsolete",
    ]);
    const now = new Date().toISOString();

    while (queue.length > 0) {
      const childId = queue.shift()!;
      if (visited.has(childId)) {
        continue;
      }
      visited.add(childId);

      const ent = this.entities.get(childId);
      if (ent && ent.entityKind === "task" && !ent.deletedAt) {
        const childTask = ent as Task;
        if (!finalStatuses.has(childTask.status)) {
          const fromStatus = childTask.status;
          const updatedChild: Task = {
            ...childTask,
            status: "exited",
            completedAt: now,
            updatedAt: now,
          };
          this.entities.set(childId, updatedChild);
          this.recordProv("status_transition", childId, auth, {
            operation: "cascade_exit",
            cascade_root_task_id: parentTaskId,
            parent_operation: parentOperation,
            fromStatus,
            toStatus: "exited",
            reason,
          });
        }
      }

      for (const rel of this.relationships) {
        if (rel.relationshipType === "PART_OF" && rel.targetId === childId) {
          if (!visited.has(rel.sourceId)) {
            queue.push(rel.sourceId);
          }
        }
      }
    }
  }

  private cascadeSuspendSubtasks(
    parentTaskId: string,
    auth: AuthSessionContext,
    until: string | null = null,
  ): void {
    const queue: string[] = [];
    for (const rel of this.relationships) {
      if (rel.relationshipType === "PART_OF" && rel.targetId === parentTaskId) {
        queue.push(rel.sourceId);
      }
    }

    const visited = new Set<string>([parentTaskId]);
    const now = new Date().toISOString();

    while (queue.length > 0) {
      const childId = queue.shift()!;
      if (visited.has(childId)) {
        continue;
      }
      visited.add(childId);

      const ent = this.entities.get(childId);
      if (ent && ent.entityKind === "task" && !ent.deletedAt) {
        const childTask = ent as Task;
        let toStatus: TaskStatus | null = null;
        if (childTask.status === "ready") {
          toStatus = "suspended_ready";
        } else if (childTask.status === "reserved") {
          toStatus = "suspended_reserved";
        } else if (childTask.status === "in_progress") {
          toStatus = "suspended_in_progress";
        }

        if (toStatus) {
          const fromStatus = childTask.status;
          const updatedChild: Task = {
            ...childTask,
            status: toStatus,
            suspendUntil: until,
            updatedAt: now,
          };
          this.entities.set(childId, updatedChild);
          this.recordProv("status_transition", childId, auth, {
            operation: "cascade_suspend",
            propagated_from: parentTaskId,
            fromStatus,
            toStatus,
            suspend_until: until,
          });
        }
      }

      for (const rel of this.relationships) {
        if (rel.relationshipType === "PART_OF" && rel.targetId === childId) {
          if (!visited.has(rel.sourceId)) {
            queue.push(rel.sourceId);
          }
        }
      }
    }
  }

  async listSkosConcepts(schemeIri?: string): Promise<SkosConcept[]> {
    const rows = (
      skosConceptsJson as Array<{
        concept_iri: string;
        scheme_iri: string;
        exact_match_iri?: string | null;
        notation: string;
        curie?: string | null;
        pref_label: string;
      }>
    ).map((r) => ({
      conceptIri: r.concept_iri,
      schemeIri: r.scheme_iri,
      exactMatchIri: r.exact_match_iri ?? null,
      notation: r.notation,
      curie: r.curie ?? null,
      prefLabel: r.pref_label,
    }));
    return schemeIri ? rows.filter((r) => r.schemeIri === schemeIri) : rows;
  }

  async listValidationSchemas(
    entityType?: string,
  ): Promise<ValidationSchemaRecord[]> {
    const contextIri = "https://lynmio.com/contexts/v1.0/realm.jsonld";
    const createdAt = "2026-01-01T00:00:00.000Z";
    const allSchemas: ValidationSchemaRecord[] = [
      {
        entityType: "omc:Asset",
        jsonldContextIri: contextIri,
        schemaJson: omcAssetSchema as Record<string, unknown>,
        isActive: true,
        createdAt,
      },
      {
        entityType: "omc:DigitalDocument",
        jsonldContextIri: contextIri,
        schemaJson: omcDigitalDocumentSchema as Record<string, unknown>,
        isActive: true,
        createdAt,
      },
      {
        entityType: "omc:MediaCreationContext",
        jsonldContextIri: contextIri,
        schemaJson: omcMediaCreationContextSchema as Record<string, unknown>,
        isActive: true,
        createdAt,
      },
      {
        entityType: "omc:Participant",
        jsonldContextIri: contextIri,
        schemaJson: omcParticipantSchema as Record<string, unknown>,
        isActive: true,
        createdAt,
      },
      {
        entityType: "omc:Task",
        jsonldContextIri: contextIri,
        schemaJson: omcTaskSchema as Record<string, unknown>,
        isActive: true,
        createdAt,
      },
      {
        entityType: "omd:DistributionChannel",
        jsonldContextIri: contextIri,
        schemaJson: omdDistributionChannelSchema as Record<string, unknown>,
        isActive: true,
        createdAt,
      },
      {
        entityType: "prov:Activity",
        jsonldContextIri: contextIri,
        schemaJson: provActivitySchema as Record<string, unknown>,
        isActive: true,
        createdAt,
      },
    ];
    return entityType
      ? allSchemas.filter((s) => s.entityType === entityType)
      : allSchemas;
  }

  async listTaskTransitionRules(
    _auth: AuthSessionContext,
  ): Promise<TaskTransitionRule[]> {
    return structuredClone([...DEFAULT_HUMAN_TRANSITION_RULES]);
  }

  async getTaskAvailableOperations(
    taskId: string,
    auth: AuthSessionContext,
  ): Promise<TaskTransitionRule[]> {
    const existing = this.entities.get(taskId);
    if (!existing || existing.entityKind !== "task" || existing.deletedAt) {
      throw new Error(`Task not found: ${taskId}`);
    }
    const task = existing as Task;
    const ops = evaluateAvailableTaskOperations(
      DEFAULT_HUMAN_TRANSITION_RULES,
      {
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        task,
        relationships: this.relationships,
      },
    );
    const opCodes = new Set<string>(ops.map((o) => o.operation));
    return structuredClone(
      DEFAULT_HUMAN_TRANSITION_RULES.filter(
        (r) => r.fromStatus === task.status && opCodes.has(r.operationCode),
      ),
    );
  }

  async executeTaskOperation(
    taskId: string,
    payload: TaskOperationPayload,
    auth: AuthSessionContext,
  ): Promise<Task> {
    if (auth.role === "studio_anon") {
      throw new Error(
        "Permission denied: studio_anon cannot execute task operations",
      );
    }
    const existing = this.entities.get(taskId);
    if (!existing || existing.entityKind !== "task" || existing.deletedAt) {
      throw new Error(`Task not found: ${taskId}`);
    }
    const task = existing as Task;
    const allowedOps = evaluateAvailableTaskOperations(
      DEFAULT_HUMAN_TRANSITION_RULES,
      {
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        task,
        relationships: this.relationships,
      },
    );
    if (!allowedOps.some((d) => d.operation === payload.operation)) {
      throw new Error(
        `Operation '${payload.operation}' is not permitted for task ${task.code} in status '${task.status}'`,
      );
    }

    const now = new Date().toISOString();
    const updatedTask = { ...task, updatedAt: now };

    switch (payload.operation) {
      case "activate": {
        updatedTask.status = "ready";
        break;
      }
      case "nominate": {
        const ids = payload.potentialOwnerIds;
        if (ids.length === 1) {
          updatedTask.status = "reserved";
          updatedTask.assigneeId = ids[0] ?? null;
        } else {
          updatedTask.status = "ready";
          updatedTask.assigneeId = null;
          for (const candidateId of ids) {
            if (
              !this.relationships.some(
                (r) =>
                  r.sourceId === taskId &&
                  r.targetId === candidateId &&
                  r.relationshipType === "POTENTIAL_OWNER",
              )
            ) {
              this.relationships.push({
                id: makeUuid(),
                sourceId: taskId,
                targetId: candidateId,
                relationshipType: "POTENTIAL_OWNER",
                metadata: {},
                createdBy: auth.sub ?? `dev:${auth.role}`,
                createdAt: now,
              });
            }
          }
        }
        break;
      }
      case "claim": {
        updatedTask.status = "reserved";
        updatedTask.assigneeId = auth.actorId;
        break;
      }
      case "start": {
        updatedTask.status = "in_progress";
        if (!updatedTask.assigneeId) {
          updatedTask.assigneeId = auth.actorId;
        }
        if (!updatedTask.startAt) {
          updatedTask.startAt = now;
        }
        break;
      }
      case "stop": {
        updatedTask.status = "reserved";
        break;
      }
      case "release": {
        updatedTask.status = "ready";
        updatedTask.assigneeId = null;
        break;
      }
      case "suspend":
      case "suspend_until": {
        if (task.status === "ready") {
          updatedTask.status = "suspended_ready";
        } else if (task.status === "reserved") {
          updatedTask.status = "suspended_reserved";
        } else if (task.status === "in_progress") {
          updatedTask.status = "suspended_in_progress";
        }
        const until =
          payload.operation === "suspend_until" ? payload.until : null;
        updatedTask.suspendUntil = until;
        this.cascadeSuspendSubtasks(taskId, auth, until);
        break;
      }
      case "resume": {
        if (task.status === "suspended_ready") {
          updatedTask.status = "ready";
        } else if (task.status === "suspended_reserved") {
          updatedTask.status = "reserved";
        } else if (task.status === "suspended_in_progress") {
          updatedTask.status = "in_progress";
        }
        updatedTask.suspendUntil = null;
        break;
      }
      case "complete": {
        updatedTask.status = "completed";
        updatedTask.completedAt = now;
        updatedTask.outputData = payload.outputData ?? null;
        this.cascadeExitSubtasks(taskId, auth, "complete");
        break;
      }
      case "fail": {
        updatedTask.status = "failed";
        updatedTask.completedAt = now;
        updatedTask.faultName = payload.faultName;
        updatedTask.faultData = payload.faultData ?? null;
        this.cascadeExitSubtasks(taskId, auth, "fail", payload.faultName);
        break;
      }
      case "skip": {
        updatedTask.status = "obsolete";
        updatedTask.completedAt = now;
        this.cascadeExitSubtasks(taskId, auth, "skip", payload.reason);
        break;
      }
      case "delegate": {
        updatedTask.status = "reserved";
        updatedTask.assigneeId = payload.actualOwnerId;
        const hasPool = this.relationships.some(
          (r) =>
            r.sourceId === taskId && r.relationshipType === "POTENTIAL_OWNER",
        );
        if (
          hasPool &&
          !this.relationships.some(
            (r) =>
              r.sourceId === taskId &&
              r.targetId === payload.actualOwnerId &&
              r.relationshipType === "POTENTIAL_OWNER",
          )
        ) {
          this.relationships.push({
            id: makeUuid(),
            sourceId: taskId,
            targetId: payload.actualOwnerId,
            relationshipType: "POTENTIAL_OWNER",
            metadata: {},
            createdBy: auth.sub ?? `dev:${auth.role}`,
            createdAt: now,
          });
        }
        break;
      }
      case "forward": {
        updatedTask.status = "ready";
        updatedTask.assigneeId = null;
        if (auth.actorId) {
          this.relationships = this.relationships.filter(
            (r) =>
              !(
                r.sourceId === taskId &&
                r.targetId === auth.actorId &&
                r.relationshipType === "POTENTIAL_OWNER"
              ),
          );
        }
        for (const candidateId of payload.potentialOwnerIds) {
          if (
            !this.relationships.some(
              (r) =>
                r.sourceId === taskId &&
                r.targetId === candidateId &&
                r.relationshipType === "POTENTIAL_OWNER",
            )
          ) {
            this.relationships.push({
              id: makeUuid(),
              sourceId: taskId,
              targetId: candidateId,
              relationshipType: "POTENTIAL_OWNER",
              metadata: {},
              createdBy: auth.sub ?? `dev:${auth.role}`,
              createdAt: now,
            });
          }
        }
        break;
      }
      case "exit": {
        updatedTask.status = "exited";
        updatedTask.completedAt = now;
        this.cascadeExitSubtasks(taskId, auth, "exit", payload.reason);
        break;
      }
      case "complete_and_request_review": {
        updatedTask.status = "completed";
        updatedTask.hasTaskStatus = toTaskStatusIri("completed");
        updatedTask.completedAt = now;
        updatedTask.outputData = payload.outputData ?? null;
        this.cascadeExitSubtasks(taskId, auth, "complete_and_request_review");
        updatedTask.hasTaskStatus = toTaskStatusIri(updatedTask.status);
        this.entities.set(taskId, updatedTask);
        this.recordProv("status_transition", taskId, auth, {
          operation: payload.operation,
          fromStatus: task.status,
          toStatus: "completed",
        });

        const round = Number(task.customAttrs?.review_round ?? 1);
        const makerId = task.assigneeId;
        const reviewTaskId = makeUuid();
        const reviewTask: Task = {
          id: reviewTaskId,
          entityKind: "task",
          code: `${task.code}-REV-${round}`,
          name: `${task.name} [Review #${round}]`,
          description: `Review round ${round} for ${task.name}`,
          status: payload.reviewerId ? "reserved" : "ready",
          taskFunctionalClass: "review",
          taskStructuralClass: "abstract_task",
          serviceConnectorType: null,
          hasTaskType: toTaskTypeIri("abstract_task"),
          hasTaskStatus: toTaskStatusIri(
            payload.reviewerId ? "reserved" : "ready",
          ),
          hasTaskFunctionalClass: toTaskFunctionalClassIri("review"),
          hasServiceTaskImplementation: null,
          priority: task.priority,
          assigneeId: payload.reviewerId ?? null,
          contextId: task.contextId,
          startAt: null,
          deferUntil: null,
          plannedAt: null,
          dueAt: null,
          completedAt: null,
          estimatedHours: null,
          actualHours: null,
          frameRange: task.frameRange,
          sortOrder: 1000,
          isSkipable: false,
          suspendUntil: null,
          outputData: null,
          faultName: null,
          faultData: null,
          customAttrs: {
            review_round: round,
            maker_id: makerId,
            source_task_id: task.id,
            original_task_type: task.taskFunctionalClass,
          },
          createdBy: auth.sub ?? `dev:${auth.role}`,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        this.entities.set(reviewTaskId, reviewTask);
        this.recordProv("create", reviewTaskId, auth, {
          code: reviewTask.code,
        });

        this.relationships.push({
          id: makeUuid(),
          sourceId: reviewTaskId,
          targetId: task.id,
          relationshipType: "DERIVED_FROM",
          metadata: {},
          createdBy: auth.sub ?? `dev:${auth.role}`,
          createdAt: now,
        });

        if (payload.excludeMaker && makerId) {
          this.relationships.push({
            id: makeUuid(),
            sourceId: reviewTaskId,
            targetId: makerId,
            relationshipType: "EXCLUDED_OWNER",
            metadata: {},
            createdBy: auth.sub ?? `dev:${auth.role}`,
            createdAt: now,
          });
        }

        return structuredClone(reviewTask);
      }
      case "approve_review":
      case "reject_review": {
        const decision =
          payload.operation === "approve_review" ? "approved" : "rejected";
        updatedTask.status = "completed";
        updatedTask.hasTaskStatus = toTaskStatusIri("completed");
        updatedTask.completedAt = now;
        updatedTask.outputData = {
          review_result: decision,
          review_comment: payload.comment ?? "",
        };
        this.cascadeExitSubtasks(taskId, auth, payload.operation);
        updatedTask.hasTaskStatus = toTaskStatusIri(updatedTask.status);
        this.entities.set(taskId, updatedTask);
        this.recordProv("status_transition", taskId, auth, {
          operation: payload.operation,
          fromStatus: task.status,
          toStatus: "completed",
        });

        if (payload.operation === "approve_review") {
          return structuredClone(updatedTask);
        }

        const round = Number(task.customAttrs?.review_round ?? 1) + 1;
        const makerId =
          (task.customAttrs?.maker_id as string | undefined) ?? null;
        const baseName = task.name.replace(/\s*\[Review #\d+\]/, "");
        const reworkTaskId = makeUuid();
        const reworkTask: Task = {
          id: reworkTaskId,
          entityKind: "task",
          code: `${task.code}-REW-${round}`,
          name: `${baseName} [Rework #${round}]`,
          description: payload.comment ?? "",
          status: makerId ? "reserved" : "ready",
          taskFunctionalClass:
            (task.customAttrs?.original_task_type as
              | TaskFunctionalClass
              | undefined) ?? task.taskFunctionalClass,
          taskStructuralClass: "abstract_task",
          serviceConnectorType: null,
          hasTaskType: toTaskTypeIri("abstract_task"),
          hasTaskStatus: toTaskStatusIri(makerId ? "reserved" : "ready"),
          hasTaskFunctionalClass: toTaskFunctionalClassIri(
            (task.customAttrs?.original_task_type as
              | TaskFunctionalClass
              | undefined) ?? task.taskFunctionalClass,
          ),
          hasServiceTaskImplementation: null,
          priority: task.priority,
          assigneeId: makerId,
          contextId: task.contextId,
          startAt: null,
          deferUntil: null,
          plannedAt: null,
          dueAt: null,
          completedAt: null,
          estimatedHours: null,
          actualHours: null,
          frameRange: task.frameRange,
          sortOrder: 1000,
          isSkipable: false,
          suspendUntil: null,
          outputData: null,
          faultName: null,
          faultData: null,
          customAttrs: {
            review_round: round,
            maker_id: makerId,
            source_task_id: task.id,
            original_task_type: task.taskFunctionalClass,
          },
          createdBy: auth.sub ?? `dev:${auth.role}`,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        this.entities.set(reworkTaskId, reworkTask);
        this.recordProv("create", reworkTaskId, auth, {
          code: reworkTask.code,
        });

        this.relationships.push({
          id: makeUuid(),
          sourceId: reworkTaskId,
          targetId: task.id,
          relationshipType: "DERIVED_FROM",
          metadata: {},
          createdBy: auth.sub ?? `dev:${auth.role}`,
          createdAt: now,
        });

        return structuredClone(reworkTask);
      }
    }

    updatedTask.hasTaskStatus = toTaskStatusIri(updatedTask.status);
    this.entities.set(taskId, updatedTask);
    this.recordProv("status_transition", taskId, auth, {
      operation: payload.operation,
      fromStatus: task.status,
      toStatus: updatedTask.status,
    });

    return structuredClone(updatedTask);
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

  async moveContext(
    contextId: string,
    newParentContextId: string | null,
    sortOrder: number | null,
    auth: AuthSessionContext,
  ): Promise<Context> {
    const existing = this.entities.get(contextId);
    if (!existing || existing.entityKind !== "context" || existing.deletedAt) {
      throw new Error(`Context ${contextId} not found`);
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
        `Permission denied: caller cannot move context ${contextId}`,
      );
    }
    if (newParentContextId) {
      if (newParentContextId === contextId) {
        throw new Error(`Cannot move context ${contextId} under itself`);
      }
      const parent = this.entities.get(newParentContextId);
      if (!parent || parent.entityKind !== "context" || parent.deletedAt) {
        throw new Error(
          `Target parent context ${newParentContextId} not found`,
        );
      }
      let cursor: string | null = newParentContextId;
      const visited = new Set<string>();
      while (cursor && !visited.has(cursor)) {
        visited.add(cursor);
        if (cursor === contextId) {
          throw new Error(
            `Cycle detected: cannot move context ${contextId} under descendant ${newParentContextId}`,
          );
        }
        const curEntity = this.entities.get(cursor);
        const rel = this.relationships.find(
          (r) => r.sourceId === cursor && r.relationshipType === "PART_OF",
        );
        cursor =
          (curEntity?.entityKind === "context"
            ? curEntity.parentContextId
            : null) ??
          rel?.targetId ??
          null;
      }
    }

    const now = new Date().toISOString();
    const updated: Context = {
      ...existing,
      parentContextId: newParentContextId,
      sortOrder: sortOrder ?? existing.sortOrder ?? 1000,
      updatedAt: now,
    };
    this.entities.set(contextId, updated);
    this.relationships = this.relationships.filter(
      (r) => !(r.sourceId === contextId && r.relationshipType === "PART_OF"),
    );
    if (newParentContextId) {
      this.relationships.push({
        id: makeUuid(),
        sourceId: contextId,
        targetId: newParentContextId,
        relationshipType: "PART_OF",
        metadata: {},
        createdBy: auth.sub ?? `dev:${auth.role}`,
        createdAt: now,
      });
    }
    this.recordProv("update", contextId, auth, {
      entity_kind: "context",
      action: "move_context",
      new_parent_context_id: newParentContextId,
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
    if (existing.entityKind === "task") {
      throw new Error("Task 状态仅可通过 WS-HumanTask 合法操作变更");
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
    const oldUrls = new Set((existing.externalLinks ?? []).map((l) => l.url));
    const newUrls = new Set(links.map((l) => l.url));
    const addedUrls = links.map((l) => l.url).filter((u) => !oldUrls.has(u));
    const removedUrls = (existing.externalLinks ?? [])
      .map((l) => l.url)
      .filter((u) => !newUrls.has(u));

    const now = new Date().toISOString();
    const updated: RealmEntity = {
      ...existing,
      externalLinks: links.map((l) => ({ ...l })),
      updatedAt: now,
    } as RealmEntity;
    this.entities.set(entityId, updated);
    if (addedUrls.length > 0 || removedUrls.length > 0) {
      this.recordProv("update", entityId, auth, {
        entity_kind: existing.entityKind,
        action: "external_links",
        external_links_count: links.length,
        added_urls: addedUrls,
        removed_urls: removedUrls,
      });
    }
    return structuredClone(updated);
  }

  async setEntityNotes(
    entityId: string,
    notes: string,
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
        `Permission denied: caller cannot update notes for ${existing.entityKind} ${entityId}`,
      );
    }
    const now = new Date().toISOString();
    const updated: RealmEntity = {
      ...existing,
      notes,
      updatedAt: now,
    } as RealmEntity;
    this.entities.set(entityId, updated);
    this.recordProv("update", entityId, auth, {
      action: "set_entity_notes",
      notes_length: notes.length,
    });
    return structuredClone(updated);
  }

  private collectDescendants(rootIds: string[]): string[] {
    const descendants = new Set<string>(rootIds);
    const queue = [...rootIds];
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) continue;

      for (const rel of this.relationships) {
        if (rel.relationshipType === "PART_OF" && rel.targetId === current) {
          if (!descendants.has(rel.sourceId)) {
            descendants.add(rel.sourceId);
            queue.push(rel.sourceId);
          }
        }
      }

      for (const ent of this.entities.values()) {
        if (
          ent.entityKind === "document" &&
          (ent as DocumentEntity).parentDocId === current
        ) {
          if (!descendants.has(ent.id)) {
            descendants.add(ent.id);
            queue.push(ent.id);
          }
        } else if (
          ent.entityKind === "context" &&
          (ent as Context).parentContextId === current
        ) {
          if (!descendants.has(ent.id)) {
            descendants.add(ent.id);
            queue.push(ent.id);
          }
        }
      }
    }
    return Array.from(descendants);
  }

  private getParentEntityId(entityId: string): string | null {
    const item = this.entities.get(entityId);
    if (!item) return null;
    if (
      item.entityKind === "document" &&
      (item as DocumentEntity).parentDocId
    ) {
      return (item as DocumentEntity).parentDocId ?? null;
    }
    if (item.entityKind === "context" && (item as Context).parentContextId) {
      return (item as Context).parentContextId ?? null;
    }
    const partOfRel = this.relationships.find(
      (r) => r.relationshipType === "PART_OF" && r.sourceId === entityId,
    );
    if (partOfRel) {
      return partOfRel.targetId;
    }
    return null;
  }

  private severParentLink(entityId: string): void {
    const item = this.entities.get(entityId);
    if (!item) return;
    if (item.entityKind === "document") {
      this.entities.set(entityId, {
        ...item,
        parentDocId: null,
      } as DocumentEntity);
    } else if (item.entityKind === "context") {
      this.entities.set(entityId, {
        ...item,
        parentContextId: null,
      } as Context);
    }
    this.relationships = this.relationships.filter(
      (r) => !(r.relationshipType === "PART_OF" && r.sourceId === entityId),
    );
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

    const toDelete = this.collectDescendants([entityId]);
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

    this.recordProv(
      "archive",
      entityId,
      auth,
      {
        action: "soft_delete",
        entity_kind: existing.entityKind,
        deleted_count: toDelete.length,
      },
      toDelete,
    );
    return true;
  }

  async softDeleteEntities(
    entityIds: string[],
    auth: AuthSessionContext,
  ): Promise<SoftDeleteBatchResult> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_anon cannot delete entities");
    }
    if (entityIds.length === 0) {
      throw new Error("p_entity_ids cannot be empty");
    }

    // 1. Validation phase (fail fast before any mutations)
    for (const id of entityIds) {
      const existing = this.entities.get(id);
      if (!existing || existing.deletedAt) {
        throw new Error(`Entity not found: ${id}`);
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
          `Permission denied: caller cannot delete ${existing.entityKind} ${id}`,
        );
      }
    }

    const batchId = makeUuid();
    const toDelete = this.collectDescendants(entityIds);
    const now = new Date().toISOString();
    let deletedCount = 0;
    const deletedIds: string[] = [];

    for (const id of toDelete) {
      const item = this.entities.get(id);
      if (item && !item.deletedAt) {
        this.entities.set(id, {
          ...item,
          deletedAt: now,
          updatedAt: now,
        } as RealmEntity);
        deletedCount++;
        deletedIds.push(id);
      }
    }

    for (const rootId of entityIds) {
      const item = this.entities.get(rootId);
      this.recordProv(
        "archive",
        rootId,
        auth,
        {
          action: "soft_delete",
          batch_id: batchId,
          entity_kind: item?.entityKind,
          deleted_count: deletedCount,
        },
        deletedIds,
      );
    }

    return {
      batchId,
      requestedCount: entityIds.length,
      totalDeletedCount: deletedCount,
      deletedEntityIds: deletedIds,
    };
  }

  async restoreEntity(
    entityId: string,
    restoreAncestors: boolean | undefined,
    auth: AuthSessionContext,
  ): Promise<RestoreEntityResult> {
    return this.restoreEntities([entityId], restoreAncestors, auth);
  }

  async restoreEntities(
    entityIds: string[],
    restoreAncestors = false,
    auth: AuthSessionContext,
  ): Promise<RestoreEntityResult> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_anon cannot restore entities");
    }
    if (entityIds.length === 0) {
      throw new Error("p_entity_ids cannot be empty");
    }

    const idSet = new Set(entityIds);
    const rootsFirst: string[] = [];
    const rest: string[] = [];
    for (const id of entityIds) {
      const parentId = this.getParentEntityId(id);
      if (parentId && idSet.has(parentId)) {
        rest.push(id);
      } else {
        rootsFirst.push(id);
      }
    }
    const orderedIds = [...rootsFirst, ...rest];

    const allToRestore = new Set<string>();
    let anyDetached = false;

    for (const rootId of orderedIds) {
      if (allToRestore.has(rootId)) {
        continue;
      }
      const target = this.entities.get(rootId);
      if (!target || !target.deletedAt) {
        throw new Error(`Entity ${rootId} not found in trash`);
      }
      if (
        !canEditEntity({
          role: auth.role,
          sub: auth.sub,
          actorId: auth.actorId,
          entity: target,
        })
      ) {
        throw new Error(
          `Permission denied: caller cannot restore ${target.entityKind} ${rootId}`,
        );
      }

      if (restoreAncestors) {
        let current: string | null = rootId;
        while (current) {
          const parentId = this.getParentEntityId(current);
          if (parentId) {
            const parent = this.entities.get(parentId);
            if (parent && parent.deletedAt) {
              allToRestore.add(parent.id);
            }
            current = parentId;
          } else {
            current = null;
          }
        }
      } else {
        const parentId = this.getParentEntityId(rootId);
        if (parentId) {
          const parent = this.entities.get(parentId);
          if (parent && parent.deletedAt) {
            this.severParentLink(rootId);
            anyDetached = true;
          }
        }
      }

      allToRestore.add(rootId);

      const targetDeletedAt = new Date(target.deletedAt).getTime();
      const descendants = this.collectDescendants([rootId]);
      for (const descId of descendants) {
        const item = this.entities.get(descId);
        if (item && item.deletedAt) {
          const itemDeletedAt = new Date(item.deletedAt).getTime();
          if (itemDeletedAt >= targetDeletedAt) {
            allToRestore.add(descId);
          }
        }
      }
    }

    const now = new Date().toISOString();
    const restoredIds = Array.from(allToRestore);

    for (const id of restoredIds) {
      const item = this.entities.get(id);
      if (item && item.deletedAt) {
        this.entities.set(id, {
          ...item,
          deletedAt: null,
          updatedAt: now,
        } as RealmEntity);
      }
    }

    for (const rootId of entityIds) {
      this.recordProv(
        "archive",
        rootId,
        auth,
        {
          action: "restore",
          restored_count: restoredIds.length,
          restore_ancestors: restoreAncestors,
        },
        restoredIds,
        restoredIds,
      );
    }

    return {
      restoredCount: restoredIds.length,
      restoredEntityIds: restoredIds,
      detachedFromDeletedParent: anyDetached,
    };
  }

  async listTrashEntities(
    entityKind: string | null | undefined,
    limit = 50,
    offset = 0,
    auth: AuthSessionContext,
  ): Promise<TrashEntityItem[]> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_anon cannot list trash");
    }

    const trashItems: TrashEntityItem[] = [];

    for (const ent of this.entities.values()) {
      if (!ent.deletedAt) continue;
      if (entityKind && ent.entityKind !== entityKind) continue;

      if (
        auth.role !== "studio_admin" &&
        auth.role !== "studio_director" &&
        !canEditEntity({
          role: auth.role,
          sub: auth.sub,
          actorId: auth.actorId,
          entity: ent,
        })
      ) {
        continue;
      }

      const parentId = this.getParentEntityId(ent.id);
      if (parentId) {
        const parent = this.entities.get(parentId);
        if (parent && parent.deletedAt) {
          continue;
        }
      }

      const descendants = this.collectDescendants([ent.id]);
      const cascadeCount = descendants.filter(
        (id) => id !== ent.id && Boolean(this.entities.get(id)?.deletedAt),
      ).length;

      const prov = this.provActivities.find(
        (p) =>
          p.entityId === ent.id &&
          (p.payload as Record<string, unknown>)?.action === "soft_delete",
      );
      const deletedBy = prov?.actorSub ?? null;

      trashItems.push({
        id: ent.id,
        entityKind: ent.entityKind,
        code: ent.code,
        name: ent.name,
        status: ent.status,
        createdBy: ent.createdBy,
        deletedAt: ent.deletedAt,
        deletedBy,
        cascadeChildCount: cascadeCount,
      });
    }

    trashItems.sort(
      (a, b) =>
        new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime(),
    );

    return trashItems.slice(offset, offset + limit);
  }

  async purgeEntity(
    entityId: string,
    auth: AuthSessionContext,
  ): Promise<PurgeEntityResult> {
    if (auth.role !== "studio_admin") {
      throw new Error(
        "Permission denied: studio_admin required to purge entities",
      );
    }

    const target = this.entities.get(entityId);
    if (!target) {
      throw new Error(`Entity not found: ${entityId}`);
    }
    if (!target.deletedAt) {
      throw new Error("Cannot purge entity that is not soft deleted first");
    }

    const toPurge = this.collectDescendants([entityId]);
    for (const id of toPurge) {
      this.entities.delete(id);
    }

    this.relationships = this.relationships.filter(
      (r) => !toPurge.includes(r.sourceId) && !toPurge.includes(r.targetId),
    );

    this.recordProv(
      "archive",
      entityId,
      auth,
      {
        action: "purge",
        entity_kind: target.entityKind,
        purged_count: toPurge.length,
      },
      toPurge,
    );

    return {
      purgedIds: toPurge,
      purgedCount: toPurge.length,
    };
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
    const dir =
      req.scope === "page"
        ? "pages"
        : req.scope === "attachment"
          ? "attachments"
          : req.scope === "comment"
            ? "comments"
            : req.scope === "preview"
              ? "previews"
              : "avatars";
    const objectKey = `realm/media/${dir}/${req.ownerId}/mock-${safeName}`;
    return {
      uploadUrl: `https://mock-r2.local/upload/${objectKey}`,
      objectKey,
      readUrl: `/ext/media?key=${encodeURIComponent(objectKey)}`,
      expiresInSeconds: 300,
      requiredHeaders: {
        "Content-Type": req.contentType,
      },
    };
  }

  async resolveMediaUrl(
    readUrl: string,
    _auth: AuthSessionContext,
  ): Promise<string> {
    return readUrl;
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

  async listViewConfigs(
    _auth: AuthSessionContext,
  ): Promise<ViewConfigRecord[]> {
    return Array.from(this.viewConfigs.values()).map((vc) =>
      structuredClone(vc),
    );
  }

  async getMyPreferences(
    auth: AuthSessionContext,
  ): Promise<Record<string, unknown>> {
    const sub = auth.sub ?? "anon";
    return structuredClone(this.userPreferencesBySub.get(sub) ?? {});
  }

  async upsertMyPreferences(
    prefs: Record<string, unknown>,
    auth: AuthSessionContext,
  ): Promise<Record<string, unknown>> {
    const sub = auth.sub ?? "anon";
    const existing = this.userPreferencesBySub.get(sub) ?? {};
    const updated = { ...existing, ...prefs };
    this.userPreferencesBySub.set(sub, updated);
    return structuredClone(updated);
  }

  async upsertViewConfig(
    scopeKey: string,
    config: SavedViewConfig,
    autosave: boolean | undefined,
    auth: AuthSessionContext,
  ): Promise<ViewConfigRecord> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied");
    }
    const existing = this.viewConfigs.get(scopeKey);
    const next: ViewConfigRecord = {
      scopeKey,
      config: structuredClone(config),
      autosave: autosave ?? existing?.autosave ?? false,
      updatedAt: new Date().toISOString(),
    };
    this.viewConfigs.set(scopeKey, next);
    return structuredClone(next);
  }

  async listDocuments(
    contextId: string | null | undefined,
    _auth: AuthSessionContext,
  ): Promise<DocumentEntity[]> {
    const result: DocumentEntity[] = [];
    for (const entity of this.entities.values()) {
      if (entity.entityKind === "document" && entity.deletedAt === null) {
        if (contextId === undefined) {
          result.push(structuredClone(entity as DocumentEntity));
        } else if (contextId === null) {
          if (entity.contextId === null) {
            result.push(structuredClone(entity as DocumentEntity));
          }
        } else if (entity.contextId === contextId) {
          result.push(structuredClone(entity as DocumentEntity));
        }
      }
    }
    result.sort((a, b) => a.sortOrder - b.sortOrder);
    return result;
  }

  async createDocument(
    input: CreateDocumentInput,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_artist or above required");
    }
    const id = makeUuid();
    const now = new Date().toISOString();
    let sortOrder = 0;
    for (const ent of this.entities.values()) {
      if (
        ent.entityKind === "document" &&
        ent.parentDocId === (input.parentDocId ?? null)
      ) {
        if (ent.sortOrder >= sortOrder) {
          sortOrder = ent.sortOrder + 10;
        }
      }
    }

    const doc: DocumentEntity = {
      id,
      entityKind: "document",
      code: input.code || `DOC-${this.entities.size + 1}`,
      name: input.name,
      description: "",
      status: "draft",
      docType: input.docType ?? "page",
      parentDocId: input.parentDocId ?? null,
      contextId: input.contextId ?? null,
      sortOrder,
      icon: input.icon ?? null,
      contentJson: input.contentJson ?? [],
      contentMd: input.contentMd ?? "",
      notes: "",
      externalLinks: [],
      customAttrs: {},
      createdBy: auth.sub ?? `dev:${auth.role}`,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      archivedAt: null,
    };

    this.entities.set(id, doc);
    this.recordProv(
      "document_created" as ProvActivity["activityType"],
      id,
      auth,
      {
        docType: doc.docType,
      },
    );
    return structuredClone(doc);
  }

  async updateDocumentContent(
    entityId: string,
    input: UpdateDocumentContentInput,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_artist or above required");
    }
    const doc = this.entities.get(entityId) as DocumentEntity | undefined;
    if (!doc || doc.entityKind !== "document" || doc.deletedAt !== null) {
      throw new Error("Document not found");
    }
    if (input.expectedUpdatedAt) {
      const expectedTime = new Date(input.expectedUpdatedAt).getTime();
      const actualTime = new Date(doc.updatedAt).getTime();
      if (expectedTime !== actualTime) {
        throw new Error("Document has been modified by another user (40001)");
      }
    }

    if (input.name !== undefined) doc.name = input.name;
    if (input.contentJson !== undefined) doc.contentJson = input.contentJson;
    if (input.contentMd !== undefined) doc.contentMd = input.contentMd;
    if (input.icon !== undefined) doc.icon = input.icon;
    doc.updatedAt = new Date().toISOString();

    this.recordProv(
      "document_updated" as ProvActivity["activityType"],
      entityId,
      auth,
      {
        hasContent: Boolean(input.contentJson || input.contentMd),
      },
    );
    return structuredClone(doc);
  }

  async moveDocument(
    entityId: string,
    newParentDocId: string | null,
    sortOrder: number,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_artist or above required");
    }
    const doc = this.entities.get(entityId) as DocumentEntity | undefined;
    if (!doc || doc.entityKind !== "document" || doc.deletedAt !== null) {
      throw new Error("Document not found");
    }

    const allDocs = Array.from(this.entities.values()).filter(
      (e): e is DocumentEntity =>
        e.entityKind === "document" && e.deletedAt === null,
    );
    if (newParentDocId && isDescendantDoc(entityId, newParentDocId, allDocs)) {
      throw new Error(
        "Cannot move document into itself or its descendants (cycle detected)",
      );
    }

    doc.parentDocId = newParentDocId;
    doc.sortOrder = sortOrder;
    doc.updatedAt = new Date().toISOString();

    this.recordProv(
      "document_moved" as ProvActivity["activityType"],
      entityId,
      auth,
      {
        newParentDocId,
        sortOrder,
      },
    );
    return structuredClone(doc);
  }

  async syncDocumentMentions(
    docId: string,
    targetIds: string[],
    auth: AuthSessionContext,
  ): Promise<void> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_artist or above required");
    }
    this.relationships = this.relationships.filter(
      (r) => !(r.relationshipType === "REFERENCES" && r.sourceId === docId),
    );
    const now = new Date().toISOString();
    for (const tid of targetIds) {
      this.relationships.push({
        id: makeUuid(),
        sourceId: docId,
        targetId: tid,
        relationshipType: "REFERENCES",
        metadata: {},
        createdBy: auth.sub ?? `dev:${auth.role}`,
        createdAt: now,
      });
    }
  }

  async promoteEntityNotesToDocument(
    entityId: string,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity> {
    if (auth.role === "studio_anon") {
      throw new Error("Permission denied: studio_artist or above required");
    }
    const entity = this.entities.get(entityId);
    if (!entity || entity.deletedAt !== null) {
      throw new Error("Entity not found");
    }

    const notes = (entity as { notes?: string }).notes || "";
    const code = `DOC-${entity.code}-NOTES`;
    const name = `${entity.name} - Notes`;
    const contextId =
      (entity as { contextId?: string | null }).contextId ?? null;

    const newDoc = await this.createDocument(
      {
        name,
        code,
        docType: "page",
        contextId,
        contentMd: notes,
      },
      auth,
    );

    this.relationships.push({
      id: makeUuid(),
      sourceId: newDoc.id,
      targetId: entityId,
      relationshipType: "DOCUMENTS",
      metadata: {},
      createdBy: auth.sub ?? `dev:${auth.role}`,
      createdAt: new Date().toISOString(),
    });

    if ("notes" in entity) {
      (entity as { notes: string }).notes = "";
    }

    return newDoc;
  }

  private recordProv(
    activityType: ProvActivity["activityType"],
    entityId: string,
    auth: AuthSessionContext,
    payload: Record<string, unknown>,
    usedEntityIds?: string[],
    generatedEntityIds?: string[],
  ): void {
    const now = new Date().toISOString();
    this.provActivities.unshift({
      id: makeUuid(),
      activityType,
      entityId,
      actorId: auth.actorId,
      actorSub: auth.sub ?? `dev:${auth.role}`,
      usedEntityIds: usedEntityIds ?? [entityId],
      generatedEntityIds: generatedEntityIds ?? [entityId],
      payload,
      startedAt: now,
      endedAt: now,
    });
  }

  async getCurrentParticipant(
    auth: AuthSessionContext,
  ): Promise<Participant | null> {
    if (auth.role === "studio_anon") {
      return null;
    }
    const participants: Participant[] = [];
    for (const entity of this.entities.values()) {
      if (entity.entityKind === "participant" && entity.deletedAt === null) {
        participants.push(entity as Participant);
      }
    }
    if (auth.actorId) {
      const byActorId = participants.find((p) => p.id === auth.actorId);
      if (byActorId) {
        return byActorId;
      }
    }
    const byRole = participants.find((p) => p.roleTier === auth.role);
    return byRole ?? null;
  }
}
