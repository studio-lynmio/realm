import { beforeEach, describe, expect, it } from "vitest";
import { evaluateTaskFilterGroup } from "../src/domain/taskFilterEngine";
import type { Relationship, Task } from "../src/domain/types";
import {
  BUILT_IN_VIEW_PRESET_LIST,
  BUILT_IN_VIEW_PRESETS,
  doesViewOptionsMatchPreset,
  GLOBAL_VIEW_PRESETS_SCOPE_KEY,
  loadActivePresetId,
  resolveAllViewPresets,
  saveActivePresetId,
} from "../src/domain/viewPresets";
import { DEFAULT_VIEW_OPTIONS } from "../src/domain/viewSettings";

describe("domain/viewPresets", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("exports built-in cognitive presets conforming to SDD 005 (5+1 Focus/Engage/Organize/Triage/Reflect)", () => {
    expect(BUILT_IN_VIEW_PRESET_LIST).toHaveLength(5);
    expect(BUILT_IN_VIEW_PRESET_LIST.map((p) => p.id)).toEqual([
      "focus",
      "engage",
      "organize",
      "triage",
      "reflect",
    ]);

    expect(BUILT_IN_VIEW_PRESETS.focus.options).toEqual({
      groupBy: "status",
      filter: {
        combinator: "and",
        rules: [
          { field: "availability", operator: "=", value: "available" },
          { field: "actualOwner", operator: "=", value: "$me" },
        ],
      },
      showDescriptions: true,
      dimUnavailable: true,
      dimFinalized: true,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
      showContextBadge: true,
      showDependencyBadges: false,
      showSubtaskBadge: true,
      sortBy: "priority",
      sortDir: "desc",
      monochromeBullets: false,
      actionsColumnConfig: {
        includeHumanTaskOps: true,
        includeAssignmentOps: true,
        includeSourceOps: true,
        hideWhenColumnVisible: true,
        ownerOpsScope: "auto",
        displayStyle: "split",
      },
      statusColumnConfig: {
        ownerOpsScope: "auto",
      },
    });

    expect(BUILT_IN_VIEW_PRESETS.engage.options).toEqual({
      groupBy: "status",
      filter: {
        combinator: "and",
        rules: [{ field: "availability", operator: "=", value: "remaining" }],
      },
      showDescriptions: true,
      dimUnavailable: true,
      dimFinalized: true,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
      showContextBadge: true,
      showDependencyBadges: false,
      showSubtaskBadge: true,
      sortBy: "manual",
      sortDir: "desc",
      monochromeBullets: false,
      actionsColumnConfig: {
        includeHumanTaskOps: true,
        includeAssignmentOps: true,
        includeSourceOps: true,
        hideWhenColumnVisible: true,
        ownerOpsScope: "auto",
        displayStyle: "split",
      },
      statusColumnConfig: {
        ownerOpsScope: "auto",
      },
    });

    expect(BUILT_IN_VIEW_PRESETS.organize.options).toEqual({
      groupBy: "context",
      filter: {
        combinator: "and",
        rules: [],
      },
      showDescriptions: true,
      dimUnavailable: false,
      dimFinalized: true,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
      showContextBadge: true,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "manual",
      sortDir: "desc",
      monochromeBullets: true,
      actionsColumnConfig: {
        includeHumanTaskOps: true,
        includeAssignmentOps: true,
        includeSourceOps: true,
        hideWhenColumnVisible: true,
        ownerOpsScope: "auto",
        displayStyle: "split",
      },
      statusColumnConfig: {
        ownerOpsScope: "auto",
      },
    });

    expect(BUILT_IN_VIEW_PRESETS.triage.options).toEqual({
      groupBy: "status",
      filter: {
        combinator: "and",
        rules: [
          { field: "availability", operator: "=", value: "remaining" },
          {
            combinator: "or",
            rules: [
              { field: "lifecyclePhase", operator: "=", value: "initial" },
              {
                field: "dependency",
                operator: "in",
                value: ["blocked", "blocking"],
              },
              { field: "dueAt", operator: "<=", value: "next_48h" },
            ],
          },
        ],
      },
      showDescriptions: false,
      dimUnavailable: false,
      dimFinalized: true,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
      showContextBadge: true,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "priority",
      sortDir: "desc",
      monochromeBullets: false,
      actionsColumnConfig: {
        includeHumanTaskOps: true,
        includeAssignmentOps: true,
        includeSourceOps: true,
        hideWhenColumnVisible: true,
        ownerOpsScope: "auto",
        displayStyle: "split",
      },
      statusColumnConfig: {
        ownerOpsScope: "auto",
      },
    });

    expect(BUILT_IN_VIEW_PRESETS.reflect.options).toEqual({
      groupBy: "context",
      filter: {
        combinator: "and",
        rules: [{ field: "lifecyclePhase", operator: "=", value: "final" }],
      },
      showDescriptions: false,
      dimUnavailable: false,
      dimFinalized: false,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
      showContextBadge: false,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "completed_at",
      sortDir: "desc",
      monochromeBullets: false,
      actionsColumnConfig: {
        includeHumanTaskOps: true,
        includeAssignmentOps: true,
        includeSourceOps: true,
        hideWhenColumnVisible: true,
        ownerOpsScope: "auto",
        displayStyle: "split",
      },
      statusColumnConfig: {
        ownerOpsScope: "auto",
      },
    });

    // Assert that no two built-in presets have identical options
    const presets = Object.values(BUILT_IN_VIEW_PRESETS);
    for (let i = 0; i < presets.length; i++) {
      for (let j = i + 1; j < presets.length; j++) {
        const first = presets[i];
        const second = presets[j];
        expect(first).toBeDefined();
        expect(second).toBeDefined();
        if (first && second) {
          expect(
            first.options,
            `Preset ${first.id} and ${second.id} should not have identical options`,
          ).not.toEqual(second.options);
        }
      }
    }
  });

  it("checks whether ViewOptions matches a preset exactly", () => {
    const focusOptions = BUILT_IN_VIEW_PRESETS.focus.options;
    expect(doesViewOptionsMatchPreset({ ...focusOptions }, focusOptions)).toBe(
      true,
    );

    // Any deviation results in false
    expect(
      doesViewOptionsMatchPreset(
        { ...focusOptions, showDescriptions: false },
        focusOptions,
      ),
    ).toBe(false);

    expect(
      doesViewOptionsMatchPreset(
        {
          ...focusOptions,
          filter: {
            combinator: "and",
            rules: [
              { field: "availability", operator: "=", value: "remaining" },
            ],
          },
        },
        focusOptions,
      ),
    ).toBe(false);

    expect(
      doesViewOptionsMatchPreset(
        { ...focusOptions, groupBy: "context" },
        focusOptions,
      ),
    ).toBe(false);

    const engageOptions = BUILT_IN_VIEW_PRESETS.engage.options;
    expect(
      doesViewOptionsMatchPreset({ ...engageOptions }, engageOptions),
    ).toBe(true);
    expect(
      doesViewOptionsMatchPreset(
        { ...engageOptions, sortBy: "priority" },
        engageOptions,
      ),
    ).toBe(false);

    // Reflect preset tolerates sortDir toggle without unmatching
    const reflectOptions = BUILT_IN_VIEW_PRESETS.reflect.options;
    expect(
      doesViewOptionsMatchPreset(
        { ...reflectOptions, sortDir: "asc" },
        reflectOptions,
      ),
    ).toBe(true);
  });

  it("loads and saves activePresetId to localStorage with fallback", () => {
    expect(loadActivePresetId()).toBe("custom");

    saveActivePresetId("focus");
    expect(loadActivePresetId()).toBe("focus");

    saveActivePresetId("engage");
    expect(loadActivePresetId()).toBe("engage");

    saveActivePresetId("triage");
    expect(loadActivePresetId()).toBe("triage");

    saveActivePresetId("custom");
    expect(loadActivePresetId()).toBe("custom");

    saveActivePresetId("preset-sprint-1");
    expect(loadActivePresetId()).toBe("preset-sprint-1");
  });

  it("resolves built-in and custom global presets from viewConfigs", () => {
    const emptyRecords: Array<{ scopeKey: string; config: unknown }> = [];
    const presets = resolveAllViewPresets(emptyRecords);
    expect(presets).toHaveLength(5);
    expect(presets.map((p) => p.id)).toEqual([
      "focus",
      "engage",
      "organize",
      "triage",
      "reflect",
    ]);

    const customRecords = [
      {
        scopeKey: GLOBAL_VIEW_PRESETS_SCOPE_KEY,
        config: {
          presets: [
            {
              id: "preset-planning",
              name: "Planning",
              options: {
                ...DEFAULT_VIEW_OPTIONS,
                groupBy: "assignee",
              },
            },
          ],
        },
      },
    ];

    const withCustom = resolveAllViewPresets(customRecords);
    expect(withCustom).toHaveLength(6);
    const customItem = withCustom.find((p) => p.id === "preset-planning");
    expect(customItem).toBeDefined();
    expect(customItem?.name).toBe("Planning");
    expect(customItem?.isBuiltIn).toBe(false);
    expect(customItem?.options.groupBy).toBe("assignee");
  });

  it("BUILT_IN_VIEW_PRESETS.triage filters initial, blocked, blocking, and due <= next_48h, excluding plain suspended", () => {
    const NOW = new Date("2026-12-09T12:00:00Z");

    const makeTask = (overrides: Partial<Task> = {}): Task => ({
      id: "task-1",
      entityKind: "task",
      code: "TSK-01",
      name: "Task 01",
      description: "",
      status: "ready",
      hasTaskFunctionalClass: "https://lynmio.com/ontology/animation",
      hasTaskType: "https://lynmio.com/ontology/abstract_task",
      hasServiceTaskImplementation: null,
      priority: "medium",
      assigneeId: null,
      contextId: null,
      startAt: null,
      deferUntil: null,
      plannedAt: null,
      dueAt: null,
      completedAt: null,
      estimatedHours: null,
      actualHours: null,
      frameRange: null,
      sortOrder: 1000,
      customData: {},
      isSkipable: false,
      suspendUntil: null,
      outputData: null,
      faultName: null,
      faultData: null,
      createdBy: "usr-admin",
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
      deletedAt: null,
      archivedAt: null,
      ...overrides,
    });

    const tInitial = makeTask({
      id: "t-init",
      status: "created",
    });

    // 2. Blocked task (ready, depends on unfinished)
    const tUpstream = makeTask({
      id: "t-up",
      status: "ready",
    });
    const tBlocked = makeTask({
      id: "t-blocked",
      status: "ready",
    });

    // 3. Due soon task (ready, due in 24h)
    const tDueSoon = makeTask({
      id: "t-due",
      status: "ready",
      dueAt: "2026-12-10T12:00:00Z",
    });

    // 4. Plain suspended task without blockers or due date -> should be EXCLUDED
    const tSuspendedPlain = makeTask({
      id: "t-susp-plain",
      status: "suspended_ready",
    });

    // 5. Suspended task that IS blocking a downstream task -> should match
    const tSuspendedBlocking = makeTask({
      id: "t-susp-block",
      status: "suspended_ready",
    });
    const tDownstreamOfSusp = makeTask({
      id: "t-down-susp",
      status: "ready",
    });

    // 6. Completed task (terminal) -> excluded because availability = remaining
    const tCompleted = makeTask({
      id: "t-completed",
      status: "completed",
    });

    const relationships: Relationship[] = [
      {
        id: "r1",
        sourceId: "t-blocked",
        targetId: "t-up",
        relationshipType: "DEPENDS_ON",
        metadata: {},
        createdBy: "usr",
        createdAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "r2",
        sourceId: "t-down-susp",
        targetId: "t-susp-block",
        relationshipType: "DEPENDS_ON",
        metadata: {},
        createdBy: "usr",
        createdAt: "2026-12-01T00:00:00Z",
      },
    ];

    const allTasks: Task[] = [
      tInitial,
      tUpstream,
      tBlocked,
      tDueSoon,
      tSuspendedPlain,
      tSuspendedBlocking,
      tDownstreamOfSusp,
      tCompleted,
    ];

    const evalCtx = {
      allTasks,
      relationships,
      now: NOW,
      currentActorId: "usr",
    };

    const matched = allTasks.filter((t) =>
      evaluateTaskFilterGroup(
        t,
        BUILT_IN_VIEW_PRESETS.triage.options.filter,
        evalCtx,
      ),
    );

    const matchedIds = matched.map((t) => t.id);

    // Must include initial
    expect(matchedIds).toContain("t-init");
    // Must include blocked task
    expect(matchedIds).toContain("t-blocked");
    // Must include blocking task
    expect(matchedIds).toContain("t-up");
    // Must include due <= next_48h task
    expect(matchedIds).toContain("t-due");
    // Must include suspended task that is blocking
    expect(matchedIds).toContain("t-susp-block");

    // Must EXCLUDE plain suspended task
    expect(matchedIds).not.toContain("t-susp-plain");
    // Must EXCLUDE completed task
    expect(matchedIds).not.toContain("t-completed");

    // Verify dimUnavailable is false in Triage preset
    expect(BUILT_IN_VIEW_PRESETS.triage.options.dimUnavailable).toBe(false);
  });
});
