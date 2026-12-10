import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  OUTLINER_COLUMN_SIZING_STORAGE_KEY,
  useOutlinerTableState,
} from "../src/ui/outliner/useOutlinerTableState";

describe("useOutlinerTableState", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("produces explicit false for omitted columns while keeping name always true", () => {
    const { result } = renderHook(() =>
      useOutlinerTableState({
        visibleColumns: ["owner", "status", "priority", "dates"],
      }),
    );

    expect(result.current.columnVisibility).toEqual({
      name: true,
      owner: true,
      status: true,
      priority: true,
      dates: true,
      actions: false,
      estimate: false,
      source: false,
    });
  });

  it("sets all 7 non-name columns to false when visibleColumns is empty (Outline / Organize preset)", () => {
    const { result } = renderHook(() =>
      useOutlinerTableState({
        visibleColumns: [],
      }),
    );

    expect(result.current.columnVisibility).toEqual({
      name: true,
      owner: false,
      status: false,
      actions: false,
      priority: false,
      dates: false,
      estimate: false,
      source: false,
    });
  });

  it("returns { name: true } when visibleColumns is undefined", () => {
    const { result } = renderHook(() => useOutlinerTableState({}));
    expect(result.current.columnVisibility).toEqual({
      name: true,
    });
  });

  it("clears in-memory sizing and removes localStorage key when sizingResetRevision increments", () => {
    const { result, rerender } = renderHook(
      ({ rev }: { rev?: number }) =>
        useOutlinerTableState({
          sizingResetRevision: rev,
        }),
      {
        initialProps: { rev: 0 },
      },
    );

    // Initial mount with rev 0 should not reset if user sizes columns
    act(() => {
      result.current.setColumnSizing({
        owner: 200,
        status: 160,
      });
    });

    expect(result.current.columnSizing).toEqual({
      owner: 200,
      status: 160,
    });
    expect(
      JSON.parse(
        localStorage.getItem(OUTLINER_COLUMN_SIZING_STORAGE_KEY) ?? "{}",
      ),
    ).toEqual({
      owner: 200,
      status: 160,
    });

    // Increment sizingResetRevision (e.g. user resets preset)
    rerender({ rev: 1 });

    expect(result.current.columnSizing).toEqual({});
    expect(localStorage.getItem(OUTLINER_COLUMN_SIZING_STORAGE_KEY)).toBeNull();
  });

  it("skips localStorage entirely when storageKey is null", () => {
    localStorage.setItem(
      OUTLINER_COLUMN_SIZING_STORAGE_KEY,
      JSON.stringify({ owner: 300 }),
    );

    const { result } = renderHook(() =>
      useOutlinerTableState({
        storageKey: null,
      }),
    );

    // Initial sizing is empty, not loaded from localStorage
    expect(result.current.columnSizing).toEqual({});

    // Updating sizing does not overwrite localStorage
    act(() => {
      result.current.setColumnSizing({
        owner: 150,
      });
    });

    expect(result.current.columnSizing).toEqual({ owner: 150 });
    expect(
      JSON.parse(
        localStorage.getItem(OUTLINER_COLUMN_SIZING_STORAGE_KEY) ?? "{}",
      ),
    ).toEqual({ owner: 300 });
  });
});
