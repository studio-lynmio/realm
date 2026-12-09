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
  name: string;
  description?: string | null;
  bpmnProcessId: string;
  version: number;
  status: WorkflowDefinitionStatus;
  bpmnXml: string;
  publishedAt?: string | null;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowInstance {
  id: string;
  definitionId: string;
  contextId?: string | null;
  subjectEntityId?: string | null;
  status: WorkflowInstanceStatus;
  startedBy: string;
  startedAt: string;
  completedAt?: string | null;
  executionSummary?: WorkflowExecutionSummary | null;
  errorDetail?: Record<string, unknown> | null;
  lockVersion: number | string;
}

export interface WorkflowTaskBinding {
  id: string;
  instanceId: string;
  taskId: string;
  bpmnElementId: string;
  bpmnElementType: string;
  bindingStatus: WorkflowBindingStatus;
  waitingForSignal?: string | null;
  createdAt: string;
  updatedAt: string;
}
