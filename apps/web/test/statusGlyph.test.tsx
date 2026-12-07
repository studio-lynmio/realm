import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { resolveStatusGlyph, StatusGlyph } from "../src/ui/status-glyph";

describe("StatusGlyph composable icon module", () => {
  it("renders dashed ring for Not Started statuses", () => {
    const { container } = render(
      <StatusGlyph ring="dashed" glyph="none" color="#8e8e8e" size={16} />,
    );
    const circle = container.querySelector("circle");
    expect(circle).not.toBeNull();
    expect(circle?.getAttribute("stroke-dasharray")).toBe("2.4 2.1");
    expect(container.querySelector("mask")).toBeNull();
  });

  it("renders solid ring with inner glyph for Active statuses", () => {
    const { container } = render(
      <StatusGlyph ring="solid" glyph="pie-50" color="#3b82f6" size={16} />,
    );
    const circle = container.querySelector("circle");
    expect(circle).not.toBeNull();
    expect(circle?.getAttribute("stroke-dasharray")).toBeNull();
    expect(container.querySelector("path")).not.toBeNull();
  });

  it("renders filled circle with SVG mask negative cutout for Done/Closed statuses", () => {
    const { container } = render(
      <StatusGlyph ring="filled" glyph="check" color="#22c55e" size={16} />,
    );
    const mask = container.querySelector("mask");
    expect(mask).not.toBeNull();
    const maskId = mask?.getAttribute("id");
    expect(maskId).toBeTruthy();

    const circles = container.querySelectorAll("circle");
    const mainCircle = circles[circles.length - 1];
    expect(mainCircle?.getAttribute("fill")).toBe("#22c55e");
    expect(mainCircle?.getAttribute("mask")).toBe(`url(#${maskId})`);
  });

  it("resolves built-in presets and supports custom preset overrides", () => {
    expect(resolveStatusGlyph("in_progress")).toEqual({
      ring: "solid",
      glyph: "pie-50",
      color: "#3b82f6",
    });

    const custom = resolveStatusGlyph("paused", {
      paused: { ring: "solid", glyph: "pause", color: "#a855f7" },
    });
    expect(custom).toEqual({
      ring: "solid",
      glyph: "pause",
      color: "#a855f7",
    });
  });
});
