import skosConcepts from "../../../../ontology/generated/skos-concepts.json";

export const TASK_FUNCTIONAL_CLASSES = [
  "writing",
  "concept_design",
  "storyboarding",
  "previs",
  "modeling",
  "rigging",
  "lookdev",
  "layout",
  "animation",
  "mocap_cleanup",
  "lighting",
  "fx",
  "rendering",
  "editorial",
  "conform_finish",
  "titles_graphics",
  "audio_post",
  "dailies_packaging",
  "distribution",
  "tool_dev",
  "pipeline_td",
  "shader_rd",
  "ci_automation",
  "web_maintenance",
  "server_ops",
  "backup_security",
  "compositing",
  "review",
] as const;

export type TaskFunctionalClass = (typeof TASK_FUNCTIONAL_CLASSES)[number];

export const TASK_STRUCTURAL_CLASSES = [
  "abstract_task",
  "user_task",
  "manual_task",
  "service_task",
  "script_task",
  "business_rule_task",
  "send_task",
  "receive_task",
  "milestone",
] as const;

export type TaskStructuralClass = (typeof TASK_STRUCTURAL_CLASSES)[number];

export const SERVICE_CONNECTOR_TYPES = [
  "mail",
  "http",
  "shell",
  "dmn_decision",
  "case",
  "send_event",
  "external_worker",
  "ai_agent",
  "rag_vector",
  "a2a_agent",
] as const;

export type ServiceConnectorType = (typeof SERVICE_CONNECTOR_TYPES)[number];

export type ServiceConnectorGroup =
  | "Integration"
  | "Orchestration"
  | "Messaging"
  | "Async Compute"
  | "AI / LLM";

export interface ServiceConnectorMeta {
  type: ServiceConnectorType;
  prefLabel: string;
  group: ServiceConnectorGroup;
  description: string;
}

export const SERVICE_CONNECTOR_GROUPS: Record<
  ServiceConnectorGroup,
  readonly ServiceConnectorType[]
> = {
  Integration: ["mail", "http", "shell"],
  Orchestration: ["dmn_decision", "case"],
  Messaging: ["send_event"],
  "Async Compute": ["external_worker"],
  "AI / LLM": ["ai_agent", "rag_vector", "a2a_agent"],
};

// Build maps from skos-concepts.json
const taskFunctionalLabels = new Map<string, string>();
const taskStructuralLabels = new Map<string, string>();
const serviceConnectorLabels = new Map<string, string>();

for (const item of skosConcepts) {
  if (
    item.scheme_iri === "https://lynmio.com/ontology/TaskFunctionalClassScheme"
  ) {
    taskFunctionalLabels.set(item.notation, item.pref_label);
  } else if (item.scheme_iri === "https://lynmio.com/ontology/TaskTypeScheme") {
    taskStructuralLabels.set(item.notation, item.pref_label);
  } else if (
    item.scheme_iri ===
    "https://lynmio.com/ontology/ServiceTaskImplementationScheme"
  ) {
    serviceConnectorLabels.set(item.notation, item.pref_label);
  }
}

export function getTaskFunctionalClassPrefLabel(value?: string | null): string {
  if (!value) return "";
  return taskFunctionalLabels.get(value) ?? value;
}

export function getTaskStructuralClassPrefLabel(value?: string | null): string {
  if (!value) return "";
  if (value === "task")
    return taskStructuralLabels.get("abstract_task") ?? "Abstract Task";
  return taskStructuralLabels.get(value) ?? value;
}

export function getServiceConnectorPrefLabel(value?: string | null): string {
  if (!value) return "";
  return serviceConnectorLabels.get(value) ?? value;
}

export const SERVICE_CONNECTOR_METADATA: readonly ServiceConnectorMeta[] = [
  {
    type: "mail",
    prefLabel: getServiceConnectorPrefLabel("mail"),
    group: "Integration",
    description:
      "Send transactional or notification emails via SMTP / mail provider.",
  },
  {
    type: "http",
    prefLabel: getServiceConnectorPrefLabel("http"),
    group: "Integration",
    description: "Execute HTTP/REST API requests.",
  },
  {
    type: "shell",
    prefLabel: getServiceConnectorPrefLabel("shell"),
    group: "Integration",
    description:
      "Execute OS shell scripts/commands via isolated runner/worker.",
  },
  {
    type: "dmn_decision",
    prefLabel: getServiceConnectorPrefLabel("dmn_decision"),
    group: "Orchestration",
    description: "Invoke a DMN decision table and bind output variables.",
  },
  {
    type: "case",
    prefLabel: getServiceConnectorPrefLabel("case"),
    group: "Orchestration",
    description:
      "Start or link a CMMN Case instance for adaptive production workflows.",
  },
  {
    type: "send_event",
    prefLabel: getServiceConnectorPrefLabel("send_event"),
    group: "Messaging",
    description: "Emit structured events to an external event bus/channel.",
  },
  {
    type: "external_worker",
    prefLabel: getServiceConnectorPrefLabel("external_worker"),
    group: "Async Compute",
    description: "Enqueue work for an external asynchronous worker pool.",
  },
  {
    type: "ai_agent",
    prefLabel: getServiceConnectorPrefLabel("ai_agent"),
    group: "AI / LLM",
    description: "Invoke an LLM + tool-calling agent connector.",
  },
  {
    type: "rag_vector",
    prefLabel: getServiceConnectorPrefLabel("rag_vector"),
    group: "AI / LLM",
    description:
      "Query or upsert embeddings against a vector database connector.",
  },
  {
    type: "a2a_agent",
    prefLabel: getServiceConnectorPrefLabel("a2a_agent"),
    group: "AI / LLM",
    description:
      "Delegate/collaborate with an external agent via A2A protocol connector.",
  },
];
