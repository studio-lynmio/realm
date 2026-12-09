import type { StatusComposeOp, StatusInner, StatusRing } from "./StatusGlyph";

export interface StatusGlyphMeta {
  ring: StatusRing;
  op: StatusComposeOp;
  inner: StatusInner;
  color: string;
}

export const STATUS_GLYPH_REGISTRY: Record<string, StatusGlyphMeta> = {
  created: {
    ring: "dashed",
    op: "add",
    inner: { kind: "none" },
    color: "#8e8e8e",
  },
  ready: {
    ring: "dashed",
    op: "add",
    inner: { kind: "none" },
    color: "#06b6d4",
  },
  reserved: {
    ring: "solid",
    op: "add",
    inner: { kind: "pie", progress: 0.15 },
    color: "#a855f7",
  },
  suspended_ready: {
    ring: "solid",
    op: "add",
    inner: { kind: "icon", name: "pause" },
    color: "#f59e0b",
  },
  suspended_reserved: {
    ring: "solid",
    op: "add",
    inner: { kind: "icon", name: "pause" },
    color: "#f59e0b",
  },
  suspended_in_progress: {
    ring: "solid",
    op: "add",
    inner: { kind: "icon", name: "pause" },
    color: "#f59e0b",
  },
  failed: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "x" },
    color: "#ef4444",
  },
  error: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "exclamation" },
    color: "#dc2626",
  },
  exited: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "x" },
    color: "#71717a",
  },
  obsolete: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "x" },
    color: "#71717a",
  },
  inbox: {
    ring: "dashed",
    op: "add",
    inner: { kind: "none" },
    color: "#8e8e8e",
  },
  todo: {
    ring: "dashed",
    op: "add",
    inner: { kind: "none" },
    color: "#8e8e8e",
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
    color: "#ec4899",
  },
  next: {
    ring: "dashed",
    op: "add",
    inner: { kind: "none" },
    color: "#f97316",
  },
  in_progress: {
    ring: "solid",
    op: "add",
    inner: { kind: "pie", progress: 0.35 },
    color: "#3b82f6",
  },
  active: {
    ring: "solid",
    op: "add",
    inner: { kind: "pie", progress: 0.35 },
    color: "#3b82f6",
  },
  submitted: {
    ring: "solid",
    op: "add",
    inner: { kind: "pie", progress: 0.35 },
    color: "#3b82f6",
  },
  in_review: {
    ring: "solid",
    op: "add",
    inner: { kind: "icon", name: "telescope" },
    color: "#ffef75",
  },
  locked: {
    ring: "solid",
    op: "add",
    inner: { kind: "pie", progress: 0.75 },
    color: "#ffef75",
  },
  paused: {
    ring: "solid",
    op: "add",
    inner: { kind: "icon", name: "pause" },
    color: "#f59e0b",
  },
  blocked: {
    ring: "solid",
    op: "add",
    inner: { kind: "icon", name: "exclamation" },
    color: "#ef4444",
  },
  done: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "check" },
    color: "#22c55e",
  },
  approved: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "check" },
    color: "#22c55e",
  },
  published: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "check" },
    color: "#22c55e",
  },
  completed: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "check" },
    color: "#22c55e",
  },
  live: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "check" },
    color: "#22c55e",
  },
  cancelled: {
    ring: "filled",
    op: "subtract",
    inner: { kind: "icon", name: "x" },
    color: "#71717a",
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
