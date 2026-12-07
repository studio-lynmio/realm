import { Spin } from "antd";
import type { WorkCalendarConfig } from "../../domain/calendarProjection";
import type { AuthSessionContext } from "../../domain/client";
import {
  type ExternalLinkRule,
  resolveExternalLink,
} from "../../domain/externalLinks";
import {
  getAllowedNextStatuses,
  getStatusCategory,
  STATUS_CATEGORY_LABELS,
} from "../../domain/stateMachine";
import {
  getTaskAvailability,
  getTaskDependencySummary,
} from "../../domain/taskAvailability";
import { QUICK_TASK_FIELD_REGISTRY } from "../../domain/taskFieldConfig";
import { isDescendantTask, type TaskGroupBy } from "../../domain/taskTree";
import {
  type EntityExternalLink,
  type RealmEntity,
  type Relationship,
  TASK_TYPES,
  type Task,
  type TaskPriority,
} from "../../domain/types";
import { type CalendarScheduleItem, CalendarView } from "../../ui/CalendarView";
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
import type { ViewMode } from "./useWorkbenchUrlState";

const GRID_COLUMNS: readonly GridColumnDef[] = [
  { id: "code", header: "Code", width: 150 },
  { id: "name", header: "Name", flexgrow: 1, editable: true },
  { id: "subtype", header: "Subtype", width: 140 },
  { id: "status", header: "Status", width: 130 },
  { id: "createdBy", header: "Created By", width: 150 },
];

export interface WorkbenchContentProps {
  spinning: boolean;
  activeKind: CoreKind;
  viewMode: ViewMode;
  auth: AuthSessionContext;
  groupBy: TaskGroupBy;
  subtasksDisplayMode: SubtasksDisplayMode;
  dimUnavailable: boolean;
  focusedTaskId: string | null;
  showClosed: boolean;
  boardRevision: number;
  taskTreeGroups: readonly OutlinerGroup<Task>[];
  allTaskEntities: readonly Task[];
  relationships: readonly Relationship[];
  composerFields: readonly string[];
  onChangeComposerFields: (keys: string[]) => void;
  selectedTaskIds: ReadonlySet<string>;
  onToggleSelectTask: (task: Task) => void;
  onSelectEntityId: (id: string) => void;
  onFocusTask: (taskId: string) => void;
  onCopyLink: (task: Task) => void;
  onCopyMarkdownLink: (task: Task) => void;
  onCopyCode: (task: Task) => void;
  onOpenInNewTab: (task: Task) => void;
  onOpenInDrawer: (task: Task) => void;
  onToggleArchive: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onRenameTask: (task: Task, nextName: string) => void;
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
}

export function WorkbenchContent({
  spinning,
  activeKind,
  viewMode,
  auth,
  groupBy,
  subtasksDisplayMode,
  dimUnavailable,
  focusedTaskId,
  showClosed,
  boardRevision,
  taskTreeGroups,
  allTaskEntities,
  relationships,
  composerFields,
  onChangeComposerFields,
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
  onCreateSubtask,
  onCreateTaskInGroup,
  onTransitionStatus,
  onChangePriority,
  onUpdateSchedule,
  onMoveTask,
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
}: WorkbenchContentProps) {
  return (
    <Spin spinning={spinning}>
      {activeKind === "task" && viewMode === "outliner" ? (
        <TaskOutlinerTable<Task>
          groups={taskTreeGroups}
          showGroupHeaders={groupBy !== "none"}
          groupByMode={groupBy}
          subtasksDisplayMode={subtasksDisplayMode}
          dimUnavailable={dimUnavailable}
          rootTaskId={focusedTaskId}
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
          composerVisibleFields={composerFields}
          composerFieldOptions={QUICK_TASK_FIELD_REGISTRY}
          onChangeComposerFields={onChangeComposerFields}
          taskTypeOptions={TASK_TYPES}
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
    </Spin>
  );
}
