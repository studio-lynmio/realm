export const LYNMIO_MODDLE_NAMESPACE =
  "https://lynmio.com/schema/bpmn/1.0" as const;

export type WorkflowDefinitionStatus = "draft" | "published" | "archived";

export type WorkflowInstanceStatus =
  | "running"
  | "waiting"
  | "completed"
  | "failed"
  | "cancelled";

export type WorkflowBindingStatus =
  | "active"
  | "completed"
  | "failed"
  | "skipped"
  | "cancelled";

export interface WorkflowExecutionSummary {
  completedElementIds: string[];
  activeElementIds: string[];
  waitingElementIds: string[];
  erroredElementIds: string[];
  loopCounts: Record<string, number>;
}

export interface WorkflowDefinition {
  id: string;
  key: string;
  name: string;
  description?: string | null | undefined;
  bpmnProcessId?: string | undefined;
  version: number;
  status: WorkflowDefinitionStatus;
  bpmnXml: string;
  createdBy?: string | undefined;
  publishedAt?: string | null | undefined;
  archivedAt?: string | null | undefined;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowInstance {
  id: string;
  definitionId: string;
  contextId?: string | null | undefined;
  subjectEntityId?: string | null | undefined;
  status: WorkflowInstanceStatus;
  startedBy: string;
  startedAt: string;
  completedAt?: string | null | undefined;
  executionSummary?: WorkflowExecutionSummary | null | undefined;
  errorDetail?: Record<string, unknown> | null | undefined;
  lockVersion: number | string;
}

export interface WorkflowTaskBinding {
  id: string;
  instanceId: string;
  realmTaskId: string;
  spiffTaskId: string;
  bpmnElementId: string;
  bpmnElementType?: string | undefined;
  formSchema?: Record<string, unknown> | null | undefined;
  bindingStatus: WorkflowBindingStatus;
  waitingForSignal?: string | null | undefined;
  createdAt?: string | undefined;
  updatedAt?: string | undefined;
}

export interface CreateWorkflowDefinitionInput {
  key: string;
  name: string;
  description?: string | null | undefined;
  bpmnXml: string;
}

export interface UpdateWorkflowDefinitionInput {
  id: string;
  name?: string | null | undefined;
  description?: string | null | undefined;
  bpmnXml?: string | null | undefined;
}

export interface ListWorkflowInstancesFilter {
  definitionId?: string | undefined;
  contextId?: string | undefined;
  subjectEntityId?: string | undefined;
  status?: WorkflowInstanceStatus | undefined;
}

export interface StartWorkflowInstanceInput {
  definitionId: string;
  contextId?: string | null | undefined;
  subjectEntityId?: string | null | undefined;
  initialData?: Record<string, unknown> | undefined;
}

export interface WorkflowValidationDiagnostic {
  elementId?: string | undefined;
  message: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors?: WorkflowValidationDiagnostic[] | undefined;
  error?: string | undefined;
}

export interface WorkflowEngineOperationResult {
  instanceId?: string | undefined;
  status?: string | undefined;
  [key: string]: unknown;
}

export interface WorkflowConnectorDescriptor {
  actionKey: string;
  scriptPath: string;
  summary: string;
  description: string;
  workerTag: string;
  dispatchMode: "sync" | "async";
  inputSchema: {
    type?: string;
    properties?: Record<string, Record<string, unknown>>;
    required?: string[];
    [key: string]: unknown;
  };
}

export interface WorkflowConnectorCatalog {
  provider: "windmill" | "local";
  degraded: boolean;
  connectors: WorkflowConnectorDescriptor[];
}

export type WorkflowAsyncJobStatus =
  | "pending"
  | "running"
  | "dispatched"
  | "completed"
  | "failed"
  | "cancelled";

export interface WorkflowAsyncJob {
  id: string;
  instanceId: string;
  spiffTaskId: string;
  bpmnElementId: string;
  hasServiceTaskImplementation: string;
  actionKey: string;
  dispatchMode: string;
  status: WorkflowAsyncJobStatus;
  attempts: number;
  maxAttempts: number;
  availableAt?: string | null | undefined;
  externalProvider?: string | null | undefined;
  externalRunId?: string | null | undefined;
  externalLogsUrl?: string | null | undefined;
  lastError?: string | null | undefined;
  createdAt: string;
  dispatchedAt?: string | null | undefined;
  completedAt?: string | null | undefined;
}
