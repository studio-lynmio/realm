import {
  type QueryKey,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type {
  RealmEntity,
  Relationship,
  TaskOperationPayload,
  TaskPriority,
} from "../../domain/types";
import type { SchedulePatch } from "../../ui/SchedulePopover";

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
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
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
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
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

      return { previousEntities, previousRels };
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
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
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
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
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
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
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
      return { prevContexts, prevRelationships, contextsQueryKey };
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
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["entities"] });
      void queryClient.invalidateQueries({ queryKey: ["relationships"] });
    },
  });

  const handleCellUpdate = useCallback(
    (rowId: string, columnId: string, value: unknown) => {
      if (columnId !== "name") {
        return;
      }
      const target = entityById.get(rowId);
      if (!target) {
        return;
      }
      const nextName =
        typeof value === "string" ? value.trim() : String(value ?? "").trim();
      if (!nextName || nextName === target.name) {
        return;
      }
      updateEntityMutation.mutate({ entity: target, name: nextName });
    },
    [entityById, updateEntityMutation],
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
