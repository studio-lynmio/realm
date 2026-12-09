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

  it("exports built-in cognitive presets conforming to SDD 005", () => {
    expect(BUILT_IN_VIEW_PRESET_LIST).toHaveLength(4);
    expect(BUILT_IN_VIEW_PRESETS.engage.options).toEqual({
      groupBy: "status",
      visibility: "available",
      showArchived: false,
      showClosed: false,
      showDescriptions: true,
      dimUnavailable: true,
      showContextBadge: true,
      showDependencyBadges: false,
      showSubtaskBadge: true,
      sortBy: "priority",
      sortDir: "desc",
      monochromeBullets: false,
    });

    expect(BUILT_IN_VIEW_PRESETS.triage.options).toEqual({
      groupBy: "status",
      visibility: "remaining",
      showArchived: false,
      showClosed: false,
      showDescriptions: true,
      dimUnavailable: true,
      showContextBadge: true,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "manual",
      sortDir: "desc",
      monochromeBullets: false,
    });

    expect(BUILT_IN_VIEW_PRESETS.organize.options).toEqual({
      groupBy: "context",
      visibility: "remaining",
      showArchived: false,
      showClosed: false,
      showDescriptions: true,
      dimUnavailable: false,
      showContextBadge: true,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "manual",
      sortDir: "desc",
      monochromeBullets: true,
    });

    expect(BUILT_IN_VIEW_PRESETS.reflect.options).toEqual({
      groupBy: "context",
      visibility: "completed",
      showArchived: false,
      showClosed: true,
      showDescriptions: false,
      dimUnavailable: false,
      showContextBadge: false,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "completed_at",
      sortDir: "desc",
      monochromeBullets: false,
    });
  });

  it("checks whether ViewOptions matches a preset exactly", () => {
    const engageOptions = BUILT_IN_VIEW_PRESETS.engage.options;
    expect(
      doesViewOptionsMatchPreset({ ...engageOptions }, engageOptions),
    ).toBe(true);

    // Any deviation results in false
    expect(
      doesViewOptionsMatchPreset(
        { ...engageOptions, showDescriptions: false },
        engageOptions,
      ),
    ).toBe(false);

    expect(
      doesViewOptionsMatchPreset(
        { ...engageOptions, visibility: "remaining" },
        engageOptions,
      ),
    ).toBe(false);

    expect(
      doesViewOptionsMatchPreset(
        { ...engageOptions, groupBy: "context" },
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
    expect(presets).toHaveLength(4);
    expect(presets.map((p) => p.id)).toEqual([
      "engage",
      "triage",
      "organize",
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
    expect(withCustom).toHaveLength(5);
    const customItem = withCustom.find((p) => p.id === "preset-planning");
    expect(customItem).toBeDefined();
    expect(customItem?.name).toBe("Planning");
    expect(customItem?.isBuiltIn).toBe(false);
    expect(customItem?.options.groupBy).toBe("assignee");
  });
});
