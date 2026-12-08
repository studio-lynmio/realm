import { useCallback, useEffect, useMemo, useState } from "react";
import type { AuthSessionContext } from "../../domain/client";
import { buildCollapsedTasksStorageKey } from "../../domain/viewSettings";
import type { WorkDomainId } from "../../domain/workbenchLenses";

function readStoredCollapsedIds(key: string): Set<string> {
  if (typeof window === "undefined") {
    return new Set();
  }
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(
        parsed.filter((id): id is string => typeof id === "string"),
      );
    }
  } catch (err) {
    console.warn("Failed to read collapsed tasks from localStorage", err);
  }
  return new Set();
}

function writeStoredCollapsedIds(key: string, ids: Set<string>): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (ids.size === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(Array.from(ids)));
    }
  } catch (err) {
    console.warn("Failed to write collapsed tasks to localStorage", err);
  }
}

export function useOutlinerCollapseState(params: {
  auth: AuthSessionContext;
  activeDomain: WorkDomainId;
  activePerspectiveId: string;
  selectedContextId: string | null;
}) {
  const { auth, activeDomain, activePerspectiveId, selectedContextId } = params;

  const storageKey = useMemo(
    () =>
      buildCollapsedTasksStorageKey(
        auth,
        activeDomain,
        activePerspectiveId,
        selectedContextId,
      ),
    [auth, activeDomain, activePerspectiveId, selectedContextId],
  );

  const [collapsedTaskIds, setCollapsedTaskIds] = useState<Set<string>>(() =>
    readStoredCollapsedIds(storageKey),
  );

  // Sync state when storageKey changes (e.g. switching context or perspective)
  useEffect(() => {
    setCollapsedTaskIds(readStoredCollapsedIds(storageKey));
  }, [storageKey]);

  const updateCollapsed = useCallback(
    (updater: (prev: Set<string>) => Set<string>) => {
      setCollapsedTaskIds((prev) => {
        const next = updater(prev);
        writeStoredCollapsedIds(storageKey, next);
        return next;
      });
    },
    [storageKey],
  );

  const toggleCollapseTask = useCallback(
    (taskId: string, recursive = false, descendantIds: string[] = []) => {
      updateCollapsed((prev) => {
        const next = new Set(prev);
        const isCollapsed = next.has(taskId);
        const targetIds = recursive ? [taskId, ...descendantIds] : [taskId];

        if (isCollapsed) {
          // Expand
          for (const id of targetIds) {
            next.delete(id);
          }
        } else {
          // Collapse
          for (const id of targetIds) {
            next.add(id);
          }
        }
        return next;
      });
    },
    [updateCollapsed],
  );

  const expandSubtasks = useCallback(
    (taskId: string, descendantIds: string[] = []) => {
      updateCollapsed((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        for (const id of descendantIds) {
          next.delete(id);
        }
        return next;
      });
    },
    [updateCollapsed],
  );

  const collapseSubtasks = useCallback(
    (taskId: string, descendantIds: string[] = []) => {
      updateCollapsed((prev) => {
        const next = new Set(prev);
        next.add(taskId);
        for (const id of descendantIds) {
          next.add(id);
        }
        return next;
      });
    },
    [updateCollapsed],
  );

  const expandAll = useCallback(() => {
    updateCollapsed(() => new Set());
  }, [updateCollapsed]);

  const collapseAll = useCallback(
    (allParentTaskIds: string[]) => {
      updateCollapsed(() => new Set(allParentTaskIds));
    },
    [updateCollapsed],
  );

  return {
    collapsedTaskIds,
    toggleCollapseTask,
    expandSubtasks,
    collapseSubtasks,
    expandAll,
    collapseAll,
  };
}
