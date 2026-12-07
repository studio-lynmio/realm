import type { GlyphName } from "./glyphs";
import type { RingStyle } from "./StatusGlyph";

export interface StatusGlyphPreset {
  ring: RingStyle;
  glyph: GlyphName;
  color: string;
}

export const STATUS_GLYPH_PRESETS: Record<string, StatusGlyphPreset> = {
  todo: { ring: "dashed", glyph: "none", color: "#8e8e8e" },
  draft: { ring: "dashed", glyph: "none", color: "#8e8e8e" },
  planned: { ring: "dashed", glyph: "none", color: "#8e8e8e" },
  in_progress: { ring: "solid", glyph: "pie-50", color: "#3b82f6" },
  active: { ring: "solid", glyph: "pie-50", color: "#3b82f6" },
  submitted: { ring: "solid", glyph: "pie-50", color: "#3b82f6" },
  blocked: { ring: "solid", glyph: "exclamation", color: "#ef4444" },
  in_review: { ring: "solid", glyph: "eye", color: "#ffef75" },
  locked: { ring: "solid", glyph: "eye", color: "#ffef75" },
  done: { ring: "filled", glyph: "check", color: "#22c55e" },
  approved: { ring: "filled", glyph: "check", color: "#22c55e" },
  published: { ring: "filled", glyph: "check", color: "#22c55e" },
  completed: { ring: "filled", glyph: "check", color: "#22c55e" },
  live: { ring: "filled", glyph: "check", color: "#22c55e" },
  cancelled: { ring: "filled", glyph: "x", color: "#71717a" },
  archived: { ring: "filled", glyph: "x", color: "#71717a" },
  deprecated: { ring: "filled", glyph: "x", color: "#71717a" },
  inactive: { ring: "filled", glyph: "x", color: "#71717a" },
};

const DEFAULT_PRESET: StatusGlyphPreset = {
  ring: "dashed",
  glyph: "none",
  color: "#8e8e8e",
};

export function resolveStatusGlyph(
  status: string,
  overrides?: Record<string, StatusGlyphPreset>,
): StatusGlyphPreset {
  const key = status.toLowerCase();
  if (overrides?.[key]) {
    return overrides[key];
  }
  return STATUS_GLYPH_PRESETS[key] ?? DEFAULT_PRESET;
}
