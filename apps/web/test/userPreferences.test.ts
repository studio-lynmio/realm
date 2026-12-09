import { beforeEach, describe, expect, it } from "vitest";
import {
  getDefaultShowTaskOperationTooltips,
  loadShowTaskOperationTooltips,
  SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY,
  saveShowTaskOperationTooltips,
} from "../src/domain/userPreferences";

describe("userPreferences", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("returns false for studio_admin and studio_director, true for studio_artist and studio_anon by default", () => {
    expect(getDefaultShowTaskOperationTooltips("studio_admin")).toBe(false);
    expect(getDefaultShowTaskOperationTooltips("studio_director")).toBe(false);
    expect(getDefaultShowTaskOperationTooltips("studio_artist")).toBe(true);
    expect(getDefaultShowTaskOperationTooltips("studio_anon")).toBe(true);
  });

  it("loads default when localStorage has no entry", () => {
    expect(loadShowTaskOperationTooltips("studio_admin")).toBe(false);
    expect(loadShowTaskOperationTooltips("studio_artist")).toBe(true);
  });

  it("persists and loads explicit override in localStorage", () => {
    saveShowTaskOperationTooltips(true);
    expect(
      window.localStorage.getItem(SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY),
    ).toBe("true");
    expect(loadShowTaskOperationTooltips("studio_admin")).toBe(true);

    saveShowTaskOperationTooltips(false);
    expect(
      window.localStorage.getItem(SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY),
    ).toBe("false");
    expect(loadShowTaskOperationTooltips("studio_artist")).toBe(false);
  });
});
