import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TaskVisibilityFilter } from "../../domain/taskAvailability";
import {
  loadQuickTaskFields,
  type QuickTaskFieldKey,
  saveQuickTaskFields,
} from "../../domain/taskFieldConfig";
import type { TaskGroupBy } from "../../domain/taskTree";
import {
  defaultPerspectiveIdForKind,
  findPerspective,
  getWorkDomain,
  isWorkDomainId,
  type WorkDomainId,
} from "../../domain/workbenchLenses";
import type { SubtasksDisplayMode } from "../../ui/ViewTopBar";
import type { CoreKind } from "../CreateEntityModal";
import {
  type DetailContainerMode,
  readStoredDetailMode,
} from "../EntityDetailView";

export type ViewMode = "outliner" | "grid" | "kanban" | "calendar" | "pages";

function readInitialUrlState(): {
  domain: WorkDomainId;
  perspective: string;
  context: string | null;
  kind: CoreKind;
  view: ViewMode;
  focus: string | null;
  groupBy: TaskGroupBy;
  visibility: TaskVisibilityFilter;
  showClosed: boolean;
  showArchived: boolean;
  detail: string | null;
  doc: string | null;
} {
  if (typeof window === "undefined") {
    return {
      domain: "ontology",
      perspective: "ontology_assets",
      context: null,
      kind: "asset",
      view: "grid",
      focus: null,
      groupBy: "status",
      visibility: "remaining",
      showClosed: false,
      showArchived: false,
      detail: null,
      doc: null,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawDomain = params.get("domain");
  const rawPerspective = params.get("perspective");
  const rawContext = params.get("context");
  const rawKind = params.get("kind");
  const rawView = params.get("view");
  const rawFocus = params.get("focus");
  const rawGroupBy = params.get("groupBy");
  const rawVisibility = params.get("visibility");
  const rawShowClosed = params.get("showClosed");
  const rawShowArchived = params.get("showArchived");
  const rawDetail = params.get("detail");
  const rawDoc = params.get("doc");

  const fallbackKind: CoreKind =
    rawKind === "asset" || rawKind === "task" || rawKind === "context"
      ? rawKind
      : "asset";

  const domain: WorkDomainId = isWorkDomainId(rawDomain)
    ? rawDomain
    : "ontology";

  const resolvedPerspective =
    findPerspective(
      domain,
      rawPerspective ??
        (domain === "ontology"
          ? defaultPerspectiveIdForKind(fallbackKind)
          : undefined),
    ) ?? getWorkDomain(domain).perspectives[0];

  const perspective = resolvedPerspective?.id ?? "ontology_assets";
  const kind: CoreKind =
    resolvedPerspective?.status === "ready" && resolvedPerspective.target
      ? resolvedPerspective.target.kind
      : fallbackKind;

  let view: ViewMode = "grid";
  if (rawView === "pages") {
    view = "pages";
  } else if (kind === "task") {
    view =
      rawView === "grid" ||
      rawView === "kanban" ||
      rawView === "outliner" ||
      rawView === "calendar"
        ? rawView
        : (resolvedPerspective?.target?.view ?? "outliner");
  } else if (kind === "context") {
    view =
      rawView === "outliner" || rawView === "kanban" || rawView === "grid"
        ? rawView
        : (resolvedPerspective?.target?.view ?? "outliner");
  } else {
    view =
      rawView === "kanban" || rawView === "grid"
        ? rawView
        : (resolvedPerspective?.target?.view ?? "grid");
  }
  const focus = kind === "task" && rawFocus ? rawFocus : null;
  const groupBy: TaskGroupBy =
    rawGroupBy === "stage"
      ? "lifecyclePhase"
      : rawGroupBy === "status" ||
          rawGroupBy === "lifecyclePhase" ||
          rawGroupBy === "priority" ||
          rawGroupBy === "context" ||
          rawGroupBy === "none"
        ? rawGroupBy
        : "status";
  const visibility: TaskVisibilityFilter =
    rawVisibility === "available" || rawVisibility === "all"
      ? rawVisibility
      : "remaining";
  const showClosed = rawShowClosed === "1" || rawShowClosed === "true";
  const showArchived = rawShowArchived === "1" || rawShowArchived === "true";
  const context = rawContext || null;
  const detail = rawDetail || null;
  const doc = rawDoc || null;
  return {
    domain,
    perspective,
    context,
    kind,
    view,
    focus,
    groupBy,
    visibility,
    showClosed,
    showArchived,
    detail,
    doc,
  };
}

export function useWorkbenchUrlState() {
  const initialUrlState = useMemo(() => readInitialUrlState(), []);
  const [activeDomain, setActiveDomain] = useState<WorkDomainId>(
    initialUrlState.domain,
  );
  const [activePerspectiveId, setActivePerspectiveId] = useState<string>(
    initialUrlState.perspective,
  );
  const [selectedContextId, setSelectedContextId] = useState<string | null>(
    initialUrlState.context,
  );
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
  const [showDescriptions, setShowDescriptions] = useState<boolean>(() => {
    if (typeof window === "undefined") {
      return true;
    }
    try {
      const saved = window.localStorage.getItem("realm.showDescriptions");
      if (saved !== null) {
        return saved === "true";
      }
      const legacy = window.localStorage.getItem("realm.showNotes");
      return legacy === null ? true : legacy === "true";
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
  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    initialUrlState.doc,
  );
  const [detailMode, setDetailMode] = useState<DetailContainerMode>(() =>
    readStoredDetailMode(),
  );
  const isPoppingRef = useRef(false);
  const prevNavKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const handlePopState = () => {
      isPoppingRef.current = true;
      const next = readInitialUrlState();
      setActiveDomain(next.domain);
      setActivePerspectiveId(next.perspective);
      setSelectedContextId(next.context);
      setActiveKind(next.kind);
      setViewMode(next.view);
      setFocusedTaskId(next.focus);
      setSelectedEntityId(next.detail);
      setSelectedDocId(next.doc);
      setGroupBy(next.groupBy);
      setVisibility(next.visibility);
      setShowClosed(next.showClosed);
      setShowArchived(next.showArchived);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("domain", activeDomain);
    url.searchParams.set("perspective", activePerspectiveId);
    if (selectedContextId) {
      url.searchParams.set("context", selectedContextId);
    } else {
      url.searchParams.delete("context");
    }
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
    if (selectedDocId) {
      url.searchParams.set("doc", selectedDocId);
    } else {
      url.searchParams.delete("doc");
    }

    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    const navKey = JSON.stringify([
      activeDomain,
      activePerspectiveId,
      selectedContextId,
      activeKind,
      viewMode,
      focusedTaskId,
      selectedEntityId,
      selectedDocId,
    ]);

    if (isPoppingRef.current) {
      isPoppingRef.current = false;
      prevNavKeyRef.current = navKey;
      return;
    }

    if (prevNavKeyRef.current === null) {
      prevNavKeyRef.current = navKey;
      if (nextUrl !== currentUrl) {
        window.history.replaceState(null, "", nextUrl);
      }
      return;
    }

    const navChanged = navKey !== prevNavKeyRef.current;
    prevNavKeyRef.current = navKey;

    if (nextUrl !== currentUrl) {
      if (navChanged) {
        window.history.pushState(null, "", nextUrl);
      } else {
        window.history.replaceState(null, "", nextUrl);
      }
    }
  }, [
    activeDomain,
    activePerspectiveId,
    selectedContextId,
    activeKind,
    viewMode,
    focusedTaskId,
    groupBy,
    visibility,
    showClosed,
    showArchived,
    selectedEntityId,
    selectedDocId,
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

  const toggleShowDescriptions = useCallback(() => {
    setShowDescriptions((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("realm.showDescriptions", String(next));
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

  const applyPerspectiveTarget = useCallback(
    (domainId: WorkDomainId, perspectiveId: string) => {
      setSelectedEntityId(null);
      setFocusedTaskId(null);
      setSelectedContextId(null);
      const spec = findPerspective(domainId, perspectiveId);
      if (spec?.status === "ready" && spec.target) {
        const nextKind = spec.target.kind;
        setActiveKind(nextKind);
        setViewMode((currentView) => {
          if (nextKind === "task") {
            if (
              currentView === "outliner" ||
              currentView === "grid" ||
              currentView === "kanban" ||
              currentView === "calendar" ||
              currentView === "pages"
            ) {
              return currentView;
            }
            return spec.target?.view ?? "outliner";
          }
          if (nextKind === "context") {
            if (
              currentView === "outliner" ||
              currentView === "grid" ||
              currentView === "kanban" ||
              currentView === "pages"
            ) {
              return currentView;
            }
            return spec.target?.view ?? "outliner";
          }
          if (
            currentView === "grid" ||
            currentView === "kanban" ||
            currentView === "pages"
          ) {
            return currentView;
          }
          return spec.target?.view ?? "grid";
        });
      }
    },
    [],
  );

  const selectContext = useCallback((contextId: string | null) => {
    setSelectedContextId(contextId);
    setFocusedTaskId(null);
    setSelectedEntityId(null);
    setActiveKind("task");
    setViewMode((currentView) => {
      if (
        currentView === "outliner" ||
        currentView === "grid" ||
        currentView === "kanban" ||
        currentView === "calendar" ||
        currentView === "pages"
      ) {
        return currentView;
      }
      return "outliner";
    });
  }, []);

  const selectDomain = useCallback(
    (domainId: WorkDomainId) => {
      const domain = getWorkDomain(domainId);
      const firstPerspective = domain.perspectives[0];
      setActiveDomain(domainId);
      if (firstPerspective) {
        setActivePerspectiveId(firstPerspective.id);
        applyPerspectiveTarget(domainId, firstPerspective.id);
      }
    },
    [applyPerspectiveTarget],
  );

  const selectPerspective = useCallback(
    (perspectiveId: string, domainOverride?: WorkDomainId) => {
      const targetDomain = domainOverride ?? activeDomain;
      if (domainOverride) {
        setActiveDomain(domainOverride);
      }
      setActivePerspectiveId(perspectiveId);
      applyPerspectiveTarget(targetDomain, perspectiveId);
    },
    [activeDomain, applyPerspectiveTarget],
  );

  const selectKind = useCallback((kind: CoreKind) => {
    setActiveDomain("ontology");
    setActivePerspectiveId(defaultPerspectiveIdForKind(kind));
    setSelectedEntityId(null);
    setFocusedTaskId(null);
    setActiveKind(kind);
    setViewMode((currentView) => {
      if (kind === "task") {
        if (
          currentView === "outliner" ||
          currentView === "grid" ||
          currentView === "kanban" ||
          currentView === "calendar" ||
          currentView === "pages"
        ) {
          return currentView;
        }
        return "outliner";
      }
      if (kind === "context") {
        if (
          currentView === "outliner" ||
          currentView === "grid" ||
          currentView === "kanban" ||
          currentView === "pages"
        ) {
          return currentView;
        }
        return "outliner";
      }
      if (
        currentView === "grid" ||
        currentView === "kanban" ||
        currentView === "pages"
      ) {
        return currentView;
      }
      return "grid";
    });
  }, []);

  const openContextsOutliner = useCallback(() => {
    setSelectedContextId(null);
    setFocusedTaskId(null);
    setSelectedEntityId(null);
    setActiveKind("context");
    setViewMode("outliner");
  }, []);

  return {
    activeDomain,
    activePerspectiveId,
    selectedContextId,
    setSelectedContextId,
    selectDomain,
    selectPerspective,
    selectContext,
    openContextsOutliner,
    activeKind,
    setActiveKind,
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
    setDimUnavailable,
    toggleDimUnavailable,
    showDescriptions,
    setShowDescriptions,
    toggleShowDescriptions,
    subtasksDisplayMode,
    setSubtasksDisplayMode,
    composerFields,
    updateComposerFields,
    selectedEntityId,
    setSelectedEntityId,
    selectedDocId,
    setSelectedDocId,
    detailMode,
    setDetailMode,
    selectKind,
  };
}
