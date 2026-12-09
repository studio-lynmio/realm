import { beforeEach, describe, expect, it } from "vitest";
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
        includeOwnerOps: true,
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
        includeOwnerOps: true,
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
        includeOwnerOps: true,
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
        rules: [{ field: "availability", operator: "=", value: "remaining" }],
      },
      showDescriptions: false,
      dimUnavailable: true,
      dimFinalized: true,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
      showContextBadge: true,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "manual",
      sortDir: "desc",
      monochromeBullets: false,
      actionsColumnConfig: {
        includeHumanTaskOps: true,
        includeOwnerOps: true,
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
        includeOwnerOps: true,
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
});
