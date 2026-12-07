import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type {
  RealmEntity,
  TaskKind,
  TaskPriority,
  TaskType,
} from "../../domain/types";
import type { SchedulePatch } from "../../ui/SchedulePopover";

export function useEntityDetailMutations(params: {
  entity: RealmEntity | null;
  client: RealmDataClient;
  auth: AuthSessionContext;
  editable: boolean;
  name: string;
  description: string;
  setName: (name: string) => void;
  setSaving: (saving: boolean) => void;
  setErrorMsg: (msg: string | null) => void;
  onUpdated: (updated: RealmEntity) => void;
}) {
  const {
    entity,
    client,
    auth,
    editable,
    name,
    description,
    setName,
    setSaving,
    setErrorMsg,
    onUpdated,
  } = params;

  const runEntityUpdate = async (fn: () => Promise<RealmEntity>) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await fn();
      onUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAutoSaveName = async () => {
    if (!entity) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed === entity.name || !editable) {
      setName(entity.name);
      return;
    }
    await runEntityUpdate(() =>
      client.updateEntity(
        { id: entity.id, entityKind: entity.entityKind, name: trimmed },
        auth,
      ),
    );
  };

  const handleAutoSaveDescription = async () => {
    if (!entity || description === entity.description || !editable) {
      return;
    }
    await runEntityUpdate(() =>
      client.updateEntity(
        { id: entity.id, entityKind: entity.entityKind, description },
        auth,
      ),
    );
  };

  const handleTransition = async (toStatus: string) => {
    if (!entity) return;
    await runEntityUpdate(() =>
      client.transitionEntityStatus(
        entity.id,
        toStatus,
        `UI transition to ${toStatus}`,
        auth,
      ),
    );
  };

  const handlePriorityChange = async (priority: TaskPriority) => {
    if (!entity || entity.entityKind !== "task") return;
    await runEntityUpdate(() =>
      client.updateEntity(
        { id: entity.id, entityKind: "task", priority },
        auth,
      ),
    );
  };

  const handleTaskTypeChange = async (taskType: TaskType) => {
    if (!entity || entity.entityKind !== "task" || !editable) return;
    await runEntityUpdate(() =>
      client.updateEntity(
        { id: entity.id, entityKind: "task", taskType },
        auth,
      ),
    );
  };

  const handleTaskKindChange = async (taskKind: TaskKind) => {
    if (!entity || entity.entityKind !== "task" || !editable) return;
    await runEntityUpdate(() =>
      client.updateEntity(
        { id: entity.id, entityKind: "task", taskKind },
        auth,
      ),
    );
  };

  const handleScheduleChange = async (patch: SchedulePatch) => {
    if (!entity || entity.entityKind !== "task" || !editable) return;
    await runEntityUpdate(() =>
      client.updateEntity(
        {
          id: entity.id,
          entityKind: "task",
          ...(patch.deferUntil !== undefined
            ? patch.deferUntil === null
              ? { clearDeferUntil: true }
              : { deferUntil: patch.deferUntil }
            : {}),
          ...(patch.plannedAt !== undefined
            ? patch.plannedAt === null
              ? { clearPlannedAt: true }
              : { plannedAt: patch.plannedAt }
            : {}),
          ...(patch.dueAt !== undefined
            ? patch.dueAt === null
              ? { clearDueAt: true }
              : { dueAt: patch.dueAt }
            : {}),
          ...(patch.estimatedHours !== undefined
            ? patch.estimatedHours === null
              ? { clearEstimatedHours: true }
              : { estimatedHours: patch.estimatedHours }
            : {}),
        },
        auth,
      ),
    );
  };

  return {
    runEntityUpdate,
    handleAutoSaveName,
    handleAutoSaveDescription,
    handleTransition,
    handlePriorityChange,
    handleTaskTypeChange,
    handleTaskKindChange,
    handleScheduleChange,
  };
}
