import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  describePieSectorPath,
  resolveStatusGlyph,
  STATUS_GLYPH_REGISTRY,
  StatusGlyph,
} from "../src/ui/status-glyph";

describe("StatusGlyph algorithmic boolean-composed engine", () => {
  it("computes continuous clockwise pie sector paths", () => {
    expect(describePieSectorPath(10, 10, 5, 0)).toBe("");
    const q1 = describePieSectorPath(10, 10, 5, 0.35);
    expect(q1).toContain("M 10 10 L 10 5 A 5 5 0 0 1");
    const q3 = describePieSectorPath(10, 10, 5, 0.75);
    expect(q3).toContain("A 5 5 0 1 1 5 10 Z");
    const full = describePieSectorPath(10, 10, 5, 1);
    expect(full).toContain("A 5 5 0 1 1 10 15 A 5 5 0 1 1 10 5 Z");
  });

  it("renders additive dashed and solid+pie rings without mask", () => {
    const { container: dashed } = render(
      <StatusGlyph
        ring="dashed"
        op="add"
        inner={{ kind: "none" }}
        color="#8e8e8e"
        size={16}
      />,
    );
    expect(
      dashed.querySelector("circle")?.getAttribute("stroke-dasharray"),
    ).toBe("2.8 2.2");
    expect(dashed.querySelector("mask")).toBeNull();

    const { container: pie } = render(
      <StatusGlyph
        ring="solid"
        op="add"
        inner={{ kind: "pie", progress: 0.35 }}
        color="#3b82f6"
        size={16}
      />,
    );
    expect(pie.querySelector("circle")?.getAttribute("stroke")).toBe("#3b82f6");
    expect(pie.querySelector("path")?.getAttribute("fill")).toBe("#3b82f6");
    expect(pie.querySelector("mask")).toBeNull();
  });

  it("renders subtractive filled circle using SVG mask negative cutout", () => {
    const { container } = render(
      <StatusGlyph
        ring="filled"
        op="subtract"
        inner={{ kind: "icon", name: "check" }}
        color="#22c55e"
        size={16}
      />,
    );
    const mask = container.querySelector("mask");
    expect(mask).not.toBeNull();
    const maskId = mask?.getAttribute("id");
    expect(maskId).toBeTruthy();

    const g = container.querySelector("g");
    expect(g?.getAttribute("mask")).toBe(`url(#${maskId})`);
    const circle = g?.querySelector("circle");
    expect(circle?.getAttribute("fill")).toBe("#22c55e");
  });

  it("supports ring='none' for standalone inner glyphs", () => {
    const { container } = render(
      <StatusGlyph
        ring="none"
        op="add"
        inner={{ kind: "icon", name: "pause" }}
        color="#ef4444"
        size={16}
      />,
    );
    expect(container.querySelector("circle")).toBeNull();
    expect(container.querySelectorAll("rect").length).toBe(2);
  });

  it("resolves registry metadata and supports custom overrides", () => {
    expect(STATUS_GLYPH_REGISTRY.in_progress).toEqual({
      ring: "solid",
      op: "add",
      inner: { kind: "pie", progress: 0.35 },
      color: "#eab308",
    });
    expect(STATUS_GLYPH_REGISTRY.paused).toEqual({
      ring: "solid",
      op: "add",
      inner: { kind: "icon", name: "pause" },
      color: "#f59e0b",
    });
    expect(STATUS_GLYPH_REGISTRY.in_review).toEqual({
      ring: "solid",
      op: "add",
      inner: { kind: "icon", name: "telescope" },
      color: "#06b6d4",
    });
    expect(STATUS_GLYPH_REGISTRY.blocked).toEqual({
      ring: "solid",
      op: "add",
      inner: { kind: "icon", name: "exclamation" },
      color: "#ef4444",
    });

    const { container: blocked } = render(
      <StatusGlyph status="blocked" size={16} />,
    );
    expect(blocked.querySelector("rect")).not.toBeNull();
    expect(blocked.querySelectorAll("circle").length).toBe(2);

    const custom = resolveStatusGlyph("paused", {
      paused: {
        ring: "solid",
        op: "add",
        inner: { kind: "icon", name: "pause" },
        color: "#a855f7",
      },
    });
    expect(custom).toEqual({
      ring: "solid",
      op: "add",
      inner: { kind: "icon", name: "pause" },
      color: "#a855f7",
    });
  });

  it("renders monochrome mode when requested", () => {
    const { container } = render(
      <StatusGlyph status="in_progress" size={16} monochrome />,
    );
    expect(container.querySelector("circle")?.getAttribute("stroke")).toBe(
      "var(--text-4, rgba(255, 255, 255, 0.42))",
    );
    expect(container.querySelector("path")?.getAttribute("fill")).toBe(
      "var(--text-4, rgba(255, 255, 255, 0.42))",
    );
  });
});
