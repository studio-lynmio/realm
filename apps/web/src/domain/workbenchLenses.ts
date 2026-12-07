export type WorkDomainId =
  | "opm"
  | "discovery"
  | "assets"
  | "shots"
  | "gtm_ops"
  | "engineering"
  | "ontology";

export interface PerspectiveTarget {
  kind: "task" | "asset" | "context";
  view?: "outliner" | "grid" | "kanban" | "calendar";
  taskTypes?: readonly string[];
  taskKinds?: readonly string[];
  contextTypes?: readonly string[];
}

export interface PerspectiveSpec {
  id: string;
  label: string;
  status: "ready" | "placeholder";
  placeholderNote?: string;
  target?: PerspectiveTarget;
}

export interface WorkDomainSpec {
  id: WorkDomainId;
  label: string;
  placement: "primary" | "bottom";
  perspectives: readonly PerspectiveSpec[];
}

export const WORK_DOMAINS: readonly WorkDomainSpec[] = [
  {
    id: "opm",
    label: "OPM",
    placement: "primary",
    perspectives: [
      {
        id: "opm_calendar",
        label: "Timeline & Calendar",
        status: "ready",
        target: { kind: "task", view: "calendar" },
      },
      {
        id: "opm_projects",
        label: "Projects",
        status: "ready",
        target: { kind: "context", view: "grid", contextTypes: ["project"] },
      },
      {
        id: "opm_milestones",
        label: "Milestones",
        status: "ready",
        target: { kind: "task", view: "outliner", taskKinds: ["milestone"] },
      },
      {
        id: "opm_roadmap",
        label: "OPM Roadmap",
        status: "placeholder",
        placeholderNote: "Pending Ontology: cross-project OPM stage & KPIs",
      },
    ],
  },
  {
    id: "discovery",
    label: "Discovery",
    placement: "primary",
    perspectives: [
      {
        id: "discovery_proposals",
        label: "Ideas & Proposals",
        status: "placeholder",
        placeholderNote:
          "Pending Ontology: discovery entity / stage schema TBD",
      },
    ],
  },
  {
    id: "assets",
    label: "Assets",
    placement: "primary",
    perspectives: [
      {
        id: "assets_all",
        label: "All Assets",
        status: "ready",
        target: { kind: "asset", view: "grid" },
      },
      {
        id: "assets_tasks",
        label: "Asset Tasks",
        status: "ready",
        target: {
          kind: "task",
          view: "outliner",
          taskTypes: ["modeling", "rigging", "lookdev"],
        },
      },
    ],
  },
  {
    id: "shots",
    label: "Shots",
    placement: "primary",
    perspectives: [
      {
        id: "shots_contexts",
        label: "Episodes & Shots",
        status: "ready",
        target: {
          kind: "context",
          view: "grid",
          contextTypes: ["episode", "sequence", "shot"],
        },
      },
      {
        id: "shots_tasks",
        label: "Shot Tasks",
        status: "ready",
        target: {
          kind: "task",
          view: "outliner",
          taskTypes: [
            "layout",
            "animation",
            "mocap_cleanup",
            "lighting",
            "fx",
            "rendering",
            "compositing",
          ],
        },
      },
    ],
  },
  {
    id: "gtm_ops",
    label: "GTM & Ops",
    placement: "primary",
    perspectives: [
      {
        id: "gtm_distribution",
        label: "Distribution Tasks",
        status: "ready",
        target: {
          kind: "task",
          view: "outliner",
          taskTypes: ["distribution"],
        },
      },
      {
        id: "gtm_campaigns",
        label: "Campaigns & Ops",
        status: "placeholder",
        placeholderNote: "Pending Ontology: GTM/Ops task taxonomy TBD",
      },
    ],
  },
  {
    id: "engineering",
    label: "Engineering",
    placement: "primary",
    perspectives: [
      {
        id: "eng_service_tasks",
        label: "Service Tasks",
        status: "ready",
        target: { kind: "task", view: "outliner", taskKinds: ["service_task"] },
      },
      {
        id: "eng_pipeline_tools",
        label: "Pipeline Tools",
        status: "placeholder",
        placeholderNote: "Pending Ontology: TD/TA tool & pipeline taxonomy TBD",
      },
    ],
  },
  {
    id: "ontology",
    label: "Ontology",
    placement: "bottom",
    perspectives: [
      {
        id: "ontology_tasks",
        label: "Tasks",
        status: "ready",
        target: { kind: "task", view: "outliner" },
      },
      {
        id: "ontology_assets",
        label: "Assets",
        status: "ready",
        target: { kind: "asset", view: "grid" },
      },
      {
        id: "ontology_contexts",
        label: "Contexts",
        status: "ready",
        target: { kind: "context", view: "grid" },
      },
    ],
  },
];

const DOMAIN_BY_ID = new Map<WorkDomainId, WorkDomainSpec>(
  WORK_DOMAINS.map((domain) => [domain.id, domain]),
);

export function isWorkDomainId(
  value: string | null | undefined,
): value is WorkDomainId {
  return (
    value !== null &&
    value !== undefined &&
    DOMAIN_BY_ID.has(value as WorkDomainId)
  );
}

export function getWorkDomain(id: WorkDomainId): WorkDomainSpec {
  return DOMAIN_BY_ID.get(id) ?? WORK_DOMAINS[WORK_DOMAINS.length - 1]!;
}

export function findPerspective(
  domainId: WorkDomainId,
  perspectiveId: string | null | undefined,
): PerspectiveSpec | undefined {
  const domain = getWorkDomain(domainId);
  if (!perspectiveId) {
    return domain.perspectives[0];
  }
  return domain.perspectives.find((p) => p.id === perspectiveId);
}

export function defaultPerspectiveIdForKind(
  kind: "task" | "asset" | "context",
): string {
  switch (kind) {
    case "task":
      return "ontology_tasks";
    case "asset":
      return "ontology_assets";
    case "context":
      return "ontology_contexts";
  }
}
