import { Dropdown, Spin } from "antd";
import { useCallback, useState } from "react";
import type { WorkCalendarConfig } from "../../domain/calendarProjection";
import type { AuthSessionContext } from "../../domain/client";
import type { RealmDataClient } from "../../domain/clients/clientTypes";
import {
  type ExternalLinkRule,
  resolveExternalLink,
} from "../../domain/externalLinks";
import {
  getAllowedNextStatuses,
  getAvailableTaskOperations,
  getStatusCategory,
  STATUS_CATEGORY_LABELS,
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
  type Participant,
  type RealmEntity,
  type Relationship,
  TASK_TYPES,
  type Task,
  type TaskOperationPayload,
  type TaskPriority,
} from "../../domain/types";
import { type CalendarScheduleItem, CalendarView } from "../../ui/CalendarView";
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
import type { SubtasksDisplayMode } from "../../ui/ViewTopBar";
import type { CoreKind } from "../CreateEntityModal";
import { DocsView } from "../docs/DocsView";
import { TaskActionModal } from "./TaskActionModal";
import type { ViewMode } from "./useWorkbenchUrlState";

const GRID_COLUMNS: readonly GridColumnDef[] = [
  { id: "code", header: "Code", width: 150 },
  { id: "name", header: "Name", flexgrow: 1, editable: true },
  { id: "subtype", header: "Subtype", width: 140 },
  { id: "status", header: "Status", width: 130 },
  { id: "createdBy", header: "Created By", width: 150 },
];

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
  showNotes: boolean;
  showDescriptions?: boolean;
  showContextBadge?: boolean;
  showDependencyBadges?: boolean;
  showSubtaskBadge?: boolean;
  monochromeBullets?: boolean;
  visibleColumns?: string[];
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
  onChangePriority: (task: Task, priority: string) => void;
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
  ) => Promise<Task | undefined> | void;
  participants?: readonly Participant[];
  externalLinkRules: readonly ExternalLinkRule[];
  onSaveExternalLinkRules: (nextRules: ExternalLinkRule[]) => void;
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
  showNotes,
  showDescriptions,
  showContextBadge,
  showDependencyBadges,
  showSubtaskBadge,
  monochromeBullets,
  visibleColumns,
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
  onChangePriority,
  onUpdateSchedule,
  onMoveTask,
  onAssignTaskContext,
  onConvertTaskToContext,
  externalLinkRules,
  onSaveExternalLinkRules,
  onSaveTaskExternalLinks,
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
  onExecuteTaskOperation,
  participants,
}: WorkbenchContentProps) {
  const [actionModalState, setActionModalState] = useState<{
    task: Task;
    action: TaskOperationDescriptor;
  } | null>(null);

  const handleTaskAction = useCallback(
    async (task: Task, actionKey: string) => {
      const ops = getAvailableTaskOperations({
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
        case "resume":
          payload = { operation: "resume" };
          break;
        case "complete":
          payload = { operation: "complete" };
          break;
        case "complete_review":
          payload = { operation: "complete_review", decision: "approved" };
          break;
        default:
          break;
      }

      if (payload && onExecuteTaskOperation) {
        await onExecuteTaskOperation(task.id, payload);
      }
    },
    [auth, relationships, onExecuteTaskOperation],
  );

  return (
    <Spin
      spinning={spinning}
      className="realm-workbench-spin"
      style={{ height: "100%" }}
    >
      {activeKind === "task" && viewMode === "outliner" ? (
        <Dropdown
          trigger={["contextMenu"]}
          menu={{
            items: [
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
            ],
          }}
        >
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
              showNotes={showNotes}
              showDescriptions={showDescriptions}
              showContextBadge={showContextBadge}
              showDependencyBadges={showDependencyBadges}
              showSubtaskBadge={showSubtaskBadge}
              monochromeBullets={monochromeBullets}
              visibleColumns={visibleColumns}
              collapsedTaskIds={collapsedTaskIds}
              onToggleCollapseTask={onToggleCollapseTask}
              onExpandSubtasks={onExpandSubtasks}
              onCollapseSubtasks={onCollapseSubtasks}
              onUpdateDescription={onUpdateDescription}
              rootTaskId={focusedTaskId}
              getTaskActions={(task) =>
                getAvailableTaskOperations({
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
              composerVisibleFields={composerFields}
              composerFieldOptions={QUICK_TASK_FIELD_REGISTRY}
              onChangeComposerFields={onChangeComposerFields}
              taskTypeOptions={TASK_TYPES}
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
                onChangePriority(task, priority as TaskPriority)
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
        </Dropdown>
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
        <GridView
          rows={gridRows}
          columns={GRID_COLUMNS}
          onRowClick={(row) => {
            onSelectEntityId(String(row.id));
          }}
          onCellUpdate={onCellUpdate}
        />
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
    </Spin>
  );
}
