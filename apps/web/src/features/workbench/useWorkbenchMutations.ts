import {
  type QueryKey,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type {
  Context,
  RealmEntity,
  Relationship,
  Task,
  TaskOperationPayload,
  TaskPriority,
} from "../../domain/types";
import type { SchedulePatch } from "../../ui/SchedulePopover";
import { useUndoOptional } from "../undo/UndoContext";

export function useWorkbenchMutations(params: {
  client: RealmDataClient;
  auth: AuthSessionContext;
  queryKey: QueryKey;
  relationshipsQueryKey: QueryKey;
  relationships: readonly Relationship[];
  entityById: ReadonlyMap<string, RealmEntity>;
  selectedEntityId: string | null;
  setSelectedEntityId: (id: string | null) => void;
  setErrorMsg: (msg: string | null) => void;
  onBoardChanged: () => void;
}) {
  const {
    client,
    auth,
    queryKey,
    relationshipsQueryKey,
    relationships,
    entityById,
    selectedEntityId,
    setSelectedEntityId,
    setErrorMsg,
    onBoardChanged,
  } = params;

  const queryClient = useQueryClient();
  const undo = useUndoOptional();

  const updateEntityMutation = useMutation({
    mutationFn: (vars: {
      entity: RealmEntity;
      name?: string;
      description?: string;
      priority?: TaskPriority;
      contextId?: string | null;
      schedulePatch?: SchedulePatch;
    }) => {
      const sp = vars.schedulePatch;
      return client.updateEntity(
        {
          id: vars.entity.id,
          entityKind: vars.entity.entityKind,
          ...(vars.name !== undefined ? { name: vars.name } : {}),
          ...(vars.description !== undefined
            ? { description: vars.description }
            : {}),
          ...(vars.priority !== undefined ? { priority: vars.priority } : {}),
          ...(vars.contextId !== undefined
            ? { contextId: vars.contextId }
            : {}),
          ...(sp?.deferUntil !== undefined
            ? sp.deferUntil === null
              ? { clearDeferUntil: true }
              : { deferUntil: sp.deferUntil }
            : {}),
          ...(sp?.plannedAt !== undefined
            ? sp.plannedAt === null
              ? { clearPlannedAt: true }
              : { plannedAt: sp.plannedAt }
            : {}),
          ...(sp?.dueAt !== undefined
            ? sp.dueAt === null
              ? { clearDueAt: true }
              : { dueAt: sp.dueAt }
            : {}),
          ...(sp?.estimatedHours !== undefined
            ? sp.estimatedHours === null
              ? { clearEstimatedHours: true }
              : { estimatedHours: sp.estimatedHours }
            : {}),
        },
        auth,
      );
    },
    onMutate: async (vars) => {
      setErrorMsg(null);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<RealmEntity[]>(queryKey);
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) => {
          if (item.id !== vars.entity.id) {
            return item;
          }
          const sp = vars.schedulePatch;
          return {
            ...item,
            ...(vars.name !== undefined ? { name: vars.name } : {}),
            ...(vars.description !== undefined
              ? { description: vars.description }
              : {}),
            ...(vars.priority !== undefined && item.entityKind === "task"
              ? { priority: vars.priority }
              : {}),
            ...(vars.contextId !== undefined &&
            (item.entityKind === "task" || item.entityKind === "asset")
              ? { contextId: vars.contextId }
              : {}),
            ...(sp && item.entityKind === "task"
              ? {
                  ...(sp.deferUntil !== undefined
                    ? { deferUntil: sp.deferUntil }
                    : {}),
                  ...(sp.plannedAt !== undefined
                    ? { plannedAt: sp.plannedAt }
                    : {}),
                  ...(sp.dueAt !== undefined ? { dueAt: sp.dueAt } : {}),
                  ...(sp.estimatedHours !== undefined
                    ? { estimatedHours: sp.estimatedHours }
                    : {}),
                }
              : {}),
          } as RealmEntity;
        }),
      );
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      setErrorMsg(
        `Update failed (reverted): ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSuccess: (_data, vars) => {
      if (!undo || undo.isApplying) return;
      if (vars.name !== undefined && vars.name !== vars.entity.name) {
        const oldName = vars.entity.name;
        const newName = vars.name;
        undo.pushUndo(
          {
            category: "update",
            label: `Rename "${oldName}" to "${newName}"`,
            undo: async () => {
              await client.updateEntity(
                {
                  id: vars.entity.id,
                  entityKind: vars.entity.entityKind,
                  name: oldName,
                },
                auth,
              );
            },
            redo: async () => {
              await client.updateEntity(
                {
                  id: vars.entity.id,
                  entityKind: vars.entity.entityKind,
                  name: newName,
                },
                auth,
              );
            },
          },
          { showToast: true, toastTitle: `Renamed to "${newName}"` },
        );
      } else if (
        vars.priority !== undefined &&
        vars.entity.entityKind === "task" &&
        (vars.entity as Task).priority !== vars.priority
      ) {
        const oldPriority = (vars.entity as Task).priority;
        const newPriority = vars.priority;
        undo.pushUndo(
          {
            category: "update",
            label: `Set priority of "${vars.entity.name}" to ${newPriority}`,
            undo: async () => {
              await client.updateEntity(
                {
                  id: vars.entity.id,
                  entityKind: "task",
                  priority: oldPriority,
                },
                auth,
              );
            },
            redo: async () => {
              await client.updateEntity(
                {
                  id: vars.entity.id,
                  entityKind: "task",
                  priority: newPriority,
                },
                auth,
              );
            },
          },
          { showToast: true, toastTitle: `Priority set to ${newPriority}` },
        );
      } else if (
        vars.contextId !== undefined &&
        (vars.entity.entityKind === "task" ||
          vars.entity.entityKind === "asset")
      ) {
        const oldCtx = (vars.entity as Task).contextId ?? null;
        const newCtx = vars.contextId;
        undo.pushUndo(
          {
            category: "update",
            label: `Move "${vars.entity.name}" to context`,
            undo: async () => {
              await client.updateEntity(
                {
                  id: vars.entity.id,
                  entityKind: vars.entity.entityKind,
                  contextId: oldCtx,
                },
                auth,
              );
            },
            redo: async () => {
              await client.updateEntity(
                {
                  id: vars.entity.id,
                  entityKind: vars.entity.entityKind,
                  contextId: newCtx,
                },
                auth,
              );
            },
          },
          { showToast: true, toastTitle: "Moved to context" },
        );
      } else if (
        vars.description !== undefined &&
        vars.description !== vars.entity.description
      ) {
        const oldDesc = vars.entity.description;
        const newDesc = vars.description;
        undo.pushUndo(
          {
            category: "update",
            label: `Update description of "${vars.entity.name}"`,
            undo: async () => {
              await client.updateEntity(
                {
                  id: vars.entity.id,
                  entityKind: vars.entity.entityKind,
                  description: oldDesc,
                },
                auth,
              );
            },
            redo: async () => {
              await client.updateEntity(
                {
                  id: vars.entity.id,
                  entityKind: vars.entity.entityKind,
                  description: newDesc,
                },
                auth,
              );
            },
          },
          { showToast: true, toastTitle: "Updated description" },
        );
      } else if (vars.schedulePatch && vars.entity.entityKind === "task") {
        const task = vars.entity as Task;
        const sp = vars.schedulePatch;
        const oldDefer = task.deferUntil ?? null;
        const oldPlanned = task.plannedAt ?? null;
        const oldDue = task.dueAt ?? null;
        const oldHours = task.estimatedHours ?? null;
        const hasChange =
          (sp.deferUntil !== undefined && sp.deferUntil !== oldDefer) ||
          (sp.plannedAt !== undefined && sp.plannedAt !== oldPlanned) ||
          (sp.dueAt !== undefined && sp.dueAt !== oldDue) ||
          (sp.estimatedHours !== undefined && sp.estimatedHours !== oldHours);

        if (hasChange) {
          const newSp = sp;
          undo.pushUndo(
            {
              category: "update",
              label: `Update schedule of "${vars.entity.name}"`,
              undo: async () => {
                await client.updateEntity(
                  {
                    id: vars.entity.id,
                    entityKind: "task",
                    ...(sp.deferUntil !== undefined
                      ? oldDefer === null
                        ? { clearDeferUntil: true }
                        : { deferUntil: oldDefer }
                      : {}),
                    ...(sp.plannedAt !== undefined
                      ? oldPlanned === null
                        ? { clearPlannedAt: true }
                        : { plannedAt: oldPlanned }
                      : {}),
                    ...(sp.dueAt !== undefined
                      ? oldDue === null
                        ? { clearDueAt: true }
                        : { dueAt: oldDue }
                      : {}),
                    ...(sp.estimatedHours !== undefined
                      ? oldHours === null
                        ? { clearEstimatedHours: true }
                        : { estimatedHours: oldHours }
                      : {}),
                  },
                  auth,
                );
              },
              redo: async () => {
                await client.updateEntity(
                  {
                    id: vars.entity.id,
                    entityKind: "task",
                    ...(newSp.deferUntil !== undefined
                      ? newSp.deferUntil === null
                        ? { clearDeferUntil: true }
                        : { deferUntil: newSp.deferUntil }
                      : {}),
                    ...(newSp.plannedAt !== undefined
                      ? newSp.plannedAt === null
                        ? { clearPlannedAt: true }
                        : { plannedAt: newSp.plannedAt }
                      : {}),
                    ...(newSp.dueAt !== undefined
                      ? newSp.dueAt === null
                        ? { clearDueAt: true }
                        : { dueAt: newSp.dueAt }
                      : {}),
                    ...(newSp.estimatedHours !== undefined
                      ? newSp.estimatedHours === null
                        ? { clearEstimatedHours: true }
                        : { estimatedHours: newSp.estimatedHours }
                      : {}),
                  },
                  auth,
                );
              },
            },
            { showToast: true, toastTitle: "Updated schedule" },
          );
        }
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
      void queryClient.invalidateQueries({ queryKey: ["trash"] });
    },
  });

  const transitionMutation = useMutation({
    mutationFn: (vars: { entity: RealmEntity; toStatus: string }) =>
      client.transitionEntityStatus(
        vars.entity.id,
        vars.toStatus,
        `Transition to ${vars.toStatus}`,
        auth,
      ),
    onMutate: async (vars) => {
      setErrorMsg(null);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<RealmEntity[]>(queryKey);
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) =>
          item.id === vars.entity.id
            ? ({ ...item, status: vars.toStatus } as RealmEntity)
            : item,
        ),
      );
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      onBoardChanged();
      setErrorMsg(
        `Status transition failed (reverted): ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSuccess: (_data, vars) => {
      if (!undo || undo.isApplying) return;
      if (vars.entity.status !== vars.toStatus) {
        const oldStatus = vars.entity.status;
        const newStatus = vars.toStatus;
        undo.pushUndo(
          {
            category: "status",
            label: `Move "${vars.entity.name}" to ${newStatus}`,
            undo: async () => {
              await client.transitionEntityStatus(
                vars.entity.id,
                oldStatus,
                `Revert status to ${oldStatus}`,
                auth,
              );
            },
            redo: async () => {
              await client.transitionEntityStatus(
                vars.entity.id,
                newStatus,
                `Transition to ${newStatus}`,
                auth,
              );
            },
          },
          { showToast: true, toastTitle: `Status set to ${newStatus}` },
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
      void queryClient.invalidateQueries({ queryKey: ["trash"] });
    },
  });

  const moveTaskMutation = useMutation({
    mutationFn: (vars: {
      taskId: string;
      newParentTaskId: string | null;
      sortOrder: number;
    }) =>
      client.moveTask(vars.taskId, vars.newParentTaskId, vars.sortOrder, auth),
    onMutate: async (vars) => {
      setErrorMsg(null);
      await Promise.all([
        queryClient.cancelQueries({ queryKey }),
        queryClient.cancelQueries({ queryKey: relationshipsQueryKey }),
      ]);
      const previousEntities =
        queryClient.getQueryData<RealmEntity[]>(queryKey);
      const previousRels = queryClient.getQueryData<Relationship[]>(
        relationshipsQueryKey,
      );
      const prevRel = relationships.find(
        (r) => r.sourceId === vars.taskId && r.relationshipType === "PART_OF",
      );
      const previousParentTaskId = prevRel?.targetId ?? null;
      const prevTask = entityById.get(vars.taskId) as Task | undefined;
      const previousSortOrder = prevTask?.sortOrder ?? 0;
      const taskName = prevTask?.name ?? "Task";

      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) =>
          item.id === vars.taskId && item.entityKind === "task"
            ? ({ ...item, sortOrder: vars.sortOrder } as RealmEntity)
            : item,
        ),
      );

      queryClient.setQueryData<Relationship[]>(
        relationshipsQueryKey,
        (old = []) => {
          const filtered = old.filter(
            (r) =>
              !(r.sourceId === vars.taskId && r.relationshipType === "PART_OF"),
          );
          if (!vars.newParentTaskId) {
            return filtered;
          }
          return [
            ...filtered,
            {
              id: `optimistic-${vars.taskId}`,
              sourceId: vars.taskId,
              targetId: vars.newParentTaskId,
              relationshipType: "PART_OF",
              metadata: {},
              createdBy: auth.sub ?? `dev:${auth.role}`,
              createdAt: new Date().toISOString(),
            },
          ];
        },
      );

      return {
        previousEntities,
        previousRels,
        previousParentTaskId,
        previousSortOrder,
        taskName,
      };
    },
    onError: (err, _vars, context) => {
      if (context?.previousEntities) {
        queryClient.setQueryData(queryKey, context.previousEntities);
      }
      if (context?.previousRels) {
        queryClient.setQueryData(relationshipsQueryKey, context.previousRels);
      }
      setErrorMsg(
        `Move failed (reverted): ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSuccess: (_data, vars, context) => {
      if (!undo || undo.isApplying || !context) return;
      const oldParent = context.previousParentTaskId;
      const oldSort = context.previousSortOrder;
      const newParent = vars.newParentTaskId;
      const newSort = vars.sortOrder;
      const taskName = context.taskName;
      undo.pushUndo(
        {
          category: "move",
          label: `Move task "${taskName}"`,
          undo: async () => {
            await client.moveTask(vars.taskId, oldParent, oldSort, auth);
          },
          redo: async () => {
            await client.moveTask(vars.taskId, newParent, newSort, auth);
          },
        },
        {
          showToast: true,
          toastTitle: "Moved task",
        },
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
      void queryClient.invalidateQueries({ queryKey: ["trash"] });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (vars: { entity: RealmEntity; archived: boolean }) =>
      client.setEntityArchived(vars.entity.id, vars.archived, auth),
    onMutate: async (vars) => {
      setErrorMsg(null);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<RealmEntity[]>(queryKey);
      const nextArchivedAt = vars.archived ? new Date().toISOString() : null;
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) =>
          item.id === vars.entity.id
            ? ({ ...item, archivedAt: nextArchivedAt } as RealmEntity)
            : item,
        ),
      );
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      setErrorMsg(
        `Archive failed (reverted): ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSuccess: (_data, vars) => {
      if (!undo || undo.isApplying) return;
      const willArchive = vars.archived;
      undo.pushUndo(
        {
          category: "archive",
          label: willArchive
            ? `Archive "${vars.entity.name}"`
            : `Unarchive "${vars.entity.name}"`,
          undo: async () => {
            await client.setEntityArchived(vars.entity.id, !willArchive, auth);
          },
          redo: async () => {
            await client.setEntityArchived(vars.entity.id, willArchive, auth);
          },
        },
        {
          showToast: true,
          toastTitle: willArchive
            ? `Archived "${vars.entity.name}"`
            : `Unarchived "${vars.entity.name}"`,
        },
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
      void queryClient.invalidateQueries({ queryKey: ["trash"] });
    },
  });

  const deleteEntityMutation = useMutation({
    mutationFn: (vars: { entity: RealmEntity }) =>
      client.deleteEntity(vars.entity.id, auth),
    onMutate: async (vars) => {
      setErrorMsg(null);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<RealmEntity[]>(queryKey);
      const toRemove = new Set<string>([vars.entity.id]);
      if (vars.entity.entityKind === "task") {
        const queue = [vars.entity.id];
        while (queue.length > 0) {
          const current = queue.shift();
          if (!current) {
            continue;
          }
          for (const rel of relationships) {
            if (
              rel.relationshipType === "PART_OF" &&
              rel.targetId === current
            ) {
              if (!toRemove.has(rel.sourceId)) {
                toRemove.add(rel.sourceId);
                queue.push(rel.sourceId);
              }
            }
          }
        }
      }
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.filter((item) => !toRemove.has(item.id)),
      );
      if (selectedEntityId && toRemove.has(selectedEntityId)) {
        setSelectedEntityId(null);
      }
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      setErrorMsg(
        `Delete failed (reverted): ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSuccess: (_data, vars) => {
      if (!undo || undo.isApplying) return;
      undo.pushUndo(
        {
          category: "delete",
          label: `Delete "${vars.entity.name}"`,
          subtitle:
            vars.entity.entityKind === "task" ? "Task" : vars.entity.entityKind,
          undo: async () => {
            await client.restoreEntity(vars.entity.id, false, auth);
          },
          redo: async () => {
            await client.deleteEntity(vars.entity.id, auth);
          },
        },
        {
          showToast: true,
          toastTitle: `Deleted "${vars.entity.name}"`,
        },
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
      void queryClient.invalidateQueries({ queryKey: ["trash"] });
    },
  });

  const moveContextMutation = useMutation({
    mutationFn: (vars: {
      contextId: string;
      newParentContextId: string | null;
      sortOrder: number;
    }) =>
      client.moveContext(
        vars.contextId,
        vars.newParentContextId,
        vars.sortOrder,
        auth,
      ),
    onMutate: async (vars) => {
      setErrorMsg(null);
      const contextsQueryKey = [
        "entities",
        "context",
        auth.role,
        auth.sub,
      ] as const;
      await queryClient.cancelQueries({ queryKey: contextsQueryKey });
      await queryClient.cancelQueries({ queryKey: relationshipsQueryKey });
      const prevContexts =
        queryClient.getQueryData<RealmEntity[]>(contextsQueryKey);
      const prevRelationships = queryClient.getQueryData<Relationship[]>(
        relationshipsQueryKey,
      );
      const prevCtx = entityById.get(vars.contextId) as Context | undefined;
      const previousParentContextId = prevCtx?.parentContextId ?? null;
      const previousSortOrder = prevCtx?.sortOrder ?? 0;
      const contextName = prevCtx?.name ?? "Context";
      queryClient.setQueryData<RealmEntity[]>(contextsQueryKey, (old = []) =>
        old.map((item) =>
          item.id === vars.contextId && item.entityKind === "context"
            ? {
                ...item,
                parentContextId: vars.newParentContextId,
                sortOrder: vars.sortOrder,
              }
            : item,
        ),
      );
      queryClient.setQueryData<Relationship[]>(
        relationshipsQueryKey,
        (old = []) => {
          const withoutOld = old.filter(
            (r) =>
              !(
                r.sourceId === vars.contextId &&
                r.relationshipType === "PART_OF"
              ),
          );
          if (!vars.newParentContextId) {
            return withoutOld;
          }
          return [
            ...withoutOld,
            {
              id: `optimistic-ctx-${vars.contextId}`,
              sourceId: vars.contextId,
              targetId: vars.newParentContextId,
              relationshipType: "PART_OF",
              metadata: {},
              createdBy: auth.sub ?? auth.role,
              createdAt: new Date().toISOString(),
            },
          ];
        },
      );
      return {
        prevContexts,
        prevRelationships,
        contextsQueryKey,
        previousParentContextId,
        previousSortOrder,
        contextName,
      };
    },
    onError: (err, _vars, context) => {
      if (context?.prevContexts) {
        queryClient.setQueryData(
          context.contextsQueryKey,
          context.prevContexts,
        );
      }
      if (context?.prevRelationships) {
        queryClient.setQueryData(
          relationshipsQueryKey,
          context.prevRelationships,
        );
      }
      setErrorMsg(
        `Move context failed (reverted): ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSuccess: (_data, vars, context) => {
      if (!undo || undo.isApplying || !context) return;
      const oldParent = context.previousParentContextId;
      const oldSort = context.previousSortOrder;
      const newParent = vars.newParentContextId;
      const newSort = vars.sortOrder;
      const contextName = context.contextName;
      undo.pushUndo(
        {
          category: "move",
          label: `Move context "${contextName}"`,
          undo: async () => {
            await client.moveContext(vars.contextId, oldParent, oldSort, auth);
          },
          redo: async () => {
            await client.moveContext(vars.contextId, newParent, newSort, auth);
          },
        },
        {
          showToast: true,
          toastTitle: "Moved context",
        },
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
      void queryClient.invalidateQueries({ queryKey: ["trash"] });
    },
  });

  const handleCellUpdate = useCallback(
    (rowId: string, columnId: string, value: unknown) => {
      const target = entityById.get(rowId);
      if (!target) {
        return;
      }
      if (columnId === "name") {
        const nextName =
          typeof value === "string" ? value.trim() : String(value ?? "").trim();
        if (!nextName || nextName === target.name) {
          return;
        }
        updateEntityMutation.mutate({ entity: target, name: nextName });
      } else if (columnId === "status") {
        if (target.entityKind === "task") {
          return;
        }
        const nextStatus =
          typeof value === "string" ? value.trim() : String(value ?? "").trim();
        if (!nextStatus || nextStatus === target.status) {
          return;
        }
        transitionMutation.mutate({ entity: target, toStatus: nextStatus });
      } else if (columnId === "priority") {
        if (target.entityKind !== "task") {
          return;
        }
        const raw =
          typeof value === "string" ? value.trim() : String(value ?? "").trim();
        const nextPriority = raw === "" || raw === "none" ? null : Number(raw);
        if (
          nextPriority !== null &&
          (!Number.isInteger(nextPriority) || nextPriority < 0)
        ) {
          return;
        }
        const currentPriority = (target as Task).priority;
        if (nextPriority === currentPriority) {
          return;
        }
        updateEntityMutation.mutate({
          entity: target,
          priority: nextPriority,
        });
      }
    },
    [entityById, transitionMutation, updateEntityMutation],
  );

  const handleMoveCard = useCallback(
    (cardId: string, toColumn: string) => {
      const target = entityById.get(cardId);
      if (!target || target.status === toColumn) {
        return;
      }
      transitionMutation.mutate({ entity: target, toStatus: toColumn });
    },
    [entityById, transitionMutation],
  );

  const handleDrawerUpdated = useCallback(
    (updated: RealmEntity) => {
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) => (item.id === updated.id ? updated : item)),
      );
      onBoardChanged();
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
    },
    [onBoardChanged, queryClient, queryKey],
  );

  const handleMoveTask = useCallback(
    (taskId: string, newParentTaskId: string | null, sortOrder: number) => {
      moveTaskMutation.mutate({ taskId, newParentTaskId, sortOrder });
    },
    [moveTaskMutation],
  );

  const handleMoveContext = useCallback(
    (
      contextId: string,
      newParentContextId: string | null,
      sortOrder: number,
    ) => {
      moveContextMutation.mutate({
        contextId,
        newParentContextId,
        sortOrder,
      });
    },
    [moveContextMutation],
  );

  const handleToggleArchive = useCallback(
    (entity: RealmEntity) => {
      archiveMutation.mutate({
        entity,
        archived: !entity.archivedAt,
      });
    },
    [archiveMutation],
  );

  const handleDeleteEntity = useCallback(
    (entity: RealmEntity) => {
      deleteEntityMutation.mutate({ entity });
    },
    [deleteEntityMutation],
  );

  const executeTaskOperationMutation = useMutation({
    mutationFn: (vars: { taskId: string; payload: TaskOperationPayload }) =>
      client.executeTaskOperation(vars.taskId, vars.payload, auth),
    onSuccess: () => {
      onBoardChanged();
    },
    onError: (err) => {
      setErrorMsg(
        `Task operation failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
      void queryClient.invalidateQueries({ queryKey: ["status-transitions"] });
    },
  });

  const handleExecuteTaskOperation = useCallback(
    async (taskId: string, payload: TaskOperationPayload) => {
      return executeTaskOperationMutation.mutateAsync({ taskId, payload });
    },
    [executeTaskOperationMutation],
  );

  return {
    updateEntityMutation,
    transitionMutation,
    executeTaskOperationMutation,
    handleExecuteTaskOperation,
    archiveMutation,
    deleteEntityMutation,
    handleCellUpdate,
    handleMoveCard,
    handleDrawerUpdated,
    handleMoveTask,
    handleMoveContext,
    handleToggleArchive,
    handleDeleteEntity,
  };
}
