import type { LensDefinition } from "./types";

export type CoreWorkDomainId =
  | "opm"
  | "creative_development"
  | "asset_creation"
  | "shot_creation"
  | "post_production"
  | "rnd"
  | "ontology";

export type LegacyWorkDomainId =
  | "discovery"
  | "assets"
  | "shots"
  | "gtm_ops"
  | "engineering";

export type WorkDomainId = CoreWorkDomainId | LegacyWorkDomainId | string;

export interface PerspectiveTarget {
  kind: "task" | "asset" | "context";
  view?: "outliner" | "grid" | "kanban" | "calendar";
  taskTypes?: readonly string[];
  taskStructuralClasses?: readonly string[];
  contextTypes?: readonly string[];
  unassignedOnly?: boolean;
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
        id: "opm_all_tasks",
        label: "All Tasks",
        status: "ready",
        target: { kind: "task", view: "outliner" },
      },
      {
        id: "opm_no_context",
        label: "No Context",
        status: "ready",
        target: { kind: "task", view: "outliner", unassignedOnly: true },
      },
    ],
  },
  {
    id: "creative_development",
    label: "Creative Dev",
    placement: "primary",
    perspectives: [
      {
        id: "creative_dev_tasks",
        label: "All Tasks",
        status: "ready",
        target: { kind: "task", view: "outliner" },
      },
      {
        id: "creative_dev_assets",
        label: "Assets",
        status: "ready",
        target: { kind: "asset", view: "grid" },
      },
      {
        id: "creative_dev_contexts",
        label: "Contexts",
        status: "ready",
        target: { kind: "context", view: "outliner" },
      },
    ],
  },
  {
    id: "asset_creation",
    label: "Asset Creation",
    placement: "primary",
    perspectives: [
      {
        id: "asset_creation_tasks",
        label: "All Tasks",
        status: "ready",
        target: { kind: "task", view: "outliner" },
      },
      {
        id: "asset_creation_assets",
        label: "All Assets",
        status: "ready",
        target: { kind: "asset", view: "grid" },
      },
    ],
  },
  {
    id: "shot_creation",
    label: "Shot Creation",
    placement: "primary",
    perspectives: [
      {
        id: "shot_creation_tasks",
        label: "All Shot Tasks",
        status: "ready",
        target: { kind: "task", view: "outliner" },
      },
      {
        id: "shot_creation_contexts",
        label: "All Contexts",
        status: "ready",
        target: { kind: "context", view: "outliner" },
      },
    ],
  },
  {
    id: "post_production",
    label: "Post Production",
    placement: "primary",
    perspectives: [
      {
        id: "post_production_tasks",
        label: "All Tasks",
        status: "ready",
        target: { kind: "task", view: "outliner" },
      },
      {
        id: "post_production_assets",
        label: "Cuts & Masters",
        status: "ready",
        target: { kind: "asset", view: "grid" },
      },
      {
        id: "post_production_contexts",
        label: "Contexts",
        status: "ready",
        target: { kind: "context", view: "outliner" },
      },
    ],
  },
  {
    id: "rnd",
    label: "R&D",
    placement: "primary",
    perspectives: [
      {
        id: "rnd_tasks",
        label: "All Tasks",
        status: "ready",
        target: { kind: "task", view: "outliner" },
      },
      {
        id: "rnd_assets",
        label: "Tools & Configs",
        status: "ready",
        target: { kind: "asset", view: "grid" },
      },
      {
        id: "rnd_service_tasks",
        label: "Service Tasks",
        status: "ready",
        target: {
          kind: "task",
          view: "outliner",
          taskStructuralClasses: ["service_task"],
        },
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
        target: { kind: "context", view: "outliner" },
      },
    ],
  },
];

export const LEGACY_DOMAIN_MAP: Record<string, CoreWorkDomainId> = {
  discovery: "creative_development",
  assets: "asset_creation",
  shots: "shot_creation",
  gtm_ops: "post_production",
  engineering: "rnd",
};

export function buildWorkDomainFromLens(lens: LensDefinition): WorkDomainSpec {
  return {
    id: lens.lensKey,
    label: lens.displayName,
    placement: "primary",
    perspectives: [
      {
        id: `${lens.lensKey}_tasks`,
        label: "All Tasks",
        status: "ready",
        target: { kind: "task", view: "outliner" },
      },
      {
        id: `${lens.lensKey}_assets`,
        label: "Assets",
        status: "ready",
        target: { kind: "asset", view: "grid" },
      },
      {
        id: `${lens.lensKey}_contexts`,
        label: "Contexts",
        status: "ready",
        target: { kind: "context", view: "outliner" },
      },
    ],
  };
}

const DOMAIN_BY_ID = new Map<string, WorkDomainSpec>(
  WORK_DOMAINS.map((domain) => [domain.id, domain]),
);

export function isWorkDomainId(
  value: string | null | undefined,
  extraDomains?: readonly WorkDomainSpec[],
): value is WorkDomainId {
  if (value === null || value === undefined) {
    return false;
  }
  if (DOMAIN_BY_ID.has(value) || value in LEGACY_DOMAIN_MAP) {
    return true;
  }
  if (extraDomains?.some((d) => d.id === value)) {
    return true;
  }
  return false;
}

export function getWorkDomain(
  id: WorkDomainId,
  extraDomains?: readonly WorkDomainSpec[],
): WorkDomainSpec {
  const normalizedId = LEGACY_DOMAIN_MAP[id] ?? id;
  const standard = DOMAIN_BY_ID.get(normalizedId);
  if (standard) {
    return standard;
  }
  const extra = extraDomains?.find((d) => d.id === id || d.id === normalizedId);
  if (extra) {
    return extra;
  }
  return WORK_DOMAINS[WORK_DOMAINS.length - 1]!;
}

export function findPerspective(
  domainId: WorkDomainId,
  perspectiveId: string | null | undefined,
  extraDomains?: readonly WorkDomainSpec[],
): PerspectiveSpec | undefined {
  const domain = getWorkDomain(domainId, extraDomains);
  if (!perspectiveId) {
    return domain.perspectives[0];
  }
  return (
    domain.perspectives.find((p) => p.id === perspectiveId) ??
    domain.perspectives[0]
  );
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
