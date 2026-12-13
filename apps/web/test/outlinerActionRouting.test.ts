import { describe, expect, it } from "vitest";
import type { ResolvedExternalLink } from "../src/domain/externalLinks";
import {
  DEFAULT_VIEW_OPTIONS,
  normalizeViewSettings,
} from "../src/domain/viewSettings";
import {
  resolveOutlinerActionRouting,
  resolvePrimarySplitTrigger,
} from "../src/ui/outliner/outlinerActionRouting";
import type { TaskActionDescriptor } from "../src/ui/outliner/outlinerTypes";

describe("outlinerActionRouting", () => {
  const baseActionsConfig = {
    includeHumanTaskOps: true,
    includeAssignmentOps: true,
    includeSourceOps: true,
    hideWhenColumnVisible: true,
    ownerOpsScope: "auto" as const,
    displayStyle: "split" as const,
  };

  const baseStatusConfig = {
    ownerOpsScope: "auto" as const,
  };

  const baseCapabilities = {
    hasTaskActions: true,
    hasSourceActions: true,
  };

  it("Default / Modal (owner, status, priority, dates, actions): keeps Status interactive and routes Source into More Actions", () => {
    const plan = resolveOutlinerActionRouting({
      visibleColumns: new Set([
        "owner",
        "status",
        "priority",
        "dates",
        "actions",
      ]),
      actionsColumnConfig: baseActionsConfig,
      statusColumnConfig: baseStatusConfig,
      capabilities: baseCapabilities,
    });

    expect(plan.statusCol).toEqual({
      humanTaskOps: true,
      assignmentOps: false,
    });
    expect(plan.ownerCol).toEqual({ assignmentOps: true });
    expect(plan.actionsCol).toEqual({
      humanTaskOps: false,
      assignmentOps: false,
      sourceOps: true,
      displayStyle: "split",
    });
    expect(plan.bulletFallback.enabled).toBe(false);
  });

  it("Focus (priority, dates, actions): routes HumanTask, Assignment, and Source into More Actions and enables bulletFallback", () => {
    const plan = resolveOutlinerActionRouting({
      visibleColumns: new Set(["priority", "dates", "actions"]),
      actionsColumnConfig: baseActionsConfig,
      statusColumnConfig: baseStatusConfig,
      capabilities: baseCapabilities,
    });

    expect(plan.actionsCol).toEqual({
      humanTaskOps: true,
      assignmentOps: true,
      sourceOps: true,
      displayStyle: "split",
    });
    expect(plan.bulletFallback).toEqual({
      enabled: true,
      humanTaskOps: true,
      assignmentOps: true,
    });
  });

  it("All-Visible (+source) with hideWhenColumnVisible: true deduplicates all three from More Actions", () => {
    const plan = resolveOutlinerActionRouting({
      visibleColumns: new Set([
        "owner",
        "status",
        "source",
        "priority",
        "dates",
        "actions",
      ]),
      actionsColumnConfig: baseActionsConfig,
      statusColumnConfig: baseStatusConfig,
      capabilities: baseCapabilities,
    });

    expect(plan.actionsCol).toEqual({
      humanTaskOps: false,
      assignmentOps: false,
      sourceOps: false,
      displayStyle: "split",
    });
  });

  it("hideWhenColumnVisible: false keeps all enabled ops in More Actions even when columns are visible", () => {
    const plan = resolveOutlinerActionRouting({
      visibleColumns: new Set(["owner", "status", "source", "actions"]),
      actionsColumnConfig: {
        ...baseActionsConfig,
        hideWhenColumnVisible: false,
      },
      statusColumnConfig: baseStatusConfig,
      capabilities: baseCapabilities,
    });

    expect(plan.actionsCol).toEqual({
      humanTaskOps: true,
      assignmentOps: true,
      sourceOps: true,
      displayStyle: "split",
    });
  });

  it("respects ownerOpsScope: always | never and includeSourceOps: false", () => {
    const alwaysPlan = resolveOutlinerActionRouting({
      visibleColumns: new Set(["owner", "status", "actions"]),
      actionsColumnConfig: {
        ...baseActionsConfig,
        ownerOpsScope: "always",
        includeSourceOps: false,
      },
      statusColumnConfig: { ownerOpsScope: "always" },
      capabilities: baseCapabilities,
    });
    expect(alwaysPlan.actionsCol.assignmentOps).toBe(true);
    expect(alwaysPlan.actionsCol.sourceOps).toBe(false);
    expect(alwaysPlan.statusCol.assignmentOps).toBe(true);

    const neverPlan = resolveOutlinerActionRouting({
      visibleColumns: new Set(["actions"]),
      actionsColumnConfig: {
        ...baseActionsConfig,
        ownerOpsScope: "never",
      },
      statusColumnConfig: { ownerOpsScope: "never" },
      capabilities: baseCapabilities,
    });
    expect(neverPlan.actionsCol.assignmentOps).toBe(false);
    expect(neverPlan.statusCol.assignmentOps).toBe(false);
  });

  it("resolvePrimarySplitTrigger follows HumanTask -> Claim -> Source (1/N/0) -> More Actions priority chain", () => {
    const startOp: TaskActionDescriptor = {
      key: "start",
      operation: "start",
      label: "Start",
      group: "lifecycle",
      actionScope: "status",
      requiresInput: false,
    };
    const claimOp: TaskActionDescriptor = {
      key: "claim",
      operation: "claim",
      label: "Claim",
      group: "coordination",
      actionScope: "owner",
      requiresInput: false,
    };
    const oneLink: ResolvedExternalLink[] = [
      {
        id: "1",
        appName: "Notion",
        displayLabel: "Notion",
        href: "https://notion.so/1",
        isCustomScheme: false,
      },
    ];
    const twoLinks: ResolvedExternalLink[] = [
      ...oneLink,
      {
        id: "2",
        appName: "GitHub",
        displayLabel: "GitHub",
        href: "https://github.com/1",
        isCustomScheme: false,
      },
    ];

    expect(
      resolvePrimarySplitTrigger({
        actionsCol: {
          humanTaskOps: true,
          assignmentOps: true,
          sourceOps: true,
          displayStyle: "split",
        },
        actions: [claimOp, startOp],
        resolvedLinks: oneLink,
        editable: true,
      }).label,
    ).toBe("Start");

    expect(
      resolvePrimarySplitTrigger({
        actionsCol: {
          humanTaskOps: false,
          assignmentOps: true,
          sourceOps: true,
          displayStyle: "split",
        },
        actions: [claimOp, startOp],
        resolvedLinks: oneLink,
        editable: true,
      }).label,
    ).toBe("Claim");

    expect(
      resolvePrimarySplitTrigger({
        actionsCol: {
          humanTaskOps: false,
          assignmentOps: false,
          sourceOps: true,
          displayStyle: "split",
        },
        actions: [],
        resolvedLinks: oneLink,
        editable: true,
      }),
    ).toEqual({
      kind: "source_open",
      url: "https://notion.so/1",
      isCustomScheme: false,
      label: "Open in Notion",
    });

    expect(
      resolvePrimarySplitTrigger({
        actionsCol: {
          humanTaskOps: false,
          assignmentOps: false,
          sourceOps: true,
          displayStyle: "split",
        },
        actions: [],
        resolvedLinks: [
          {
            id: "km-1",
            appName: "Antigravity",
            displayLabel: "Antigravity",
            href: "kmtrigger://macro=123",
            isCustomScheme: true,
          },
        ],
        editable: true,
      }),
    ).toEqual({
      kind: "source_open",
      url: "kmtrigger://macro=123",
      isCustomScheme: true,
      label: "Open in Antigravity",
    });

    expect(
      resolvePrimarySplitTrigger({
        actionsCol: {
          humanTaskOps: false,
          assignmentOps: false,
          sourceOps: true,
          displayStyle: "split",
        },
        actions: [],
        resolvedLinks: twoLinks,
        editable: true,
      }).label,
    ).toBe("Open… (2)");

    expect(
      resolvePrimarySplitTrigger({
        actionsCol: {
          humanTaskOps: false,
          assignmentOps: false,
          sourceOps: true,
          displayStyle: "split",
        },
        actions: [],
        resolvedLinks: [],
        editable: true,
      }).label,
    ).toBe("Paste source");

    expect(
      resolvePrimarySplitTrigger({
        actionsCol: {
          humanTaskOps: true,
          assignmentOps: true,
          sourceOps: true,
          displayStyle: "menu",
        },
        actions: [startOp],
        resolvedLinks: oneLink,
        editable: true,
      }).label,
    ).toBe("More Actions");
  });

  it("normalizeViewSettings migrates legacy includeOwnerOps to includeAssignmentOps", () => {
    const normalizedFalse = normalizeViewSettings(
      {
        actionsColumnConfig: {
          includeHumanTaskOps: true,
          includeOwnerOps: false,
          includeSourceOps: true,
          hideWhenColumnVisible: true,
          ownerOpsScope: "auto",
          displayStyle: "split",
        } as never,
      },
      DEFAULT_VIEW_OPTIONS,
    );
    expect(normalizedFalse.actionsColumnConfig?.includeAssignmentOps).toBe(
      false,
    );

    const normalizedPreferred = normalizeViewSettings(
      {
        actionsColumnConfig: {
          includeHumanTaskOps: true,
          includeAssignmentOps: true,
          includeOwnerOps: false,
          includeSourceOps: true,
          hideWhenColumnVisible: true,
          ownerOpsScope: "auto",
          displayStyle: "split",
        } as never,
      },
      DEFAULT_VIEW_OPTIONS,
    );
    expect(normalizedPreferred.actionsColumnConfig?.includeAssignmentOps).toBe(
      true,
    );
  });
});
