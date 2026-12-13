import type { ResolvedExternalLinkView } from "../ExternalLinksControl";
import type {
  ActionsColumnConfig,
  StatusColumnConfig,
  TaskActionDescriptor,
} from "./outlinerTypes";

const FORWARD_ACTION_FALLBACK = new Set([
  "activate",
  "resume",
  "start",
  "approve_review",
  "complete",
]);

const FORWARD_SORT_ORDER_FALLBACK: Record<string, number> = {
  activate: 10,
  resume: 12,
  start: 15,
  approve_review: 16,
  complete: 18,
};

export interface OutlinerActionRoutingInput {
  visibleColumns: ReadonlySet<string>;
  actionsColumnConfig: ActionsColumnConfig;
  statusColumnConfig: StatusColumnConfig;
  capabilities: {
    hasTaskActions: boolean;
    hasSourceActions: boolean;
  };
}

export interface OutlinerActionRoutingPlan {
  actionsCol: {
    humanTaskOps: boolean;
    assignmentOps: boolean;
    sourceOps: boolean;
    displayStyle: "split" | "menu";
  };
  statusCol: {
    humanTaskOps: boolean;
    assignmentOps: boolean;
  };
  ownerCol: {
    assignmentOps: boolean;
  };
  bulletFallback: {
    enabled: boolean;
    humanTaskOps: boolean;
    assignmentOps: boolean;
  };
}

export function resolveOutlinerActionRouting(
  input: OutlinerActionRoutingInput,
): OutlinerActionRoutingPlan {
  const {
    visibleColumns,
    actionsColumnConfig,
    statusColumnConfig,
    capabilities,
  } = input;

  const isStatusVisible = visibleColumns.has("status");
  const isOwnerVisible = visibleColumns.has("owner");
  const isSourceVisible = visibleColumns.has("source");
  const dedupe = actionsColumnConfig.hideWhenColumnVisible;

  const actionsHumanTaskOps =
    capabilities.hasTaskActions &&
    actionsColumnConfig.includeHumanTaskOps &&
    !(dedupe && isStatusVisible);

  const actionsAssignmentOps =
    capabilities.hasTaskActions &&
    (actionsColumnConfig.ownerOpsScope === "always" ||
      (actionsColumnConfig.ownerOpsScope === "auto" &&
        actionsColumnConfig.includeAssignmentOps &&
        !(dedupe && isOwnerVisible)));

  const actionsSourceOps =
    capabilities.hasSourceActions &&
    actionsColumnConfig.includeSourceOps &&
    !(dedupe && isSourceVisible);

  const statusAssignmentOps =
    capabilities.hasTaskActions &&
    (statusColumnConfig.ownerOpsScope === "always" ||
      (statusColumnConfig.ownerOpsScope === "auto" && !isOwnerVisible));

  const bulletEnabled =
    capabilities.hasTaskActions && !isStatusVisible && !isOwnerVisible;

  return {
    actionsCol: {
      humanTaskOps: actionsHumanTaskOps,
      assignmentOps: actionsAssignmentOps,
      sourceOps: actionsSourceOps,
      displayStyle: actionsColumnConfig.displayStyle,
    },
    statusCol: {
      humanTaskOps: capabilities.hasTaskActions,
      assignmentOps: statusAssignmentOps,
    },
    ownerCol: {
      assignmentOps: capabilities.hasTaskActions,
    },
    bulletFallback: {
      enabled: bulletEnabled,
      humanTaskOps: bulletEnabled,
      assignmentOps: bulletEnabled,
    },
  };
}

export type PrimarySplitTrigger =
  | {
      kind: "task_op";
      action: TaskActionDescriptor;
      label: string;
    }
  | {
      kind: "source_open";
      url: string;
      isCustomScheme: boolean;
      label: string;
    }
  | {
      kind: "source_open_menu";
      label: string;
    }
  | {
      kind: "source_paste";
      label: string;
    }
  | {
      kind: "menu";
      label: "More Actions";
    };

export interface PrimarySplitTriggerInput {
  actionsCol: OutlinerActionRoutingPlan["actionsCol"];
  actions: readonly TaskActionDescriptor[];
  resolvedLinks: readonly ResolvedExternalLinkView[];
  editable: boolean;
}

export function resolvePrimarySplitTrigger(
  input: PrimarySplitTriggerInput,
): PrimarySplitTrigger {
  const { actionsCol, actions, resolvedLinks, editable } = input;

  if (actionsCol.displayStyle === "menu") {
    return { kind: "menu", label: "More Actions" };
  }

  const enabledActions = actions.filter((a) => !a.disabled);

  if (actionsCol.humanTaskOps) {
    const forwardCandidates = enabledActions
      .filter(
        (a) => a.isForwardAction ?? FORWARD_ACTION_FALLBACK.has(a.operation),
      )
      .sort((a, b) => {
        const orderA =
          a.uiSortOrder ?? FORWARD_SORT_ORDER_FALLBACK[a.operation] ?? 999;
        const orderB =
          b.uiSortOrder ?? FORWARD_SORT_ORDER_FALLBACK[b.operation] ?? 999;
        return orderA - orderB;
      });
    const primaryOp = forwardCandidates[0];
    if (primaryOp) {
      return {
        kind: "task_op",
        action: primaryOp,
        label: primaryOp.label,
      };
    }
  }

  if (actionsCol.assignmentOps) {
    const claimOp = enabledActions.find((a) => a.operation === "claim");
    if (claimOp) {
      return {
        kind: "task_op",
        action: claimOp,
        label: claimOp.label,
      };
    }
  }

  if (actionsCol.sourceOps) {
    if (resolvedLinks.length === 1) {
      const link = resolvedLinks[0];
      if (link) {
        return {
          kind: "source_open",
          url: link.href,
          isCustomScheme: link.isCustomScheme,
          label: `Open in ${link.appName}`,
        };
      }
    }
    if (resolvedLinks.length > 1) {
      return {
        kind: "source_open_menu",
        label: `Open… (${resolvedLinks.length})`,
      };
    }
    if (editable) {
      return {
        kind: "source_paste",
        label: "Paste source",
      };
    }
  }

  return { kind: "menu", label: "More Actions" };
}
