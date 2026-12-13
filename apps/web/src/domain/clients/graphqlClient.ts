import {
  fromSkosConceptIri,
  fromTaskTypeIri,
  toServiceTaskImplementationIri,
  toTaskFunctionalClassIri,
  toTaskTypeIri,
} from "../taskTaxonomy";
import type {
  Asset,
  Context,
  DistributionChannel,
  DocumentEntity,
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
  SavedView,
  SavedViewConfig,
  ServiceConnectorType,
  SoftDeleteBatchResult,
  Task,
  TaskFunctionalClass,
  TaskOperationPayload,
  TaskStructuralClass,
  TrashEntityItem,
  ViewConfigRecord,
} from "../types";
import {
  ASSET_FIELDS,
  buildAuthHeaders,
  CHANNEL_FIELDS,
  CONTEXT_FIELDS,
  DOCUMENT_FIELDS,
  type GraphqlResponse,
  PARTICIPANT_FIELDS,
  TASK_FIELDS,
} from "./graphqlFragments";

function normalizeTask(raw: Record<string, unknown>): Task {
  const hasTaskType = (raw.hasTaskType as string | null | undefined) ?? null;
  const hasTaskStatus =
    (raw.hasTaskStatus as string | null | undefined) ?? null;
  const hasTaskFunctionalClass =
    (raw.hasTaskFunctionalClass as string | null | undefined) ?? null;
  const hasServiceTaskImplementation =
    (raw.hasServiceTaskImplementation as string | null | undefined) ?? null;

  const taskFunctionalClass: TaskFunctionalClass =
    ((hasTaskFunctionalClass
      ? fromSkosConceptIri(hasTaskFunctionalClass)
      : undefined) as TaskFunctionalClass | undefined) ??
    (raw.taskFunctionalClass as TaskFunctionalClass | undefined) ??
    "modeling";
  const taskStructuralClass: TaskStructuralClass = hasTaskType
    ? fromTaskTypeIri(hasTaskType)
    : fromTaskTypeIri(raw.taskStructuralClass as string | undefined);
  const serviceConnectorType: ServiceConnectorType | null =
    ((hasServiceTaskImplementation
      ? fromSkosConceptIri(hasServiceTaskImplementation)
      : undefined) as ServiceConnectorType | null | undefined) ??
    (raw.serviceConnectorType as ServiceConnectorType | null | undefined) ??
    null;

  return {
    ...raw,
    taskFunctionalClass,
    taskStructuralClass,
    serviceConnectorType,
    hasTaskType: hasTaskType ?? toTaskTypeIri(taskStructuralClass),
    hasTaskStatus,
    hasTaskFunctionalClass:
      hasTaskFunctionalClass ?? toTaskFunctionalClassIri(taskFunctionalClass),
    hasServiceTaskImplementation:
      hasServiceTaskImplementation ??
      toServiceTaskImplementationIri(serviceConnectorType),
  } as unknown as Task;
}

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

  async listLensDefinitions(
    auth: AuthSessionContext,
  ): Promise<LensDefinition[]> {
    const data = await this.execute<{
      v1LensDefinitionsList: LensDefinition[];
    }>(
      `query ListLensDefinitions {
        v1LensDefinitionsList(orderBy: [SORT_ORDER_ASC, LENS_KEY_ASC]) {
          lensKey
          displayName
          groupKind
          anchorOmcClass
          contextTypes
          sortOrder
          isEnabled
        }
      }`,
      {},
      auth,
    );
    return data.v1LensDefinitionsList;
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
        const data = await this.execute<{ v1TasksList: any[] }>(
          `query ListTasks { v1TasksList { ${TASK_FIELDS} } }`,
          {},
          auth,
        );
        return data.v1TasksList.map(normalizeTask);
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
      case "document": {
        const data = await this.execute<{ v1DocumentsList: DocumentEntity[] }>(
          `query ListDocuments { v1DocumentsList { ${DOCUMENT_FIELDS} } }`,
          {},
          auth,
        );
        return data.v1DocumentsList;
      }
    }
  }

  async listAllEntities(auth: AuthSessionContext): Promise<RealmEntity[]> {
    const [assets, tasks, contexts, participants, channels, documents] =
      await Promise.all([
        this.listEntities("asset", auth),
        this.listEntities("task", auth),
        this.listEntities("context", auth),
        this.listEntities("participant", auth),
        this.listEntities("distribution_channel", auth),
        this.listEntities("document", auth),
      ]);
    return [
      ...assets,
      ...tasks,
      ...contexts,
      ...participants,
      ...channels,
      ...documents,
    ];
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
    const hasTaskType = input.hasTaskType ?? toTaskTypeIri(structuralClass);
    const hasTaskFunctionalClass =
      input.hasTaskFunctionalClass ?? toTaskFunctionalClassIri(functionalClass);
    const hasServiceTaskImplementation =
      input.hasServiceTaskImplementation ??
      toServiceTaskImplementationIri(input.serviceConnectorType ?? null);

    const data = await this.execute<{
      createTask: { result: Record<string, unknown> };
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
          pTaskFunctionalClass: functionalClass,
          pTaskStructuralClass: structuralClass,
          pServiceConnectorType: input.serviceConnectorType ?? null,
          pHasTaskType: hasTaskType,
          pHasTaskStatus: input.hasTaskStatus ?? null,
          pHasTaskFunctionalClass: hasTaskFunctionalClass,
          pHasServiceTaskImplementation: hasServiceTaskImplementation,
          pExtraProperties: input.extraProperties ?? {},
          pCustomData: input.customData ?? {},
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
          pIsSkipable: input.isSkipable ?? false,
        },
      },
      auth,
    );
    return normalizeTask(data.createTask.result);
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
              pClearContextId: input.contextId === null,
            },
          },
          auth,
        );
        return data.updateAsset.result;
      }
      case "task": {
        const structuralClass = input.hasTaskType
          ? fromTaskTypeIri(input.hasTaskType)
          : input.taskStructuralClass !== undefined
            ? input.taskStructuralClass
            : null;
        const functionalClass = input.hasTaskFunctionalClass
          ? (fromSkosConceptIri(
              input.hasTaskFunctionalClass,
            ) as TaskFunctionalClass)
          : input.taskFunctionalClass !== undefined
            ? input.taskFunctionalClass
            : null;
        const clearServiceConnector =
          input.clearServiceConnectorType ??
          (structuralClass !== null && structuralClass !== "service_task");
        const hasTaskType =
          input.hasTaskType ??
          (structuralClass !== null ? toTaskTypeIri(structuralClass) : null);
        const hasTaskFunctionalClass =
          input.hasTaskFunctionalClass ??
          (functionalClass !== null
            ? toTaskFunctionalClassIri(functionalClass)
            : null);
        const hasServiceTaskImplementation = clearServiceConnector
          ? null
          : (input.hasServiceTaskImplementation ??
            (input.serviceConnectorType !== undefined
              ? toServiceTaskImplementationIri(input.serviceConnectorType)
              : null));

        const data = await this.execute<{
          updateTask: { result: Record<string, unknown> };
        }>(
          `mutation UpdateTask($input: UpdateTaskInput!) {
            updateTask(input: $input) { result { ${TASK_FIELDS} } }
          }`,
          {
            input: {
              pId: input.id,
              pName: input.name ?? null,
              pDescription: input.description ?? null,
              pPriority: input.priority ?? null,
              pAssigneeId: null,
              pContextId: input.contextId ?? null,
              pStartAt: input.startAt ?? null,
              pDueAt: input.dueAt ?? null,
              pEstimatedHours: input.estimatedHours ?? null,
              pActualHours: input.actualHours ?? null,
              pFrameRange: input.frameRange ?? null,
              pCustomAttrs: input.customAttrs ?? null,
              pDeferUntil: input.deferUntil ?? null,
              pPlannedAt: input.plannedAt ?? null,
              pTaskStructuralClass: structuralClass,
              pTaskFunctionalClass: functionalClass,
              pServiceConnectorType: input.serviceConnectorType ?? null,
              pClearServiceConnectorType: clearServiceConnector,
              pHasTaskType: hasTaskType,
              pHasTaskStatus: input.hasTaskStatus ?? null,
              pHasTaskFunctionalClass: hasTaskFunctionalClass,
              pHasServiceTaskImplementation: hasServiceTaskImplementation,
              pExtraProperties: input.extraProperties ?? null,
              pCustomData: input.customData ?? null,
              pClearDeferUntil: input.clearDeferUntil ?? false,
              pClearPlannedAt: input.clearPlannedAt ?? false,
              pClearDueAt: input.clearDueAt ?? false,
              pClearEstimatedHours: input.clearEstimatedHours ?? false,
              pClearContextId: input.contextId === null,
              pIsSkipable: input.isSkipable ?? null,
            },
          },
          auth,
        );
        return normalizeTask(data.updateTask.result);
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
      case "document": {
        const patch: UpdateDocumentContentInput = {};
        if (input.name !== undefined) {
          patch.name = input.name;
        }
        const doc = await this.updateDocumentContent(input.id, patch, auth);
        return doc;
      }
    }
  }

  async executeTaskOperation(
    taskId: string,
    payload: TaskOperationPayload,
    auth: AuthSessionContext,
  ): Promise<Task> {
    const raw = await (async () => {
      switch (payload.operation) {
        case "activate": {
          const data = await this.execute<{ taskActivate: { result: any } }>(
            `mutation TaskActivate($input: TaskActivateInput!) {
              taskActivate(input: $input) { result { ${TASK_FIELDS} } }
            }`,
            { input: { pTaskId: taskId } },
            auth,
          );
          return data.taskActivate.result;
        }
        case "nominate": {
          const data = await this.execute<{ taskNominate: { result: Task } }>(
            `mutation TaskNominate($input: TaskNominateInput!) {
            taskNominate(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            {
              input: {
                pTaskId: taskId,
                pAssigneeId: payload.targetParticipantId,
              },
            },
            auth,
          );
          return data.taskNominate.result;
        }
        case "claim": {
          const data = await this.execute<{ taskClaim: { result: Task } }>(
            `mutation TaskClaim($input: TaskClaimInput!) {
            taskClaim(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            { input: { pTaskId: taskId } },
            auth,
          );
          return data.taskClaim.result;
        }
        case "start": {
          const data = await this.execute<{ taskStart: { result: Task } }>(
            `mutation TaskStart($input: TaskStartInput!) {
            taskStart(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            { input: { pTaskId: taskId } },
            auth,
          );
          return data.taskStart.result;
        }
        case "stop": {
          const data = await this.execute<{ taskStop: { result: Task } }>(
            `mutation TaskStop($input: TaskStopInput!) {
            taskStop(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            { input: { pTaskId: taskId } },
            auth,
          );
          return data.taskStop.result;
        }
        case "release": {
          const data = await this.execute<{ taskRelease: { result: Task } }>(
            `mutation TaskRelease($input: TaskReleaseInput!) {
            taskRelease(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            { input: { pTaskId: taskId } },
            auth,
          );
          return data.taskRelease.result;
        }
        case "suspend": {
          const data = await this.execute<{ taskSuspend: { result: Task } }>(
            `mutation TaskSuspend($input: TaskSuspendInput!) {
            taskSuspend(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            { input: { pTaskId: taskId, pUntil: payload.until ?? null } },
            auth,
          );
          return data.taskSuspend.result;
        }
        case "resume": {
          const data = await this.execute<{ taskResume: { result: Task } }>(
            `mutation TaskResume($input: TaskResumeInput!) {
            taskResume(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            { input: { pTaskId: taskId } },
            auth,
          );
          return data.taskResume.result;
        }
        case "complete": {
          const data = await this.execute<{ taskComplete: { result: Task } }>(
            `mutation TaskComplete($input: TaskCompleteInput!) {
            taskComplete(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            {
              input: {
                pTaskId: taskId,
                pOutputData: payload.outputData ?? null,
              },
            },
            auth,
          );
          return data.taskComplete.result;
        }
        case "fail": {
          const data = await this.execute<{ taskFail: { result: Task } }>(
            `mutation TaskFail($input: TaskFailInput!) {
            taskFail(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            {
              input: {
                pTaskId: taskId,
                pFaultName: payload.faultName,
                pFaultData: payload.faultData ?? null,
              },
            },
            auth,
          );
          return data.taskFail.result;
        }
        case "skip": {
          const data = await this.execute<{ taskSkip: { result: Task } }>(
            `mutation TaskSkip($input: TaskSkipInput!) {
            taskSkip(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            { input: { pTaskId: taskId, pReason: payload.reason ?? null } },
            auth,
          );
          return data.taskSkip.result;
        }
        case "delegate": {
          const data = await this.execute<{ taskDelegate: { result: Task } }>(
            `mutation TaskDelegate($input: TaskDelegateInput!) {
            taskDelegate(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            {
              input: {
                pTaskId: taskId,
                pTargetParticipantId: payload.targetParticipantId,
              },
            },
            auth,
          );
          return data.taskDelegate.result;
        }
        case "forward": {
          const data = await this.execute<{ taskForward: { result: Task } }>(
            `mutation TaskForward($input: TaskForwardInput!) {
            taskForward(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            {
              input: {
                pTaskId: taskId,
                pTargetParticipantIds: payload.targetParticipantIds,
              },
            },
            auth,
          );
          return data.taskForward.result;
        }
        case "protocol_exit": {
          const data = await this.execute<{
            taskProtocolExit: { result: Task };
          }>(
            `mutation TaskProtocolExit($input: TaskProtocolExitInput!) {
            taskProtocolExit(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            { input: { pTaskId: taskId, pReason: payload.reason ?? null } },
            auth,
          );
          return data.taskProtocolExit.result;
        }
        case "protocol_error": {
          const data = await this.execute<{
            taskProtocolError: { result: Task };
          }>(
            `mutation TaskProtocolError($input: TaskProtocolErrorInput!) {
            taskProtocolError(input: $input) { result { ${TASK_FIELDS} } }
          }`,
            {
              input: {
                pTaskId: taskId,
                pFaultName: payload.faultName,
                pFaultData: payload.faultData ?? null,
              },
            },
            auth,
          );
          return data.taskProtocolError.result;
        }
        case "complete_and_request_review": {
          const data = await this.execute<{
            taskCompleteAndRequestReview: { result: Task };
          }>(
            `mutation TaskCompleteAndRequestReview(
            $input: TaskCompleteAndRequestReviewInput!
          ) {
            taskCompleteAndRequestReview(input: $input) {
              result { ${TASK_FIELDS} }
            }
          }`,
            {
              input: {
                pTaskId: taskId,
                pOutputData: payload.outputData ?? null,
                pReviewerId: payload.reviewerId ?? null,
                pExcludeMaker: payload.excludeMaker ?? false,
              },
            },
            auth,
          );
          return data.taskCompleteAndRequestReview.result;
        }
        case "complete_review": {
          const data = await this.execute<{
            taskCompleteReview: { result: Task };
          }>(
            `mutation TaskCompleteReview($input: TaskCompleteReviewInput!) {
            taskCompleteReview(input: $input) {
              result { ${TASK_FIELDS} }
            }
          }`,
            {
              input: {
                pReviewTaskId: taskId,
                pDecision: payload.decision,
                pComment: payload.comment ?? "",
              },
            },
            auth,
          );
          return data.taskCompleteReview.result;
        }
      }
    })();
    return normalizeTask(raw);
  }

  async moveTask(
    taskId: string,
    newParentTaskId: string | null,
    sortOrder: number | null,
    auth: AuthSessionContext,
  ): Promise<Task> {
    const data = await this.execute<{ moveTask: { result: any } }>(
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
    return normalizeTask(data.moveTask.result);
  }

  async moveContext(
    contextId: string,
    newParentContextId: string | null,
    sortOrder: number | null,
    auth: AuthSessionContext,
  ): Promise<Context> {
    const data = await this.execute<{ moveContext: { result: Context } }>(
      `mutation MoveContext($input: MoveContextInput!) {
        moveContext(input: $input) {
          result { ${CONTEXT_FIELDS} }
        }
      }`,
      {
        input: {
          pContextId: contextId,
          pNewParentContextId: newParentContextId,
          pSortOrder: sortOrder,
        },
      },
      auth,
    );
    return data.moveContext.result;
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

  async setEntityNotes(
    entityId: string,
    notes: string,
    auth: AuthSessionContext,
  ): Promise<RealmEntity> {
    await this.execute<{
      setEntityNotes: {
        result: { id: string; notes: string };
      };
    }>(
      `mutation SetEntityNotes($input: SetEntityNotesInput!) {
        setEntityNotes(input: $input) {
          result { id: rowId notes }
        }
      }`,
      {
        input: {
          pEntityId: entityId,
          pNotes: notes,
        },
      },
      auth,
    );
    const refreshed = await this.getEntityById(entityId, auth);
    if (!refreshed) {
      throw new Error(`Entity not found after notes update: ${entityId}`);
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

  async resolveMediaUrl(
    readUrl: string,
    auth: AuthSessionContext,
  ): Promise<string> {
    if (!readUrl.startsWith("/ext/media?")) {
      return readUrl;
    }
    const headers = buildAuthHeaders(auth);
    const res = await fetch(`${this.baseUrl}${readUrl}&redirect=false`, {
      headers,
    });
    if (!res.ok) {
      throw new Error(
        `Resolve media URL failed (${res.status}): ${await res.text()}`,
      );
    }
    const json = (await res.json()) as { readUrl: string };
    return json.readUrl;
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

  async listViewConfigs(auth: AuthSessionContext): Promise<ViewConfigRecord[]> {
    const data = await this.execute<{ v1ViewConfigsList: ViewConfigRecord[] }>(
      `query ListViewConfigs {
        v1ViewConfigsList {
          scopeKey
          config
          autosave
          updatedAt
        }
      }`,
      {},
      auth,
    );
    return data.v1ViewConfigsList;
  }

  async upsertViewConfig(
    scopeKey: string,
    config: SavedViewConfig,
    autosave: boolean | undefined,
    auth: AuthSessionContext,
  ): Promise<ViewConfigRecord> {
    const data = await this.execute<{
      upsertViewConfig: { result: ViewConfigRecord };
    }>(
      `mutation UpsertViewConfig($input: UpsertViewConfigInput!) {
        upsertViewConfig(input: $input) {
          result {
            scopeKey
            config
            autosave
            updatedAt
          }
        }
      }`,
      {
        input: {
          pScopeKey: scopeKey,
          pConfig: config,
          ...(autosave !== undefined ? { pAutosave: autosave } : {}),
        },
      },
      auth,
    );
    return data.upsertViewConfig.result;
  }

  async getMyPreferences(
    auth: AuthSessionContext,
  ): Promise<Record<string, unknown>> {
    const data = await this.execute<{
      getMyPreferences:
        | { preferences?: Record<string, unknown> }
        | Record<string, unknown>
        | null;
    }>(
      `query GetMyPreferences {
        getMyPreferences {
          preferences
        }
      }`,
      {},
      auth,
    );
    const raw = data.getMyPreferences;
    if (raw && typeof raw === "object" && "preferences" in raw) {
      return (raw.preferences ?? {}) as Record<string, unknown>;
    }
    return (raw ?? {}) as Record<string, unknown>;
  }

  async upsertMyPreferences(
    prefs: Record<string, unknown>,
    auth: AuthSessionContext,
  ): Promise<Record<string, unknown>> {
    const data = await this.execute<{
      upsertMyPreferences: {
        preferences?: Record<string, unknown>;
        result?: Record<string, unknown>;
      };
    }>(
      `mutation UpsertMyPreferences($input: UpsertMyPreferencesInput!) {
        upsertMyPreferences(input: $input) {
          preferences
        }
      }`,
      { input: { pPrefs: prefs } },
      auth,
    );
    return (data.upsertMyPreferences?.preferences ??
      data.upsertMyPreferences?.result ??
      {}) as Record<string, unknown>;
  }

  async listDocuments(
    contextId: string | null | undefined,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity[]> {
    if (contextId === undefined) {
      const data = await this.execute<{ v1DocumentsList: DocumentEntity[] }>(
        `query ListDocuments { v1DocumentsList(orderBy: SORT_ORDER_ASC) { ${DOCUMENT_FIELDS} } }`,
        {},
        auth,
      );
      return data.v1DocumentsList;
    }
    const data = await this.execute<{ v1DocumentsList: DocumentEntity[] }>(
      `query ListDocumentsByContext($condition: V1DocumentCondition!) {
        v1DocumentsList(condition: $condition, orderBy: SORT_ORDER_ASC) {
          ${DOCUMENT_FIELDS}
        }
      }`,
      { condition: { contextId } },
      auth,
    );
    return data.v1DocumentsList;
  }

  async createDocument(
    input: CreateDocumentInput,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity> {
    const data = await this.execute<{
      createDocument: { result: DocumentEntity };
    }>(
      `mutation CreateDocument($input: CreateDocumentInput!) {
        createDocument(input: $input) {
          result { ${DOCUMENT_FIELDS} }
        }
      }`,
      {
        input: {
          pName: input.name,
          pCode: input.code ?? null,
          pDocType: input.docType ?? "page",
          pParentDocId: input.parentDocId ?? null,
          pContextId: input.contextId ?? null,
          pIcon: input.icon ?? null,
          pContentJson: input.contentJson ?? null,
          pContentMd: input.contentMd ?? null,
        },
      },
      auth,
    );
    return data.createDocument.result;
  }

  async updateDocumentContent(
    entityId: string,
    input: UpdateDocumentContentInput,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity> {
    const data = await this.execute<{
      updateDocumentContent: { result: DocumentEntity };
    }>(
      `mutation UpdateDocumentContent($input: UpdateDocumentContentInput!) {
        updateDocumentContent(input: $input) {
          result { ${DOCUMENT_FIELDS} }
        }
      }`,
      {
        input: {
          pEntityId: entityId,
          pName: input.name ?? null,
          pContentJson: input.contentJson ?? null,
          pContentMd: input.contentMd ?? null,
          pIcon: input.icon ?? null,
          pExpectedUpdatedAt: input.expectedUpdatedAt ?? null,
        },
      },
      auth,
    );
    return data.updateDocumentContent.result;
  }

  async moveDocument(
    entityId: string,
    newParentDocId: string | null,
    sortOrder: number,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity> {
    const data = await this.execute<{
      moveDocument: { result: DocumentEntity };
    }>(
      `mutation MoveDocument($input: MoveDocumentInput!) {
        moveDocument(input: $input) {
          result { ${DOCUMENT_FIELDS} }
        }
      }`,
      {
        input: {
          pEntityId: entityId,
          pNewParentDocId: newParentDocId,
          pSortOrder: sortOrder,
        },
      },
      auth,
    );
    return data.moveDocument.result;
  }

  async syncDocumentMentions(
    docId: string,
    targetIds: string[],
    auth: AuthSessionContext,
  ): Promise<void> {
    await this.execute<{ syncDocumentMentions: unknown }>(
      `mutation SyncDocumentMentions($input: SyncDocumentMentionsInput!) {
        syncDocumentMentions(input: $input) {
          clientMutationId
        }
      }`,
      {
        input: {
          pDocId: docId,
          pTargetIds: targetIds,
        },
      },
      auth,
    );
  }

  async promoteEntityNotesToDocument(
    entityId: string,
    auth: AuthSessionContext,
  ): Promise<DocumentEntity> {
    const data = await this.execute<{
      promoteEntityNotesToDocument: { result: DocumentEntity };
    }>(
      `mutation PromoteEntityNotesToDocument($input: PromoteEntityNotesToDocumentInput!) {
        promoteEntityNotesToDocument(input: $input) {
          result { ${DOCUMENT_FIELDS} }
        }
      }`,
      {
        input: {
          pEntityId: entityId,
        },
      },
      auth,
    );
    return data.promoteEntityNotesToDocument.result;
  }

  async softDeleteEntities(
    entityIds: string[],
    auth: AuthSessionContext,
  ): Promise<SoftDeleteBatchResult> {
    const data = await this.execute<{
      softDeleteEntities: {
        result: {
          batch_id: string;
          requested_count: number;
          deleted_count: number;
          deleted_ids: string[];
          root_ids?: string[];
        };
      };
    }>(
      `mutation SoftDeleteEntities($input: SoftDeleteEntitiesInput!) {
        softDeleteEntities(input: $input) {
          result
        }
      }`,
      {
        input: {
          pEntityIds: entityIds,
        },
      },
      auth,
    );
    const res = data.softDeleteEntities.result;
    return {
      batchId: res.batch_id,
      requestedCount: res.requested_count,
      totalDeletedCount: res.deleted_count,
      deletedEntityIds: res.deleted_ids ?? [],
    };
  }

  async restoreEntity(
    entityId: string,
    restoreAncestors: boolean | undefined,
    auth: AuthSessionContext,
  ): Promise<RestoreEntityResult> {
    const data = await this.execute<{
      restoreEntity: {
        result: {
          restored_count: number;
          restored_ids: string[];
          detached_from_deleted_parent?: boolean;
        };
      };
    }>(
      `mutation RestoreEntity($input: RestoreEntityInput!) {
        restoreEntity(input: $input) {
          result
        }
      }`,
      {
        input: {
          pEntityId: entityId,
          pRestoreAncestors: restoreAncestors ?? false,
        },
      },
      auth,
    );
    const res = data.restoreEntity.result;
    return {
      restoredCount: res.restored_count,
      restoredEntityIds: res.restored_ids ?? [],
      detachedFromDeletedParent: res.detached_from_deleted_parent,
    };
  }

  async restoreEntities(
    entityIds: string[],
    restoreAncestors: boolean | undefined,
    auth: AuthSessionContext,
  ): Promise<RestoreEntityResult> {
    const data = await this.execute<{
      restoreEntities: {
        result: {
          restored_count: number;
          restored_ids: string[];
          detached_from_deleted_parent?: boolean;
        };
      };
    }>(
      `mutation RestoreEntities($input: RestoreEntitiesInput!) {
        restoreEntities(input: $input) {
          result
        }
      }`,
      {
        input: {
          pEntityIds: entityIds,
          pRestoreAncestors: restoreAncestors ?? false,
        },
      },
      auth,
    );
    const res = data.restoreEntities.result;
    return {
      restoredCount: res.restored_count,
      restoredEntityIds: res.restored_ids ?? [],
      detachedFromDeletedParent: res.detached_from_deleted_parent,
    };
  }

  async listTrashEntities(
    entityKind: string | null | undefined,
    limit: number | undefined,
    offset: number | undefined,
    auth: AuthSessionContext,
  ): Promise<TrashEntityItem[]> {
    const data = await this.execute<{
      listTrashEntitiesList: Array<{
        id: string;
        entityKind: string;
        code: string;
        name: string;
        status: string;
        createdBy: string;
        deletedAt: string;
        deletedBy: string | null;
        cascadeChildCount: number;
      }>;
    }>(
      `query ListTrashEntities($pEntityKind: String, $pLimit: Int, $pOffset: Int) {
        listTrashEntitiesList(pEntityKind: $pEntityKind, pLimit: $pLimit, pOffset: $pOffset) {
          id
          entityKind
          code
          name
          status
          createdBy
          deletedAt
          deletedBy
          cascadeChildCount
        }
      }`,
      {
        pEntityKind: entityKind ?? null,
        pLimit: limit ?? null,
        pOffset: offset ?? null,
      },
      auth,
    );
    return (data.listTrashEntitiesList ?? []).map((item) => ({
      id: item.id,
      entityKind: item.entityKind as EntityKind,
      code: item.code,
      name: item.name,
      status: item.status,
      createdBy: item.createdBy,
      deletedAt: item.deletedAt,
      deletedBy: item.deletedBy ?? null,
      cascadeChildCount: item.cascadeChildCount,
    }));
  }

  async purgeEntity(
    entityId: string,
    auth: AuthSessionContext,
  ): Promise<PurgeEntityResult> {
    const data = await this.execute<{
      purgeEntity: {
        result: {
          purged_ids: string[];
          purged_count: number;
        };
      };
    }>(
      `mutation PurgeEntity($input: PurgeEntityInput!) {
        purgeEntity(input: $input) {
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
    const res = data.purgeEntity?.result;
    return {
      purgedIds: res?.purged_ids ?? [],
      purgedCount: res?.purged_count ?? 0,
    };
  }

  async getCurrentParticipant(
    auth: AuthSessionContext,
  ): Promise<Participant | null> {
    if (auth.role === "studio_anon") {
      return null;
    }
    const data = await this.execute<{
      currentParticipant: Participant | null;
    }>(
      `query GetCurrentParticipant {
        currentParticipant {
          ${PARTICIPANT_FIELDS}
        }
      }`,
      {},
      auth,
    );
    return data.currentParticipant ?? null;
  }
}
