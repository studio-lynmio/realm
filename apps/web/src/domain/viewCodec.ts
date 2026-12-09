import { normalizeRuleGroup } from "./taskFilterEngine";
import {
  ENTITY_KINDS,
  type EntityKind,
  type SavedViewState,
  VIEW_MODES,
  type ViewMode,
} from "./types";

export const DEFAULT_VIEW_STATE: SavedViewState = {
  viewMode: "grid",
  targetKind: "asset",
  search: "",
  filters: {},
};

function isViewMode(value: string | null): value is ViewMode {
  return value !== null && (VIEW_MODES as readonly string[]).includes(value);
}

function isEntityKind(value: string | null): value is EntityKind {
  return value !== null && (ENTITY_KINDS as readonly string[]).includes(value);
}

export function encodeViewStateToParams(
  state: SavedViewState,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set("view", state.viewMode);
  params.set("kind", state.targetKind);

  if (state.search.trim().length > 0) {
    params.set("q", state.search.trim());
  }

  const filterKeys = Object.keys(state.filters).sort();
  for (const key of filterKeys) {
    const values = (state.filters[key] ?? [])
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
    if (values.length > 0) {
      params.set(`f.${key}`, values.join(","));
    }
  }

  if (state.sortBy && state.sortBy.trim().length > 0) {
    params.set("sortBy", state.sortBy.trim());
    params.set("sortDir", state.sortDir === "desc" ? "desc" : "asc");
  }

  if (state.filter) {
    params.set("filter", JSON.stringify(state.filter));
  }

  if (state.visibleColumns && state.visibleColumns.length > 0) {
    params.set("cols", state.visibleColumns.join(","));
  }

  return params;
}

export function decodeViewStateFromParams(
  input: URLSearchParams | string,
): SavedViewState {
  const params =
    typeof input === "string"
      ? new URLSearchParams(input.startsWith("?") ? input.slice(1) : input)
      : input;

  const rawView = params.get("view");
  const rawKind = params.get("kind");
  const rawSearch = params.get("q") ?? "";
  const rawSortBy = params.get("sortBy");
  const rawSortDir = params.get("sortDir");
  const rawCols = params.get("cols");

  const filters: Record<string, string[]> = {};
  for (const [key, value] of params.entries()) {
    if (key.startsWith("f.") && key.length > 2) {
      const filterField = key.slice(2);
      const parsed = value
        .split(",")
        .map((v) => v.trim())
        .filter((v) => v.length > 0);
      if (parsed.length > 0) {
        filters[filterField] = parsed;
      }
    }
  }

  const next: SavedViewState = {
    viewMode: isViewMode(rawView) ? rawView : DEFAULT_VIEW_STATE.viewMode,
    targetKind: isEntityKind(rawKind) ? rawKind : DEFAULT_VIEW_STATE.targetKind,
    search: rawSearch,
    filters,
  };

  if (rawSortBy && rawSortBy.trim().length > 0) {
    next.sortBy = rawSortBy.trim();
    next.sortDir = rawSortDir === "desc" ? "desc" : "asc";
  }

  const rawFilter = params.get("filter");
  if (rawFilter) {
    try {
      const parsed = JSON.parse(rawFilter);
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.rules)) {
        next.filter = normalizeRuleGroup(parsed);
      }
    } catch {
      // ignore invalid json
    }
  }

  if (rawCols && rawCols.trim().length > 0) {
    const cols = rawCols
      .split(",")
      .map((c) => c.trim())
      .filter((c) => c.length > 0);
    if (cols.length > 0) {
      next.visibleColumns = cols;
    }
  }

  return next;
}
