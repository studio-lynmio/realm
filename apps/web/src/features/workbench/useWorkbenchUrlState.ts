import { useCallback, useEffect, useMemo, useState } from "react";
import type { TaskVisibilityFilter } from "../../domain/taskAvailability";
import {
  loadQuickTaskFields,
  type QuickTaskFieldKey,
  saveQuickTaskFields,
} from "../../domain/taskFieldConfig";
import type { TaskGroupBy } from "../../domain/taskTree";
import type { SubtasksDisplayMode } from "../../ui/ViewTopBar";
import type { CoreKind } from "../CreateEntityModal";
import {
  type DetailContainerMode,
  readStoredDetailMode,
} from "../EntityDetailView";

export type ViewMode = "outliner" | "grid" | "kanban" | "calendar";

function readInitialUrlState(): {
  kind: CoreKind;
  view: ViewMode;
  focus: string | null;
  groupBy: TaskGroupBy;
  visibility: TaskVisibilityFilter;
  showClosed: boolean;
  showArchived: boolean;
  detail: string | null;
} {
  if (typeof window === "undefined") {
    return {
      kind: "asset",
      view: "grid",
      focus: null,
      groupBy: "status",
      visibility: "remaining",
      showClosed: false,
      showArchived: false,
      detail: null,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawKind = params.get("kind");
  const rawView = params.get("view");
  const rawFocus = params.get("focus");
  const rawGroupBy = params.get("groupBy");
  const rawVisibility = params.get("visibility");
  const rawShowClosed = params.get("showClosed");
  const rawShowArchived = params.get("showArchived");
  const rawDetail = params.get("detail");

  const kind: CoreKind =
    rawKind === "asset" || rawKind === "task" || rawKind === "context"
      ? rawKind
      : "asset";
  let view: ViewMode = "grid";
  if (kind === "task") {
    view =
      rawView === "grid" ||
      rawView === "kanban" ||
      rawView === "outliner" ||
      rawView === "calendar"
        ? rawView
        : "outliner";
  } else {
    view = rawView === "kanban" || rawView === "grid" ? rawView : "grid";
  }
  const focus = kind === "task" && rawFocus ? rawFocus : null;
  const groupBy: TaskGroupBy =
    rawGroupBy === "status" ||
    rawGroupBy === "stage" ||
    rawGroupBy === "priority" ||
    rawGroupBy === "none"
      ? rawGroupBy
      : "status";
  const visibility: TaskVisibilityFilter =
    rawVisibility === "available" || rawVisibility === "all"
      ? rawVisibility
      : "remaining";
  const showClosed = rawShowClosed === "1" || rawShowClosed === "true";
  const showArchived = rawShowArchived === "1" || rawShowArchived === "true";
  const detail = rawDetail || null;
  return {
    kind,
    view,
    focus,
    groupBy,
    visibility,
    showClosed,
    showArchived,
    detail,
  };
}

export function useWorkbenchUrlState() {
  const initialUrlState = useMemo(() => readInitialUrlState(), []);
  const [activeKind, setActiveKind] = useState<CoreKind>(initialUrlState.kind);
  const [viewMode, setViewMode] = useState<ViewMode>(initialUrlState.view);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(
    initialUrlState.focus,
  );
  const [groupBy, setGroupBy] = useState<TaskGroupBy>(initialUrlState.groupBy);
  const [visibility, setVisibility] = useState<TaskVisibilityFilter>(
    initialUrlState.visibility,
  );
  const [showClosed, setShowClosed] = useState<boolean>(
    initialUrlState.showClosed,
  );
  const [showArchived, setShowArchived] = useState<boolean>(
    initialUrlState.showArchived,
  );
  const [dimUnavailable, setDimUnavailable] = useState<boolean>(() => {
    if (typeof window === "undefined") {
      return true;
    }
    try {
      const saved = window.localStorage.getItem("realm.dimUnavailable");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [subtasksDisplayMode, setSubtasksDisplayMode] =
    useState<SubtasksDisplayMode>("expanded");
  const [composerFields, setComposerFields] = useState<QuickTaskFieldKey[]>(
    () => loadQuickTaskFields(),
  );
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(
    initialUrlState.detail,
  );
  const [detailMode, setDetailMode] = useState<DetailContainerMode>(() =>
    readStoredDetailMode(),
  );

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("kind", activeKind);
    url.searchParams.set("view", viewMode);
    if (activeKind === "task" && focusedTaskId) {
      url.searchParams.set("focus", focusedTaskId);
    } else {
      url.searchParams.delete("focus");
    }
    if (activeKind === "task" && groupBy !== "status") {
      url.searchParams.set("groupBy", groupBy);
    } else {
      url.searchParams.delete("groupBy");
    }
    if (activeKind === "task" && visibility !== "remaining") {
      url.searchParams.set("visibility", visibility);
    } else {
      url.searchParams.delete("visibility");
    }
    if (activeKind !== "task" && showClosed) {
      url.searchParams.set("showClosed", "1");
    } else {
      url.searchParams.delete("showClosed");
    }
    if (showArchived) {
      url.searchParams.set("showArchived", "1");
    } else {
      url.searchParams.delete("showArchived");
    }
    if (selectedEntityId) {
      url.searchParams.set("detail", selectedEntityId);
    } else {
      url.searchParams.delete("detail");
    }
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [
    activeKind,
    viewMode,
    focusedTaskId,
    groupBy,
    visibility,
    showClosed,
    showArchived,
    selectedEntityId,
  ]);

  const toggleDimUnavailable = useCallback(() => {
    setDimUnavailable((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("realm.dimUnavailable", String(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const updateComposerFields = useCallback((keys: string[]) => {
    const typed = keys as QuickTaskFieldKey[];
    setComposerFields(typed);
    saveQuickTaskFields(typed);
  }, []);

  const selectKind = useCallback(
    (kind: CoreKind) => {
      setSelectedEntityId(null);
      setFocusedTaskId(null);
      setActiveKind(kind);
      if (kind === "task") {
        setViewMode("outliner");
      } else if (viewMode === "outliner" || viewMode === "calendar") {
        setViewMode("grid");
      }
    },
    [viewMode],
  );

  return {
    activeKind,
    viewMode,
    setViewMode,
    focusedTaskId,
    setFocusedTaskId,
    groupBy,
    setGroupBy,
    visibility,
    setVisibility,
    showClosed,
    setShowClosed,
    showArchived,
    setShowArchived,
    dimUnavailable,
    toggleDimUnavailable,
    subtasksDisplayMode,
    setSubtasksDisplayMode,
    composerFields,
    updateComposerFields,
    selectedEntityId,
    setSelectedEntityId,
    detailMode,
    setDetailMode,
    selectKind,
  };
}
