import { App as AntdApp, Dropdown, type MenuProps, Spin } from "antd";
import { useCallback, useMemo, useState } from "react";
import type { WorkflowTaskBinding } from "../../domain/bpmn/types";
import { getWorkflowTaskBindingByRealmTaskId } from "../../domain/bpmn/workflowClient";
import type { WorkCalendarConfig } from "../../domain/calendarProjection";
import type { AuthSessionContext } from "../../domain/client";
import type { RealmDataClient } from "../../domain/clients/clientTypes";
import {
  type ExternalLinkRule,
  resolveExternalLink,
} from "../../domain/externalLinks";
import {
  evaluateAvailableTaskOperations,
  getAllowedNextStatuses,
  getStatusCategory,
  STATUS_CATEGORY_LABELS,
  STATUS_OPTIONS_BY_KIND,
  type TaskOperationDescriptor,
} from "../../domain/stateMachine";
import {
  getTaskAvailability,
  getTaskDependencySummary,
} from "../../domain/taskAvailability";
import { QUICK_TASK_FIELD_REGISTRY } from "../../domain/taskFieldConfig";
import { isDescendantTask, type TaskGroupBy } from "../../domain/taskTree";
import {
  type Context,
  type EntityExternalLink,
  type EntityKind,
  type Participant,
  type RealmEntity,
  type Relationship,
  TASK_FUNCTIONAL_CLASSES,
  TASK_PRIORITIES,
  type Task,
  type TaskOperationPayload,
  type TaskPriority,
} from "../../domain/types";
import { type CalendarScheduleItem, CalendarView } from "../../ui/CalendarView";
import { CanvasContextMenu } from "../../ui/CanvasContextMenu";
import {
  type ContextOutlinerNode,
  ContextOutlinerTable,
  type ContextTaskCount,
} from "../../ui/ContextOutlinerTable";
import { type GridColumnDef, GridView } from "../../ui/GridView";
import type { InlineTaskDraft } from "../../ui/InlineTaskComposer";
import {
  type KanbanCardItem,
  type KanbanColumnDef,
  KanbanView,
} from "../../ui/KanbanView";
import type { SchedulePatch } from "../../ui/SchedulePopover";
import {
  type OutlinerGroup,
  TaskOutlinerTable,
} from "../../ui/TaskOutlinerTable";
import { formatPriorityLabel } from "../../ui/theme";
import type { SubtasksDisplayMode } from "../../ui/ViewTopBar";
import type { CoreKind } from "../CreateEntityModal";
import { DocsView } from "../docs/DocsView";
import { useUndoOptional } from "../undo/UndoContext";
import { WorkflowTaskCompletionDrawer } from "../workflows";
import { TaskActionModal } from "./TaskActionModal";
import { useTaskTransitionRules } from "./useTaskTransitionRules";
import type { ViewMode } from "./useWorkbenchUrlState";

export interface WorkbenchContentProps {
  client: RealmDataClient;
  spinning: boolean;
  activeKind: CoreKind;
  viewMode: ViewMode;
  auth: AuthSessionContext;
  selectedContextId?: string | null;
  selectedDocId?: string | null;
  onSelectDocId?: (docId: string | null) => void;
  groupBy: TaskGroupBy;
  subtasksDisplayMode: SubtasksDisplayMode;
  dimUnavailable: boolean;
  dimFinalized?: boolean;
  ownerDisplayMode?: "avatar_only" | "avatar_name";
  globalFilter?: string;
  onGlobalFilterChange?: (filter: string) => void;
  showDescriptions: boolean;
  showContextBadge?: boolean;
  showDependencyBadges?: boolean;
  showSubtaskBadge?: boolean;
  monochromeBullets?: boolean;
  visibleColumns?: string[];
  enableColumnCustomization?: boolean;
  actionsColumnConfig?: import("../../domain/viewSettings").ActionsColumnConfig;
  statusColumnConfig?: import("../../domain/viewSettings").StatusColumnConfig;
  sizingResetRevision?: number;
  onExpandAll?: () => void;
  onCollapseAll?: () => void;
  collapsedTaskIds?: ReadonlySet<string>;
  onToggleCollapseTask?: (taskId: string, recursive?: boolean) => void;
  onExpandSubtasks?: (taskId: string) => void;
  onCollapseSubtasks?: (taskId: string) => void;
  focusedTaskId: string | null;
  showClosed: boolean;
  boardRevision: number;
  collabWsUrl?: string | null | undefined;
  taskTreeGroups: readonly OutlinerGroup<Task>[];
  allTaskEntities: readonly Task[];
  getTaskContextLabel?: (task: Task) => string | null;
  getTaskContextLabels?: (task: Task) => readonly string[];
  relationships: readonly Relationship[];
  composerFields: readonly string[];
  onChangeComposerFields: (keys: string[]) => void;
  defaultContextId?: string | null | undefined;
  contextOptions?: ReadonlyArray<{ id: string; label: string }> | undefined;
  selectedTaskIds: ReadonlySet<string>;
  onToggleSelectTask: (task: Task) => void;
  onSelectEntityId: (id: string) => void;
  onFocusTask: (taskId: string) => void;
  onCopyLink: (entity: RealmEntity) => void;
  onCopyMarkdownLink: (task: Task) => void;
  onCopyCode: (entity: RealmEntity) => void;
  onOpenInNewTab: (entity: RealmEntity) => void;
  onOpenInDrawer: (task: Task) => void;
  onToggleArchive: (entity: RealmEntity) => void;
  onDeleteTask: (entity: RealmEntity) => void;
  onRenameTask: (task: Task, nextName: string) => void;
  onUpdateDescription: (task: Task, nextDescription: string) => void;
  onCreateSubtask: (
    parentTask: Task,
    title: string,
    draft?: InlineTaskDraft,
  ) => Promise<void>;
  onCreateTaskInGroup: (
    groupKey: string,
    title: string,
    draft?: InlineTaskDraft,
  ) => Promise<void>;
  onTransitionStatus: (task: Task, toStatus: string) => void;
  onTransitionEntityStatus?:
    | ((entity: RealmEntity, toStatus: string) => void)
    | undefined;
  onChangePriority: (task: Task, priority: TaskPriority) => void;
  onUpdateSchedule: (task: Task, patch: SchedulePatch) => void;
  onMoveTask: (
    taskId: string,
    newParentTaskId: string | null,
    sortOrder: number,
  ) => void;
  onAssignTaskContext?: (
    task: Task,
    contextId: string,
    contextLabel?: string,
  ) => void;
  onConvertTaskToContext?: (task: Task, contextType: string) => void;
  onExecuteTaskOperation?: (
    taskId: string,
    payload: TaskOperationPayload,
  ) => Promise<Task | undefined> | undefined;
  participants?: readonly Participant[];
  externalLinkRules: readonly ExternalLinkRule[];
  onSaveExternalLinkRules: (nextRules: ExternalLinkRule[]) => void;
  onOpenTrash?: () => void;
  showActionTooltips?: boolean | undefined;
  entityById?: ReadonlyMap<string, RealmEntity>;
  onSelectionChange?: (selectedIds: string[]) => void;
  onSaveTaskExternalLinks: (
    task: Task,
    nextLinks: EntityExternalLink[],
  ) => Promise<void>;
  gridRows: Array<Record<string, unknown>>;
  onCellUpdate: (rowId: string, columnId: string, value: unknown) => void;
  calendarItems: CalendarScheduleItem[];
  calendarRevision: number;
  workCalendarConfig: WorkCalendarConfig;
  onAddOverride: (
    ov: Omit<WorkCalendarConfig["overrides"][number], "id">,
  ) => void;
  onRemoveOverride: (id: string) => void;
  onSelectCalendarItem: (eventId: string) => void;
  onRescheduleCalendarItem: (
    eventId: string,
    nextStart: Date,
    nextEnd: Date,
  ) => Promise<void>;
  kanbanColumns: KanbanColumnDef[];
  kanbanCards: KanbanCardItem[];
  onMoveCard: (cardId: string, toColumn: string) => void;
  contextTreeNodes: readonly ContextOutlinerNode<Context>[];
  taskCountsByContextId: ReadonlyMap<string, ContextTaskCount>;
  onOpenContextTasks: (ctx: Context) => void;
  onAddSubContext: (parentCtx: Context) => void;
  onRenameContext: (ctx: Context, nextName: string) => void;
  onTransitionContextStatus: (ctx: Context, toStatus: string) => void;
  onMoveContext: (
    contextId: string,
    newParentId: string | null,
    sortOrder: number,
  ) => void;
  onSaveContextExternalLinks: (
    ctx: Context,
    nextLinks: EntityExternalLink[],
  ) => Promise<void>;
}

export function WorkbenchContent({
  client,
  spinning,
  activeKind,
  viewMode,
  auth,
  selectedContextId,
  selectedDocId,
  onSelectDocId,
  groupBy,
  subtasksDisplayMode,
  dimUnavailable,
  dimFinalized = true,
  ownerDisplayMode = "avatar_only",
  globalFilter,
  onGlobalFilterChange,
  showDescriptions,
  showContextBadge,
  showDependencyBadges,
  showSubtaskBadge,
  monochromeBullets,
  visibleColumns,
  enableColumnCustomization,
  actionsColumnConfig,
  statusColumnConfig,
  sizingResetRevision,
  onExpandAll,
  onCollapseAll,
  collapsedTaskIds,
  onToggleCollapseTask,
  onExpandSubtasks,
  onCollapseSubtasks,
  focusedTaskId,
  showClosed,
  boardRevision,
  collabWsUrl,
  taskTreeGroups,
  allTaskEntities,
  getTaskContextLabel,
  getTaskContextLabels,
  relationships,
  composerFields,
  onChangeComposerFields,
  defaultContextId,
  contextOptions,
  selectedTaskIds,
  onToggleSelectTask,
  onSelectEntityId,
  onFocusTask,
  onCopyLink,
  onCopyMarkdownLink,
  onCopyCode,
  onOpenInNewTab,
  onOpenInDrawer,
  onToggleArchive,
  onDeleteTask,
  onRenameTask,
  onUpdateDescription,
  onCreateSubtask,
  onCreateTaskInGroup,
  onTransitionStatus,
  onTransitionEntityStatus,
  onChangePriority,
  onUpdateSchedule,
  onMoveTask,
  onAssignTaskContext,
  onConvertTaskToContext,
  externalLinkRules,
  onSaveExternalLinkRules,
  onSaveTaskExternalLinks,
  entityById,
  onSelectionChange,
  gridRows,
  onCellUpdate,
  calendarItems,
  calendarRevision,
  workCalendarConfig,
  onAddOverride,
  onRemoveOverride,
  onSelectCalendarItem,
  onRescheduleCalendarItem,
  kanbanColumns,
  kanbanCards,
  onMoveCard,
  contextTreeNodes,
  taskCountsByContextId,
  onOpenContextTasks,
  onAddSubContext,
  onRenameContext,
  onTransitionContextStatus,
  onMoveContext,
  onSaveContextExternalLinks,
  onOpenTrash,
  onExecuteTaskOperation,
  participants,
  showActionTooltips,
}: WorkbenchContentProps) {
  const { modal } = AntdApp.useApp();
  const undo = useUndoOptional();
  const canUndo = (undo?.undoStack.length ?? 0) > 0;
  const canRedo = (undo?.redoStack.length ?? 0) > 0;
  const handleUndo = useCallback(() => {
    void undo?.undoLatest();
  }, [undo]);
  const handleRedo = useCallback(() => {
    void undo?.redoLatest();
  }, [undo]);

  const participantNameById = useMemo(() => {
    const map = new Map<string, string>();
    if (participants) {
      for (const p of participants) {
        map.set(p.id, p.name || p.code || p.id);
      }
    }
    return map;
  }, [participants]);

  const transitionRules = useTaskTransitionRules(client, auth);

  const [actionModalState, setActionModalState] = useState<{
    task: Task;
    action: TaskOperationDescriptor;
  } | null>(null);

  const [workflowCompleteState, setWorkflowCompleteState] = useState<{
    task: Task;
    binding: WorkflowTaskBinding;
  } | null>(null);

  const handleTaskAction = useCallback(
    async (task: Task, actionKey: string) => {
      const ops = evaluateAvailableTaskOperations(transitionRules, {
        task,
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        relationships,
      });
      const desc = ops.find((o) => o.key === actionKey);
      if (!desc || desc.disabled) return;

      if (desc.requiresInput) {
        setActionModalState({ task, action: desc });
        return;
      }

      if (desc.operation === "complete") {
        let binding: WorkflowTaskBinding | null = null;
        try {
          binding = await getWorkflowTaskBindingByRealmTaskId(task.id, auth);
        } catch {
          binding = null;
        }
        if (binding && binding.bindingStatus === "active") {
          setWorkflowCompleteState({ task, binding });
          return;
        }
      }

      let payload: TaskOperationPayload | null = null;
      switch (desc.operation) {
        case "activate":
          payload = { operation: "activate" };
          break;
        case "claim":
          payload = { operation: "claim" };
          break;
        case "start":
          payload = { operation: "start" };
          break;
        case "stop":
          payload = { operation: "stop" };
          break;
        case "release":
          payload = { operation: "release" };
          break;
        case "suspend":
          payload = { operation: "suspend" };
          break;
        case "resume":
          payload = { operation: "resume" };
          break;
        case "complete":
          payload = { operation: "complete" };
          break;
        case "approve_review":
          payload = { operation: "approve_review" };
          break;
        default:
          break;
      }

      if (payload && onExecuteTaskOperation) {
        await onExecuteTaskOperation(task.id, payload);
      }
    },
    [auth, relationships, onExecuteTaskOperation, transitionRules],
  );

  const extraMenuItems = useMemo(() => {
    if (activeKind === "task" && viewMode === "outliner") {
      return [
        {
          key: "expand-all",
          label: "Expand all",
          onClick: () => onExpandAll?.(),
        },
        {
          key: "collapse-all",
          label: "Collapse all",
          onClick: () => onCollapseAll?.(),
        },
      ];
    }
    if (viewMode === "grid" && selectedTaskIds.size > 0) {
      return [
        {
          key: "clear-selection",
          label: `Clear selection (${selectedTaskIds.size})`,
          onClick: () => onSelectionChange?.([]),
        },
      ];
    }
    return undefined;
  }, [
    activeKind,
    viewMode,
    onExpandAll,
    onCollapseAll,
    selectedTaskIds.size,
    onSelectionChange,
  ]);

  const gridColumns = useMemo<readonly GridColumnDef[]>(() => {
    const statusCandidates = (STATUS_OPTIONS_BY_KIND[
      activeKind as EntityKind
    ] ?? []) as readonly string[];
    const statusOptions = statusCandidates.map((st) => ({
      id: st,
      label: st.replace(/_/g, " "),
    }));

    const taskPriorityOptions = TASK_PRIORITIES.map((p) => ({
      id: p === null ? "none" : String(p),
      label: formatPriorityLabel(p),
    }));

    const baseCols: GridColumnDef[] = [
      { id: "code", header: "Code", width: 140 },
      {
        id: "name",
        header: "Name",
        flexgrow: 1,
        editable: true,
        editorType: "text",
      },
      { id: "subtype", header: "Subtype", width: 130 },
      {
        id: "status",
        header: "Status",
        width: 130,
        editable: activeKind !== "task",
        editorType: "richselect",
        options: statusOptions,
      },
    ];

    if (activeKind === "task") {
      baseCols.push(
        {
          id: "priority",
          header: "Priority",
          width: 110,
          editable: true,
          editorType: "richselect",
          options: taskPriorityOptions,
        },
        { id: "contextName", header: "Context", width: 140 },
        { id: "dueAt", header: "Due Date", width: 130 },
        { id: "estimatedHours", header: "Est. Hours", width: 100 },
      );
    } else if (activeKind === "asset") {
      baseCols.push(
        { id: "dccSoftware", header: "DCC Software", width: 130 },
        { id: "versionLabel", header: "Version", width: 110 },
        { id: "contextName", header: "Context", width: 140 },
      );
    } else if (activeKind === "context") {
      baseCols.push(
        { id: "frameRange", header: "Frame Range", width: 130 },
        { id: "fps", header: "FPS", width: 90 },
      );
    }

    baseCols.push(
      { id: "createdBy", header: "Created By", width: 130 },
      { id: "updatedAt", header: "Updated At", width: 140 },
    );

    return baseCols;
  }, [activeKind]);

  const [gridMenuState, setGridMenuState] = useState<{
    open: boolean;
    target: RealmEntity | null;
    x: number;
    y: number;
  }>({
    open: false,
    target: null,
    x: 0,
    y: 0,
  });

  const rowMenuItems = useMemo(() => {
    const target = gridMenuState.target;
    if (!target) return [];

    let statusChildren: Array<{
      key: string;
      label: string;
      onClick: () => void;
    }> = [];

    if (target.entityKind === "task") {
      const taskOps = evaluateAvailableTaskOperations(transitionRules, {
        task: target as Task,
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        relationships,
      }).filter((op) => !op.disabled);

      statusChildren = taskOps.map((op) => ({
        key: `action-${op.key}`,
        label: op.label,
        onClick: () => {
          setGridMenuState((prev) => ({ ...prev, open: false }));
          void handleTaskAction(target as Task, op.key);
        },
      }));
    } else {
      const allowedStatuses = getAllowedNextStatuses({
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        entity: target,
      });

      statusChildren = allowedStatuses.map((st) => ({
        key: `status-${st}`,
        label: st.replace(/_/g, " "),
        onClick: () => {
          if (onTransitionEntityStatus) {
            onTransitionEntityStatus(target, st);
          } else if (target.entityKind === "context") {
            onTransitionContextStatus(target as Context, st);
          }
          setGridMenuState((prev) => ({ ...prev, open: false }));
        },
      }));
    }

    const priorityChildren =
      target.entityKind === "task"
        ? TASK_PRIORITIES.map((p) => ({
            key: `priority-${p === null ? "none" : String(p)}`,
            label: formatPriorityLabel(p),
            onClick: () => {
              onChangePriority(target as Task, p);
              setGridMenuState((prev) => ({ ...prev, open: false }));
            },
          }))
        : [];

    const items: NonNullable<MenuProps["items"]> = [
      {
        key: "open-detail",
        label: "Open details",
        onClick: () => {
          onSelectEntityId(target.id);
          setGridMenuState((prev) => ({ ...prev, open: false }));
        },
      },
      { type: "divider" },
      {
        key: "copy-link",
        label: "Copy link",
        onClick: () => {
          onCopyLink(target);
          setGridMenuState((prev) => ({ ...prev, open: false }));
        },
      },
      {
        key: "copy-id",
        label: "Copy ID",
        onClick: () => {
          onCopyCode(target);
          setGridMenuState((prev) => ({ ...prev, open: false }));
        },
      },
      {
        key: "open-tab",
        label: "Open in new tab",
        onClick: () => {
          onOpenInNewTab(target);
          setGridMenuState((prev) => ({ ...prev, open: false }));
        },
      },
      { type: "divider" },
    ];

    if (statusChildren.length > 0) {
      items.push({
        key: "status-submenu",
        label: target.entityKind === "task" ? "Actions" : "Status",
        children: statusChildren,
      });
    }

    if (priorityChildren.length > 0) {
      items.push({
        key: "priority-submenu",
        label: "Priority",
        children: priorityChildren,
      });
    }

    items.push(
      { type: "divider" },
      {
        key: "archive",
        label: target.archivedAt ? "Restore from archive" : "Archive",
        onClick: () => {
          onToggleArchive(target);
          setGridMenuState((prev) => ({ ...prev, open: false }));
        },
      },
      {
        key: "delete",
        danger: true,
        label: "Delete",
        onClick: () => {
          setGridMenuState((prev) => ({ ...prev, open: false }));
          if (target.entityKind === "context") {
            modal.confirm({
              title: `Delete context "${target.name}"?`,
              content:
                "Deleting this context will move it and all its nested sub-contexts, tasks, and assets to the Trash. You can restore them from Trash.",
              okText: "Delete",
              okButtonProps: { danger: true },
              onOk: () => {
                onDeleteTask(target);
              },
            });
          } else {
            onDeleteTask(target);
          }
        },
      },
    );

    return items;
  }, [
    gridMenuState.target,
    auth,
    onSelectEntityId,
    onCopyLink,
    onCopyCode,
    onOpenInNewTab,
    onTransitionEntityStatus,
    onTransitionContextStatus,
    onChangePriority,
    onToggleArchive,
    onDeleteTask,
    modal.confirm,
    relationships,
    handleTaskAction,
    transitionRules,
  ]);

  return (
    <Spin
      spinning={spinning}
      className="realm-workbench-spin"
      style={{ height: "100%" }}
    >
      <CanvasContextMenu
        canUndo={canUndo}
        canRedo={canRedo}
        latestUndoLabel={undo?.latestUndo?.label ?? null}
        latestRedoLabel={undo?.latestRedo?.label ?? null}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenTrash={onOpenTrash}
        extraMenuItems={extraMenuItems}
      >
        {activeKind === "task" && viewMode === "outliner" ? (
          <div
            style={{
              minHeight: "100%",
              flex: 1,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <TaskOutlinerTable<Task>
              groups={taskTreeGroups}
              showGroupHeaders={groupBy !== "none"}
              groupByMode={groupBy}
              subtasksDisplayMode={subtasksDisplayMode}
              dimUnavailable={dimUnavailable}
              dimFinalized={dimFinalized}
              ownerDisplayMode={ownerDisplayMode}
              globalFilter={globalFilter}
              showDescriptions={showDescriptions}
              showContextBadge={showContextBadge}
              showDependencyBadges={showDependencyBadges}
              showSubtaskBadge={showSubtaskBadge}
              monochromeBullets={monochromeBullets}
              visibleColumns={visibleColumns}
              enableColumnCustomization={enableColumnCustomization}
              actionsColumnConfig={actionsColumnConfig}
              statusColumnConfig={statusColumnConfig}
              sizingResetRevision={sizingResetRevision}
              showActionTooltips={showActionTooltips}
              collapsedTaskIds={collapsedTaskIds}
              onToggleCollapseTask={onToggleCollapseTask}
              onExpandSubtasks={onExpandSubtasks}
              onCollapseSubtasks={onCollapseSubtasks}
              onUpdateDescription={onUpdateDescription}
              rootTaskId={focusedTaskId}
              getTaskActions={(task) =>
                evaluateAvailableTaskOperations(transitionRules, {
                  task,
                  role: auth.role,
                  sub: auth.sub,
                  actorId: auth.actorId,
                  relationships,
                })
              }
              onTaskAction={handleTaskAction}
              getAllowedNextStatuses={(task) =>
                getAllowedNextStatuses({
                  role: auth.role,
                  sub: auth.sub,
                  actorId: auth.actorId,
                  entity: task,
                })
              }
              getStatusStage={(status) => {
                const cat = getStatusCategory("task", status);
                return { key: cat, label: STATUS_CATEGORY_LABELS[cat] };
              }}
              getTaskAvailability={(task) =>
                getTaskAvailability(task, allTaskEntities, relationships)
              }
              getTaskDependencies={(task) =>
                getTaskDependencySummary(task, allTaskEntities, relationships)
              }
              {...(getTaskContextLabel ? { getTaskContextLabel } : {})}
              {...(getTaskContextLabels ? { getTaskContextLabels } : {})}
              getTaskOwnerLabel={(task) =>
                task.assigneeId
                  ? (participantNameById.get(task.assigneeId) ??
                    task.assigneeId.slice(0, 8))
                  : null
              }
              composerVisibleFields={composerFields}
              composerFieldOptions={QUICK_TASK_FIELD_REGISTRY}
              onChangeComposerFields={onChangeComposerFields}
              taskTypeOptions={TASK_FUNCTIONAL_CLASSES}
              defaultContextId={defaultContextId ?? selectedContextId}
              contextOptions={contextOptions}
              isDescendant={(ancestorId, candidateId) =>
                isDescendantTask(ancestorId, candidateId, relationships)
              }
              onOpenDetail={(task) => onSelectEntityId(task.id)}
              onFocusTask={(task) => onFocusTask(task.id)}
              onCopyLink={onCopyLink}
              onCopyMarkdownLink={onCopyMarkdownLink}
              onCopyCode={onCopyCode}
              onOpenInNewTab={onOpenInNewTab}
              onOpenInDrawer={onOpenInDrawer}
              onToggleArchive={onToggleArchive}
              onDeleteTask={onDeleteTask}
              selectedTaskIds={selectedTaskIds}
              onToggleSelectTask={onToggleSelectTask}
              onRenameTask={onRenameTask}
              onCreateSubtask={onCreateSubtask}
              onCreateTaskInGroup={onCreateTaskInGroup}
              onTransitionStatus={onTransitionStatus}
              onChangePriority={(task, priority) =>
                onChangePriority(task, priority)
              }
              onUpdateSchedule={onUpdateSchedule}
              onMoveTask={onMoveTask}
              {...(onAssignTaskContext ? { onAssignTaskContext } : {})}
              {...(onConvertTaskToContext ? { onConvertTaskToContext } : {})}
              externalLinkRules={externalLinkRules}
              onSaveExternalLinkRules={onSaveExternalLinkRules}
              resolveTaskExternalLinks={(task) =>
                (task.externalLinks ?? [])
                  .map((l) => resolveExternalLink(l, externalLinkRules))
                  .filter((r): r is NonNullable<typeof r> => r !== null)
              }
              resolveCandidateExternalLink={(url) =>
                resolveExternalLink({ id: "preview", url }, externalLinkRules)
              }
              onSaveTaskExternalLinks={onSaveTaskExternalLinks}
            />
          </div>
        ) : activeKind === "context" && viewMode === "outliner" ? (
          <ContextOutlinerTable<Context>
            nodes={contextTreeNodes}
            taskCountsByContextId={taskCountsByContextId}
            getAllowedNextStatuses={(ctx) =>
              getAllowedNextStatuses({
                role: auth.role,
                sub: auth.sub,
                actorId: auth.actorId,
                entity: ctx,
              })
            }
            onOpenDetail={(ctx) => onSelectEntityId(ctx.id)}
            onOpenContextTasks={onOpenContextTasks}
            onAddSubContext={onAddSubContext}
            onRenameContext={onRenameContext}
            onTransitionStatus={onTransitionContextStatus}
            onMoveContext={onMoveContext}
            onToggleArchive={onToggleArchive}
            onDeleteContext={onDeleteTask}
            onCopyLink={onCopyLink}
            onCopyCode={onCopyCode}
            onOpenInNewTab={onOpenInNewTab}
            externalLinkRules={externalLinkRules}
            onSaveExternalLinkRules={onSaveExternalLinkRules}
            resolveContextExternalLinks={(ctx) =>
              (ctx.externalLinks ?? [])
                .map((l) => resolveExternalLink(l, externalLinkRules))
                .filter((r): r is NonNullable<typeof r> => r !== null)
            }
            resolveCandidateExternalLink={(url) =>
              resolveExternalLink({ id: "preview", url }, externalLinkRules)
            }
            onSaveContextExternalLinks={onSaveContextExternalLinks}
          />
        ) : viewMode === "pages" ? (
          <DocsView
            client={client}
            auth={auth}
            contextId={selectedContextId ?? null}
            selectedDocId={selectedDocId ?? null}
            onSelectDocId={(id) => onSelectDocId?.(id)}
            onOpenEntityDetail={(id) => onSelectEntityId(id)}
            collabWsUrl={collabWsUrl}
          />
        ) : viewMode === "grid" ? (
          <>
            <GridView
              rows={gridRows}
              columns={gridColumns}
              selectedIds={selectedTaskIds}
              onSelectionChange={onSelectionChange}
              onOpenRowDetail={(row) => {
                onSelectEntityId(String(row.id));
              }}
              onRowContextMenu={(row, event) => {
                const target =
                  entityById?.get(String(row.id)) ??
                  (row as unknown as RealmEntity);
                setGridMenuState({
                  open: true,
                  target,
                  x: event.clientX,
                  y: event.clientY,
                });
              }}
              onCellUpdate={onCellUpdate}
              undoRevision={undo?.revision ?? 0}
            />
            {gridMenuState.open && (
              <Dropdown
                open={gridMenuState.open}
                onOpenChange={(nextOpen) => {
                  if (!nextOpen) {
                    setGridMenuState((prev) => ({ ...prev, open: false }));
                  }
                }}
                menu={{ items: rowMenuItems }}
                destroyOnHidden
              >
                <div
                  style={{
                    position: "fixed",
                    left: gridMenuState.x,
                    top: gridMenuState.y,
                    width: 1,
                    height: 1,
                    pointerEvents: "none",
                  }}
                />
              </Dropdown>
            )}
          </>
        ) : viewMode === "calendar" && activeKind === "task" ? (
          <CalendarView
            items={calendarItems}
            resetKey={`${calendarRevision}-${workCalendarConfig.overrides.length}`}
            overrides={workCalendarConfig.overrides}
            onAddOverride={onAddOverride}
            onRemoveOverride={onRemoveOverride}
            onSelectItem={onSelectCalendarItem}
            onRescheduleItem={(id, start, end) =>
              void onRescheduleCalendarItem(id, start, end)
            }
          />
        ) : (
          <KanbanView
            key={`${activeKind}-${boardRevision}-${showClosed}`}
            columns={kanbanColumns}
            cards={kanbanCards}
            resetKey={`${activeKind}-${boardRevision}-${showClosed}`}
            onMoveCard={onMoveCard}
            onSelectCard={onSelectEntityId}
          />
        )}
      </CanvasContextMenu>
      <TaskActionModal
        open={actionModalState !== null}
        task={actionModalState?.task ?? null}
        actionDescriptor={actionModalState?.action ?? null}
        participants={participants}
        onCancel={() => setActionModalState(null)}
        onSubmit={async (payload) => {
          if (actionModalState && onExecuteTaskOperation) {
            await onExecuteTaskOperation(actionModalState.task.id, payload);
            setActionModalState(null);
          }
        }}
      />
      <WorkflowTaskCompletionDrawer
        open={workflowCompleteState !== null}
        onClose={() => setWorkflowCompleteState(null)}
        task={workflowCompleteState?.task ?? null}
        binding={workflowCompleteState?.binding ?? null}
        onSubmit={async (outputData) => {
          if (!workflowCompleteState || !onExecuteTaskOperation) return;
          await onExecuteTaskOperation(workflowCompleteState.task.id, {
            operation: "complete",
            outputData,
          });
        }}
      />
    </Spin>
  );
}
