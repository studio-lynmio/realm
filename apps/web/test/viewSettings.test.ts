import { describe, expect, it } from "vitest";
import {
  buildCollapsedTasksStorageKey,
  buildGlobalColumnPresetsScopeKey,
  buildLegacyViewScopeKey,
  buildViewScopeKey,
  DEFAULT_VIEW_OPTIONS,
  diffViewOptions,
  normalizeViewSettings,
  OUTLINER_COLUMN_OPTIONS,
  resolveGlobalColumnPresets,
} from "../src/domain/viewSettings";

describe("domain/viewSettings", () => {
  it("builds modern and legacy view scope keys correctly", () => {
    expect(buildViewScopeKey("tasks", "active", "ctx-1", "outliner")).toBe(
      "context:ctx-1:outliner",
    );
    expect(buildViewScopeKey("tasks", "active", null, "grid")).toBe(
      "tasks:active:grid",
    );
    expect(buildLegacyViewScopeKey("tasks", "active", "ctx-1")).toBe(
      "context:ctx-1",
    );
    expect(buildLegacyViewScopeKey("tasks", "active", null)).toBe(
      "tasks:active",
    );
    expect(buildGlobalColumnPresetsScopeKey("outliner")).toBe(
      "global:column_presets:outliner",
    );
  });

  it("builds per-user per-context collapsed task storage key", () => {
    expect(
      buildCollapsedTasksStorageKey(
        { sub: "usr-42", role: "lead" },
        "tasks",
        "active",
        "ctx-project-a",
      ),
    ).toBe("realm.collapsedTasks.usr-42.context:ctx-project-a");

    expect(
      buildCollapsedTasksStorageKey(
        { sub: null, role: "admin" },
        "tasks",
        "all",
        null,
      ),
    ).toBe("realm.collapsedTasks.admin.tasks:all");
  });

  it("normalizes view settings and handles legacy showNotes fallback", () => {
    const normalizedDefault = normalizeViewSettings(null);
    expect(normalizedDefault).toEqual(DEFAULT_VIEW_OPTIONS);

    const legacy = normalizeViewSettings({
      groupBy: "priority",
      showNotes: true,
      dimUnavailable: false,
    });
    expect(legacy.groupBy).toBe("priority");
    expect(legacy.showDescriptions).toBe(true);
    expect(legacy.dimUnavailable).toBe(false);

    const modern = normalizeViewSettings({
      showDescriptions: false,
      showNotes: true,
      showClosed: true,
      showContextBadge: false,
      sortBy: "priority",
      sortDir: "asc",
      monochromeBullets: true,
    });
    // showDescriptions takes precedence over showNotes
    expect(modern.showDescriptions).toBe(false);
    expect(modern.filter).toBeDefined();
    expect(modern.showContextBadge).toBe(false);
    expect(modern.sortBy).toBe("priority");
    expect(modern.sortDir).toBe("asc");
    expect(modern.monochromeBullets).toBe(true);
  });

  it("diffs view options accurately", () => {
    const source = {
      ...DEFAULT_VIEW_OPTIONS,
      showDescriptions: true,
      dimFinalized: true,
    };
    const target = {
      ...DEFAULT_VIEW_OPTIONS,
      showDescriptions: false,
      dimFinalized: true,
    };
    const diff = diffViewOptions(source, target);
    expect(diff).toHaveLength(1);
    expect(diff[0]?.key).toBe("showDescriptions");
    expect(diff[0]?.sourceValue).toBe(true);
    expect(diff[0]?.targetValue).toBe(false);
  });

  it("resolves global column presets from records with fallback and preserves isDefault: true on built-ins", () => {
    const fallbackPresets = resolveGlobalColumnPresets([], "outliner");
    expect(fallbackPresets).toHaveLength(4);
    expect(fallbackPresets[0]?.id).toBe("default");
    expect(fallbackPresets[0]?.visibleColumns).toContain("status");
    expect(fallbackPresets.every((p) => p.isDefault === true)).toBe(true);

    const customPresets = [
      {
        id: "compact",
        name: "Compact",
        visibleColumns: ["status", "priority"],
      },
      // Saved preset for a built-in ID that lacks isDefault in saved JSON
      {
        id: "focus",
        name: "My Focus",
        visibleColumns: ["actions", "dates"],
      },
    ];
    const resolved = resolveGlobalColumnPresets(
      [
        {
          scopeKey: "global:column_presets:outliner",
          config: { presets: customPresets },
        },
      ],
      "outliner",
    );
    expect(resolved[0]).toEqual(customPresets[0]);
    expect(resolved[0]?.isDefault).toBeUndefined();
    // Built-in "focus" should retain isDefault: true even when loaded from saved record
    const focusPreset = resolved.find((p) => p.id === "focus");
    expect(focusPreset?.isDefault).toBe(true);
    expect(focusPreset?.name).toBe("My Focus");

    expect(resolved.map((p) => p.id)).toEqual([
      "compact",
      "focus",
      "default",
      "outline",
      "reflect",
    ]);
  });

  it("verifies canonical OUTLINER_COLUMN_OPTIONS places actions rightmost, includes estimate, and excludes ghost code", () => {
    const ids = OUTLINER_COLUMN_OPTIONS.map((c) => c.id);
    expect(ids).toEqual([
      "name",
      "owner",
      "status",
      "priority",
      "dates",
      "estimate",
      "source",
      "actions",
    ]);
    expect(ids).not.toContain("code");
    expect(ids).toContain("estimate");

    const defaultPreset = resolveGlobalColumnPresets([], "outliner").find(
      (p) => p.id === "default",
    );
    expect(defaultPreset?.visibleColumns).toEqual([
      "owner",
      "status",
      "priority",
      "dates",
      "actions",
    ]);
  });
});
