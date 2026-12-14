import type { AuthSessionContext } from "../clients/clientTypes";
import {
  buildAuthHeaders,
  type GraphqlResponse,
} from "../clients/graphqlFragments";
import type {
  CreateWorkflowDefinitionInput,
  ListWorkflowInstancesFilter,
  StartWorkflowInstanceInput,
  UpdateWorkflowDefinitionInput,
  WorkflowAsyncJob,
  WorkflowConnectorCatalog,
  WorkflowDefinition,
  WorkflowEngineOperationResult,
  WorkflowExecutionSummary,
  WorkflowInstance,
  WorkflowTaskBinding,
  WorkflowValidationResult,
} from "./types";

interface RawWorkflowDefinition {
  rowId: string;
  key: string;
  version: number;
  name: string;
  description?: string | null;
  bpmnXml: string;
  status: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

interface RawWorkflowInstance {
  rowId: string;
  definitionId: string;
  contextId?: string | null;
  subjectEntityId?: string | null;
  status: string;
  executionSummary?: WorkflowExecutionSummary | null;
  errorDetail?: Record<string, unknown> | null;
  lockVersion: number | string;
  startedBy: string;
  startedAt: string;
  completedAt?: string | null;
}

interface RawWorkflowTaskBinding {
  rowId: string;
  instanceId: string;
  spiffTaskId: string;
  bpmnElementId: string;
  realmTaskId: string;
  formSchema?: Record<string, unknown> | null;
  bindingStatus: string;
}

function normalizeDefinition(raw: RawWorkflowDefinition): WorkflowDefinition {
  return {
    id: raw.rowId,
    key: raw.key,
    bpmnProcessId: raw.key,
    version: raw.version,
    name: raw.name,
    description: raw.description,
    bpmnXml: raw.bpmnXml,
    status: raw.status as WorkflowDefinition["status"],
    createdBy: raw.createdBy,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function normalizeInstance(raw: RawWorkflowInstance): WorkflowInstance {
  return {
    id: raw.rowId,
    definitionId: raw.definitionId,
    contextId: raw.contextId,
    subjectEntityId: raw.subjectEntityId,
    status: raw.status as WorkflowInstance["status"],
    executionSummary: raw.executionSummary,
    errorDetail: raw.errorDetail,
    lockVersion: raw.lockVersion,
    startedBy: raw.startedBy,
    startedAt: raw.startedAt,
    completedAt: raw.completedAt,
  };
}

function normalizeBinding(raw: RawWorkflowTaskBinding): WorkflowTaskBinding {
  return {
    id: raw.rowId,
    instanceId: raw.instanceId,
    realmTaskId: raw.realmTaskId,
    spiffTaskId: raw.spiffTaskId,
    bpmnElementId: raw.bpmnElementId,
    formSchema: raw.formSchema,
    bindingStatus: raw.bindingStatus as WorkflowTaskBinding["bindingStatus"],
  };
}

async function executeGraphql<TData>(
  query: string,
  variables: Record<string, unknown>,
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<TData> {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const headers = buildAuthHeaders(auth);
  const res = await fetch(`${cleanBase}/graphql`, {
    method: "POST",
    headers,
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(
      `GraphQL request failed with HTTP ${res.status}: ${errorText}`,
    );
  }

  const json = (await res.json()) as GraphqlResponse<TData>;
  if (json.errors && json.errors.length > 0) {
    throw new Error(
      json.errors.map((e: { message: string }) => e.message).join("; "),
    );
  }
  if (!json.data) {
    throw new Error("GraphQL response missing data field");
  }

  return json.data;
}

export async function listWorkflowDefinitions(
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<WorkflowDefinition[]> {
  const query = `
    query ListWorkflowDefinitions {
      v1WorkflowDefinitionsList(orderBy: [CREATED_AT_DESC]) {
        rowId
        key
        version
        name
        description
        bpmnXml
        status
        createdBy
        createdAt
        updatedAt
      }
    }
  `;
  const data = await executeGraphql<{
    v1WorkflowDefinitionsList: RawWorkflowDefinition[];
  }>(query, {}, auth, baseUrl);
  return (data.v1WorkflowDefinitionsList ?? []).map(normalizeDefinition);
}

export async function createWorkflowDefinition(
  input: CreateWorkflowDefinitionInput,
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<WorkflowDefinition> {
  const query = `
    mutation CreateWorkflowDefinition($input: CreateWorkflowDefinitionInput!) {
      createWorkflowDefinition(input: $input) {
        result {
          rowId
          key
          version
          name
          description
          bpmnXml
          status
          createdBy
          createdAt
          updatedAt
        }
      }
    }
  `;
  const variables = {
    input: {
      pKey: input.key,
      pName: input.name,
      pDescription: input.description ?? null,
      pBpmnXml: input.bpmnXml,
    },
  };
  const data = await executeGraphql<{
    createWorkflowDefinition?: { result?: RawWorkflowDefinition | null } | null;
  }>(query, variables, auth, baseUrl);
  const result = data.createWorkflowDefinition?.result;
  if (!result) {
    throw new Error("createWorkflowDefinition returned null result");
  }
  return normalizeDefinition(result);
}

export async function updateWorkflowDefinition(
  input: UpdateWorkflowDefinitionInput,
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<WorkflowDefinition> {
  const query = `
    mutation UpdateWorkflowDefinition($input: UpdateWorkflowDefinitionInput!) {
      updateWorkflowDefinition(input: $input) {
        result {
          rowId
          key
          version
          name
          description
          bpmnXml
          status
          createdBy
          createdAt
          updatedAt
        }
      }
    }
  `;
  const variables = {
    input: {
      pId: input.id,
      pName: input.name ?? null,
      pBpmnXml: input.bpmnXml ?? null,
      pDescription: input.description ?? null,
    },
  };
  const data = await executeGraphql<{
    updateWorkflowDefinition?: {
      result?: RawWorkflowDefinition | null;
    } | null;
  }>(query, variables, auth, baseUrl);
  const result = data.updateWorkflowDefinition?.result;
  if (!result) {
    throw new Error("updateWorkflowDefinition returned null result");
  }
  return normalizeDefinition(result);
}

export async function publishWorkflowDefinition(
  id: string,
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<WorkflowDefinition> {
  const query = `
    mutation PublishWorkflowDefinition($input: PublishWorkflowDefinitionInput!) {
      publishWorkflowDefinition(input: $input) {
        result {
          rowId
          key
          version
          name
          description
          bpmnXml
          status
          createdBy
          createdAt
          updatedAt
        }
      }
    }
  `;
  const variables = {
    input: {
      pId: id,
    },
  };
  const data = await executeGraphql<{
    publishWorkflowDefinition?: {
      result?: RawWorkflowDefinition | null;
    } | null;
  }>(query, variables, auth, baseUrl);
  const result = data.publishWorkflowDefinition?.result;
  if (!result) {
    throw new Error("publishWorkflowDefinition returned null result");
  }
  return normalizeDefinition(result);
}

export async function archiveWorkflowDefinition(
  id: string,
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<WorkflowDefinition> {
  const query = `
    mutation ArchiveWorkflowDefinition($input: ArchiveWorkflowDefinitionInput!) {
      archiveWorkflowDefinition(input: $input) {
        result {
          rowId
          key
          version
          name
          description
          bpmnXml
          status
          createdBy
          createdAt
          updatedAt
        }
      }
    }
  `;
  const variables = {
    input: {
      pId: id,
    },
  };
  const data = await executeGraphql<{
    archiveWorkflowDefinition?: {
      result?: RawWorkflowDefinition | null;
    } | null;
  }>(query, variables, auth, baseUrl);
  const result = data.archiveWorkflowDefinition?.result;
  if (!result) {
    throw new Error("archiveWorkflowDefinition returned null result");
  }
  return normalizeDefinition(result);
}

export async function listWorkflowInstances(
  auth: AuthSessionContext,
  filter?: ListWorkflowInstancesFilter,
  baseUrl = "",
): Promise<WorkflowInstance[]> {
  const query = `
    query ListWorkflowInstances($condition: V1WorkflowInstanceCondition) {
      v1WorkflowInstancesList(condition: $condition, orderBy: [STARTED_AT_DESC]) {
        rowId
        definitionId
        contextId
        subjectEntityId
        status
        executionSummary
        errorDetail
        lockVersion
        startedBy
        startedAt
        completedAt
      }
    }
  `;
  const condition = filter
    ? {
        definitionId: filter.definitionId,
        contextId: filter.contextId,
        subjectEntityId: filter.subjectEntityId,
        status: filter.status,
      }
    : null;

  const data = await executeGraphql<{
    v1WorkflowInstancesList: RawWorkflowInstance[];
  }>(query, { condition }, auth, baseUrl);
  return (data.v1WorkflowInstancesList ?? []).map(normalizeInstance);
}

export async function getWorkflowTaskBindingByRealmTaskId(
  realmTaskId: string,
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<WorkflowTaskBinding | null> {
  const query = `
    query GetWorkflowTaskBinding($condition: V1WorkflowTaskBindingCondition!) {
      v1WorkflowTaskBindingsList(condition: $condition) {
        rowId
        instanceId
        spiffTaskId
        bpmnElementId
        realmTaskId
        formSchema
        bindingStatus
      }
    }
  `;
  const condition = { realmTaskId };
  const data = await executeGraphql<{
    v1WorkflowTaskBindingsList: RawWorkflowTaskBinding[];
  }>(query, { condition }, auth, baseUrl);
  const binding = data.v1WorkflowTaskBindingsList?.[0];
  return binding ? normalizeBinding(binding) : null;
}

// ---------------------------------------------------------------------------
// Hono /ext/workflows/* Proxy Calls
// ---------------------------------------------------------------------------

export async function validateWorkflowDefinition(
  definitionId: string,
  bpmnXml: string | undefined,
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<WorkflowValidationResult> {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const headers = buildAuthHeaders(auth);
  const body =
    bpmnXml !== undefined
      ? JSON.stringify({ bpmn_xml: bpmnXml })
      : JSON.stringify({});

  const res = await fetch(
    `${cleanBase}/ext/workflows/definitions/${encodeURIComponent(definitionId)}/validate`,
    {
      method: "POST",
      headers,
      body,
    },
  );

  const json = (await res.json().catch(() => ({}))) as WorkflowValidationResult;
  if (!res.ok) {
    return {
      valid: false,
      error: json.error || `HTTP ${res.status}`,
      errors: json.errors,
    };
  }
  return json;
}

export async function startWorkflowInstance(
  input: StartWorkflowInstanceInput,
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<WorkflowEngineOperationResult> {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const headers = buildAuthHeaders(auth);
  const body = JSON.stringify({
    definition_id: input.definitionId,
    context_id: input.contextId ?? null,
    subject_entity_id: input.subjectEntityId ?? null,
    initial_data: input.initialData ?? {},
  });

  const res = await fetch(`${cleanBase}/ext/workflows/instances`, {
    method: "POST",
    headers,
    body,
  });

  const json = (await res
    .json()
    .catch(() => ({}))) as WorkflowEngineOperationResult;
  if (!res.ok) {
    const errorMsg =
      typeof json.error === "string"
        ? json.error
        : `startWorkflowInstance failed with HTTP ${res.status}`;
    throw new Error(errorMsg);
  }
  return json;
}

export async function cancelWorkflowInstance(
  instanceId: string,
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<WorkflowEngineOperationResult> {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const headers = buildAuthHeaders(auth);

  const res = await fetch(
    `${cleanBase}/ext/workflows/instances/${encodeURIComponent(instanceId)}/cancel`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    },
  );

  const json = (await res
    .json()
    .catch(() => ({}))) as WorkflowEngineOperationResult;
  if (!res.ok) {
    const errorMsg =
      typeof json.error === "string"
        ? json.error
        : `cancelWorkflowInstance failed with HTTP ${res.status}`;
    throw new Error(errorMsg);
  }
  return json;
}

export async function signalWorkflowInstance(
  instanceId: string,
  signalName: string,
  payload: Record<string, unknown> | undefined,
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<WorkflowEngineOperationResult> {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const headers = buildAuthHeaders(auth);
  const body = JSON.stringify({
    signal_name: signalName,
    payload: payload ?? {},
  });

  const res = await fetch(
    `${cleanBase}/ext/workflows/instances/${encodeURIComponent(instanceId)}/signal`,
    {
      method: "POST",
      headers,
      body,
    },
  );

  const json = (await res
    .json()
    .catch(() => ({}))) as WorkflowEngineOperationResult;
  if (!res.ok) {
    const errorMsg =
      typeof json.error === "string"
        ? json.error
        : `signalWorkflowInstance failed with HTTP ${res.status}`;
    throw new Error(errorMsg);
  }
  return json;
}

export class WorkflowClient {
  constructor(private readonly baseUrl = "") {}

  listWorkflowDefinitions(auth: AuthSessionContext) {
    return listWorkflowDefinitions(auth, this.baseUrl);
  }

  createWorkflowDefinition(
    input: CreateWorkflowDefinitionInput,
    auth: AuthSessionContext,
  ) {
    return createWorkflowDefinition(input, auth, this.baseUrl);
  }

  updateWorkflowDefinition(
    input: UpdateWorkflowDefinitionInput,
    auth: AuthSessionContext,
  ) {
    return updateWorkflowDefinition(input, auth, this.baseUrl);
  }

  publishWorkflowDefinition(id: string, auth: AuthSessionContext) {
    return publishWorkflowDefinition(id, auth, this.baseUrl);
  }

  archiveWorkflowDefinition(id: string, auth: AuthSessionContext) {
    return archiveWorkflowDefinition(id, auth, this.baseUrl);
  }

  listWorkflowInstances(
    auth: AuthSessionContext,
    filter?: ListWorkflowInstancesFilter,
  ) {
    return listWorkflowInstances(auth, filter, this.baseUrl);
  }

  getWorkflowTaskBindingByRealmTaskId(
    realmTaskId: string,
    auth: AuthSessionContext,
  ) {
    return getWorkflowTaskBindingByRealmTaskId(realmTaskId, auth, this.baseUrl);
  }

  validateWorkflowDefinition(
    definitionId: string,
    bpmnXml: string | undefined,
    auth: AuthSessionContext,
  ) {
    return validateWorkflowDefinition(
      definitionId,
      bpmnXml,
      auth,
      this.baseUrl,
    );
  }

  startWorkflowInstance(
    input: StartWorkflowInstanceInput,
    auth: AuthSessionContext,
  ) {
    return startWorkflowInstance(input, auth, this.baseUrl);
  }

  cancelWorkflowInstance(instanceId: string, auth: AuthSessionContext) {
    return cancelWorkflowInstance(instanceId, auth, this.baseUrl);
  }

  signalWorkflowInstance(
    instanceId: string,
    signalName: string,
    payload: Record<string, unknown> | undefined,
    auth: AuthSessionContext,
  ) {
    return signalWorkflowInstance(
      instanceId,
      signalName,
      payload,
      auth,
      this.baseUrl,
    );
  }

  fetchWorkflowConnectors(
    auth: AuthSessionContext,
    options?: { refresh?: boolean },
  ) {
    return fetchWorkflowConnectors(auth, {
      ...options,
      baseUrl: this.baseUrl,
    });
  }

  listWorkflowAsyncJobs(instanceId: string, auth: AuthSessionContext) {
    return listWorkflowAsyncJobs(instanceId, auth, this.baseUrl);
  }
}

export async function fetchWorkflowConnectors(
  auth: AuthSessionContext,
  options?: { refresh?: boolean; baseUrl?: string },
): Promise<WorkflowConnectorCatalog> {
  const cleanBase = (options?.baseUrl ?? "").replace(/\/$/, "");
  const query = options?.refresh ? "?refresh=1" : "";
  const headers = buildAuthHeaders(auth);
  const res = await fetch(`${cleanBase}/ext/workflows/connectors${query}`, {
    method: "GET",
    headers,
  });
  if (!res.ok) {
    throw new Error(
      `Failed to fetch workflow connectors (HTTP ${res.status}): ${await res.text()}`,
    );
  }
  return (await res.json()) as WorkflowConnectorCatalog;
}

interface RawWorkflowAsyncJob {
  rowId: string;
  instanceId: string;
  spiffTaskId: string;
  bpmnElementId: string;
  hasServiceTaskImplementation: string;
  actionKey: string;
  dispatchMode: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  availableAt?: string | null;
  externalProvider?: string | null;
  externalRunId?: string | null;
  externalLogsUrl?: string | null;
  lastError?: string | null;
  createdAt: string;
  dispatchedAt?: string | null;
  completedAt?: string | null;
}

export async function listWorkflowAsyncJobs(
  instanceId: string,
  auth: AuthSessionContext,
  baseUrl = "",
): Promise<WorkflowAsyncJob[]> {
  const data = await executeGraphql<{
    v1WorkflowAsyncJobsList: RawWorkflowAsyncJob[];
  }>(
    `query ListWorkflowAsyncJobs($instanceId: UUID!) {
      v1WorkflowAsyncJobsList(
        condition: { instanceId: $instanceId }
        orderBy: [CREATED_AT_ASC]
      ) {
        rowId
        instanceId
        spiffTaskId
        bpmnElementId
        hasServiceTaskImplementation
        actionKey
        dispatchMode
        status
        attempts
        maxAttempts
        availableAt
        externalProvider
        externalRunId
        externalLogsUrl
        lastError
        createdAt
        dispatchedAt
        completedAt
      }
    }`,
    { instanceId },
    auth,
    baseUrl,
  );

  return (data.v1WorkflowAsyncJobsList ?? []).map((raw) => ({
    id: raw.rowId,
    instanceId: raw.instanceId,
    spiffTaskId: raw.spiffTaskId,
    bpmnElementId: raw.bpmnElementId,
    hasServiceTaskImplementation: raw.hasServiceTaskImplementation,
    actionKey: raw.actionKey,
    dispatchMode: raw.dispatchMode,
    status: raw.status as WorkflowAsyncJob["status"],
    attempts: raw.attempts,
    maxAttempts: raw.maxAttempts,
    availableAt: raw.availableAt ?? null,
    externalProvider: raw.externalProvider ?? null,
    externalRunId: raw.externalRunId ?? null,
    externalLogsUrl: raw.externalLogsUrl ?? null,
    lastError: raw.lastError ?? null,
    createdAt: raw.createdAt,
    dispatchedAt: raw.dispatchedAt ?? null,
    completedAt: raw.completedAt ?? null,
  }));
}
