import { describe, expect, it } from "vitest";
import {
  computeOutlinerTableMinWidth,
  getOutlinerColumnWidths,
  getOutlinerNameMinWidth,
} from "../src/ui/outliner/outlinerTypes";

describe("outlinerTypes column widths and table minWidth", () => {
  it("allocates sufficient width for actions in compact and standard modes", () => {
    const compactWidths = getOutlinerColumnWidths(true);
    const standardWidths = getOutlinerColumnWidths(false);

    expect(compactWidths.actions).toBeGreaterThanOrEqual(134);
    expect(standardWidths.actions).toBeGreaterThanOrEqual(140);
  });

  it("calculates minimum name column width correctly", () => {
    expect(getOutlinerNameMinWidth(true)).toBe(260);
    expect(getOutlinerNameMinWidth(false)).toBe(320);
  });

  it("computes table min-width aggregating visible columns and taking custom sizing or default minimums", () => {
    const colWidths = getOutlinerColumnWidths(true);
    const visibleColumnIds = ["name", "owner", "status", "actions"];

    const minWidthDefault = computeOutlinerTableMinWidth({
      visibleColumnIds,
      colWidths,
      compact: true,
    });

    // 260 (name) + 114 (owner) + 125 (status) + 134 (actions) = 633
    expect(minWidthDefault).toBe(
      260 + colWidths.owner + colWidths.status + colWidths.actions,
    );

    // With custom sizing on name smaller than minWidth, enforces minWidth
    const minWidthSmallCustom = computeOutlinerTableMinWidth({
      visibleColumnIds,
      colWidths,
      columnSizing: { name: 150, owner: 80 },
      compact: true,
    });
    expect(minWidthSmallCustom).toBe(
      260 + 80 + colWidths.status + colWidths.actions,
    );

    // With custom sizing larger than minWidth, respects custom width
    const minWidthLargeCustom = computeOutlinerTableMinWidth({
      visibleColumnIds,
      colWidths,
      columnSizing: { name: 400, owner: 80 },
      compact: true,
    });
    expect(minWidthLargeCustom).toBe(
      400 + 80 + colWidths.status + colWidths.actions,
    );
  });
});
