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

const iriBySchemeAndNotation = new Map<string, Map<string, string>>();
const notationByIri = new Map<string, string>();
const prefLabelByIri = new Map<string, string>();

for (const item of skosConcepts) {
  notationByIri.set(item.concept_iri, item.notation);
  prefLabelByIri.set(item.concept_iri, item.pref_label);

  let schemeMap = iriBySchemeAndNotation.get(item.scheme_iri);
  if (!schemeMap) {
    schemeMap = new Map<string, string>();
    iriBySchemeAndNotation.set(item.scheme_iri, schemeMap);
  }
  schemeMap.set(item.notation, item.concept_iri);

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

export const TASK_TYPE_SCHEME_IRI =
  "https://lynmio.com/ontology/TaskTypeScheme";
export const TASK_STATUS_SCHEME_IRI =
  "https://lynmio.com/ontology/TaskStatusScheme";
export const TASK_FUNCTIONAL_CLASS_SCHEME_IRI =
  "https://lynmio.com/ontology/TaskFunctionalClassScheme";
export const SERVICE_TASK_IMPLEMENTATION_SCHEME_IRI =
  "https://lynmio.com/ontology/ServiceTaskImplementationScheme";

export function fromSkosConceptIri(value?: string | null): string {
  if (!value) return "";
  return notationByIri.get(value) ?? value;
}

export function toTaskTypeIri(value?: string | null): string {
  if (!value || value === "task") {
    return "https://lynmio.com/ontology/abstract_task";
  }
  if (value.startsWith("https://") || value.startsWith("http://")) {
    return value;
  }
  return (
    iriBySchemeAndNotation.get(TASK_TYPE_SCHEME_IRI)?.get(value) ??
    "https://lynmio.com/ontology/abstract_task"
  );
}

export function toTaskStatusIri(value?: string | null): string {
  if (!value) {
    return "https://lynmio.com/ontology/task_status_created";
  }
  if (value.startsWith("https://") || value.startsWith("http://")) {
    return value;
  }
  return (
    iriBySchemeAndNotation.get(TASK_STATUS_SCHEME_IRI)?.get(value) ??
    `https://lynmio.com/ontology/task_status_${value}`
  );
}

export function toTaskFunctionalClassIri(value?: string | null): string | null {
  if (!value) return null;
  if (value.startsWith("https://") || value.startsWith("http://")) {
    return value;
  }
  return (
    iriBySchemeAndNotation.get(TASK_FUNCTIONAL_CLASS_SCHEME_IRI)?.get(value) ??
    null
  );
}

export function toServiceTaskImplementationIri(
  value?: string | null,
): string | null {
  if (!value) return null;
  if (value.startsWith("https://") || value.startsWith("http://")) {
    return value;
  }
  return (
    iriBySchemeAndNotation
      .get(SERVICE_TASK_IMPLEMENTATION_SCHEME_IRI)
      ?.get(value) ?? null
  );
}

export function fromTaskTypeIri(value?: string | null): TaskStructuralClass {
  const notation = fromSkosConceptIri(value);
  if (!notation || notation === "task") return "abstract_task";
  return notation as TaskStructuralClass;
}

export function getTaskFunctionalClassPrefLabel(value?: string | null): string {
  if (!value) return "";
  if (prefLabelByIri.has(value)) return prefLabelByIri.get(value) ?? value;
  return taskFunctionalLabels.get(value) ?? value;
}

export function getTaskStructuralClassPrefLabel(value?: string | null): string {
  if (!value) return "";
  if (prefLabelByIri.has(value)) return prefLabelByIri.get(value) ?? value;
  if (value === "task")
    return taskStructuralLabels.get("abstract_task") ?? "Abstract Task";
  return taskStructuralLabels.get(value) ?? value;
}

export function getServiceConnectorPrefLabel(value?: string | null): string {
  if (!value) return "";
  if (prefLabelByIri.has(value)) return prefLabelByIri.get(value) ?? value;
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
