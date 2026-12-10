import type { StatusComposeOp, StatusInner, StatusRing } from "./StatusGlyph";

export interface StatusGlyphMeta {
  ring: StatusRing;
  op: StatusComposeOp;
  inner: StatusInner;
  color: string;
}

export const STATUS_GLYPH_REGISTRY: Record<string, StatusGlyphMeta> = {
  created: {
    ring: "none",
    op: "add",
    inner: { kind: "icon", name: "seed" },
    color: "#8e8e8e",
  },
  ready: {
    ring: "filled",
    op: "add",
    inner: { kind: "none" },
    color: "#b7436e",
  },
  reserved: {
    ring: "filled",
    op: "add",
    inner: { kind: "none" },
    color: "#bf5427",
  },
  suspended_ready: {
    ring: "dashed",
    op: "add",
    inner: { kind: "none" },
    color: "#7a5b62",
  },
  suspended_reserved: {
    ring: "dashed",
    op: "add",
    inner: { kind: "none" },
    color: "#736456",
  },
  suspended_in_progress: {
    ring: "dashed",
    op: "add",
    inner: { kind: "pie", progress: 0.55 },
    color: "#726a4d",
  },
  failed: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "x" },
    color: "#bb4038",
  },
  error: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "exclamation" },
    color: "#9e312b",
  },
  exited: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "minus" },
    color: "#71717a",
  },
  obsolete: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "slash" },
    color: "#71717a",
  },
  draft: {
    ring: "dashed",
    op: "add",
    inner: { kind: "none" },
    color: "#8e8e8e",
  },
  planned: {
    ring: "dashed",
    op: "add",
    inner: { kind: "none" },
    color: "#b7436e",
  },
  in_progress: {
    ring: "solid",
    op: "add",
    inner: { kind: "pie", progress: 0.55 },
    color: "#e7ca08",
  },
  active: {
    ring: "solid",
    op: "add",
    inner: { kind: "pie", progress: 0.35 },
    color: "#e7ca08",
  },
  submitted: {
    ring: "solid",
    op: "add",
    inner: { kind: "pie", progress: 0.35 },
    color: "#e7ca08",
  },
  in_review: {
    ring: "solid",
    op: "add",
    inner: { kind: "icon", name: "telescope" },
    color: "#06b6d4",
  },
  locked: {
    ring: "solid",
    op: "add",
    inner: { kind: "pie", progress: 0.75 },
    color: "#06b6d4",
  },
  approved: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "check" },
    color: "#2c8645",
  },
  published: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "check" },
    color: "#2c8645",
  },
  completed: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "check" },
    color: "#2c8645",
  },
  live: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "check" },
    color: "#2c8645",
  },
  archived: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "x" },
    color: "#71717a",
  },
  deprecated: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "x" },
    color: "#71717a",
  },
  inactive: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "x" },
    color: "#71717a",
  },
};

const DEFAULT_STATUS_META: StatusGlyphMeta = {
  ring: "dashed",
  op: "add",
  inner: { kind: "none" },
  color: "#8e8e8e",
};

export function resolveStatusGlyph(
  status: string,
  overrides?: Record<string, StatusGlyphMeta>,
): StatusGlyphMeta {
  const key = status.toLowerCase();
  if (overrides?.[key]) {
    return overrides[key];
  }
  return STATUS_GLYPH_REGISTRY[key] ?? DEFAULT_STATUS_META;
}
