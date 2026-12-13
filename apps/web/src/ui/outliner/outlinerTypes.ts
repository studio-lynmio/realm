import type {
  ExternalLinkItemView,
  ExternalLinkRuleView,
  ResolvedExternalLinkView,
} from "../ExternalLinksControl";
import type { InlineTaskDraft } from "../InlineTaskComposer";
import type { SchedulePatch } from "../SchedulePopover";
import { formatPriorityLabel, STATUS_LABELS } from "../theme";

import type {
  ActionsColumnConfig,
  StatusColumnConfig,
} from "../topbar/ColumnConfigPopover";

export type { ActionsColumnConfig, StatusColumnConfig };

export const DEFAULT_COMPOSER_VISIBLE_FIELDS: readonly string[] = [
  "dates",
  "priority",
];

export const DEFAULT_COMPOSER_FIELD_OPTIONS: ReadonlyArray<{
  key: string;
  label: string;
}> = [
  { key: "dates", label: "Dates" },
  { key: "priority", label: "Priority" },
  { key: "context", label: "Context" },
  { key: "hasTaskType", label: "Task Type" },
  { key: "hasTaskFunctionalClass", label: "Functional Class" },
];

export interface OutlinerTaskItem {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  status: string;
  priority: string;
  contextId?: string | null;
  sortOrder?: number;
  archivedAt?: string | null;
  deferUntil?: string | null;
  plannedAt?: string | null;
  dueAt?: string | null;
  estimatedHours?: number | null;
  externalLinks?: readonly ExternalLinkItemView[];
  assigneeId?: string | null | undefined;
  faultName?: string | null | undefined;
  faultData?: Record<string, unknown> | null | undefined;
  taskStructuralClass?: string | null | undefined;
  taskFunctionalClass?: string | null | undefined;
  serviceConnectorType?: string | null | undefined;
  hasTaskType?: string | null | undefined;
  hasTaskStatus?: string | null | undefined;
  hasTaskFunctionalClass?: string | null | undefined;
  hasServiceTaskImplementation?: string | null | undefined;
}

export interface OutlinerTreeNode<
  TTask extends OutlinerTaskItem = OutlinerTaskItem,
> {
  task: TTask;
  depth: number;
  totalDescendants: number;
  doneDescendants: number;
  subRows?: OutlinerTreeNode<TTask>[];
}

export interface OutlinerGroup<
  TTask extends OutlinerTaskItem = OutlinerTaskItem,
> {
  key: string;
  label: string;
  nodes: OutlinerTreeNode<TTask>[];
}

export interface TaskActionDescriptor {
  key: string;
  operation: string;
  label: string;
  group:
    | "primary"
    | "secondary"
    | "danger"
    | "lifecycle"
    | "coordination"
    | "exception"
    | "review";
  color?: string;
  iconName?: string;
  actionScope?: "status" | "owner" | undefined;
  isForwardAction?: boolean | undefined;
  uiSortOrder?: number | undefined;
  targetStatus?: string | undefined;
  targetStatusLabel?: string | undefined;
  specSection?: string | undefined;
  specDescription?: string | undefined;
  requiresInput: boolean;
  disabled?: boolean;
  disabledReason?: string;
  authorizedBy?: string | undefined;
}

export interface TaskOutlinerTableProps<
  TTask extends OutlinerTaskItem = OutlinerTaskItem,
> {
  groups: readonly OutlinerGroup<TTask>[];
  showGroupHeaders?: boolean;
  groupByMode?:
    | "status"
    | "lifecyclePhase"
    | "stage"
    | "priority"
    | "context"
    | "none";
  compact?: boolean;
  rootTaskId?: string | null;
  getAllowedNextStatuses?: (task: TTask) => readonly string[];
  getTaskActions?: (task: TTask) => readonly TaskActionDescriptor[];
  onTaskAction?: (task: TTask, actionKey: string) => void;
  getStatusStage?: (status: string) => { key: string; label: string };
  getTaskAvailability?: (
    task: TTask,
  ) => "available" | "deferred" | "blocked" | "suspended" | "final";
  getTaskDependencies?: (task: TTask) => {
    waitingOn: string[];
    blocking: string[];
  };
  getTaskContextLabel?: (task: TTask) => string | null;
  getTaskContextLabels?: (task: TTask) => readonly string[];
  getTaskOwnerLabel?: (task: TTask) => string | null;
  isDescendant?: (ancestorId: string, candidateId: string) => boolean;
  composerVisibleFields?: readonly string[];
  composerFieldOptions?: ReadonlyArray<{ key: string; label: string }>;
  onChangeComposerFields?: (keys: string[]) => void;
  taskTypeOptions?: readonly string[];
  defaultContextId?: string | null | undefined;
  contextOptions?: ReadonlyArray<{ id: string; label: string }> | undefined;
  onOpenDetail: (task: TTask) => void;
  onFocusTask: (task: TTask) => void;
  onCopyLink?: (task: TTask) => void;
  onCopyMarkdownLink?: (task: TTask) => void;
  onCopyCode?: (task: TTask) => void;
  onOpenInNewTab?: (task: TTask) => void;
  onOpenInDrawer?: (task: TTask) => void;
  onToggleArchive?: (task: TTask) => Promise<void> | void;
  onDeleteTask?: (task: TTask) => Promise<void> | void;
  selectedTaskIds?: ReadonlySet<string>;
  onToggleSelectTask?: (task: TTask) => void;
  onRenameTask: (task: TTask, nextName: string) => Promise<void> | void;
  onCreateSubtask: (
    parentTask: TTask,
    title: string,
    draft?: InlineTaskDraft,
  ) => Promise<void> | void;
  onCreateTaskInGroup?: (
    groupKey: string,
    title: string,
    draft?: InlineTaskDraft,
  ) => Promise<void> | void;
  onTransitionStatus: (task: TTask, toStatus: string) => Promise<void> | void;
  onChangePriority: (task: TTask, priority: string) => Promise<void> | void;
  onUpdateSchedule?: (
    task: TTask,
    patch: SchedulePatch,
  ) => Promise<void> | void;
  onMoveTask?: (
    taskId: string,
    newParentTaskId: string | null,
    sortOrder: number,
  ) => Promise<void> | void;
  onAssignTaskContext?: (
    task: TTask,
    contextId: string,
    contextLabel?: string,
  ) => Promise<void> | void;
  onConvertTaskToContext?: (
    task: TTask,
    contextType: string,
  ) => Promise<void> | void;
  subtasksDisplayMode?: "expanded" | "collapsed" | undefined;
  dimUnavailable?: boolean | undefined;
  dimFinalized?: boolean | undefined;
  ownerDisplayMode?: "avatar_only" | "avatar_name" | undefined;
  globalFilter?: string | undefined;
  onGlobalFilterChange?: ((v: string) => void) | undefined;
  onBatchAction?: ((action: string, taskIds: string[]) => void) | undefined;
  showDescriptions?: boolean | undefined;
  showContextBadge?: boolean | undefined;
  showDependencyBadges?: boolean | undefined;
  showSubtaskBadge?: boolean | undefined;
  monochromeBullets?: boolean | undefined;
  visibleColumns?: readonly string[] | undefined;
  collapsedTaskIds?: ReadonlySet<string> | undefined;
  onToggleCollapseTask?:
    | ((taskId: string, recursive?: boolean) => void)
    | undefined;
  onExpandSubtasks?: ((taskId: string) => void) | undefined;
  onCollapseSubtasks?: ((taskId: string) => void) | undefined;
  onUpdateDescription?: (
    task: TTask,
    nextDescription: string,
  ) => Promise<void> | void;
  alignGlyphToCss?: string;
  externalLinkRules?: readonly ExternalLinkRuleView[];
  onSaveExternalLinkRules?: (nextRules: ExternalLinkRuleView[]) => void;
  resolveTaskExternalLinks?: (
    task: TTask,
  ) => readonly ResolvedExternalLinkView[];
  resolveCandidateExternalLink?: (
    url: string,
  ) => ResolvedExternalLinkView | null;
  onSaveTaskExternalLinks?: (
    task: TTask,
    nextLinks: ExternalLinkItemView[],
  ) => Promise<void> | void;
  showActionTooltips?: boolean | undefined;
  enableColumnCustomization?: boolean | undefined;
  actionsColumnConfig?: ActionsColumnConfig | undefined;
  statusColumnConfig?: StatusColumnConfig | undefined;
  sizingResetRevision?: number | undefined;
}

export interface OutlinerColumnWidths {
  actions: number;
  status: number;
  owner: number;
  priority: number;
  dates: number;
  source: number;
}

export function getOutlinerColumnWidths(
  compact: boolean,
): OutlinerColumnWidths {
  return {
    actions: compact ? 134 : 140,
    status: compact ? 125 : 160,
    owner: compact ? 114 : 138,
    priority: compact ? 90 : 115,
    dates: compact ? 140 : 195,
    source: 175,
  };
}

function estimateTextWidthPx(text: string): number {
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) > 0x2e7f ? 13 : 7.5;
  }
  return width;
}

function clampWidth(value: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, value)));
}

export function computeOutlinerColumnWidths<
  TTask extends OutlinerTaskItem,
>(params: {
  groups: readonly OutlinerGroup<TTask>[];
  compact: boolean;
  formatDatesText: (task: TTask) => string;
  getTaskOwnerLabel?: (task: TTask) => string | null;
  ownerDisplayMode?: "avatar_only" | "avatar_name" | undefined;
  resolveTaskExternalLinks?: (
    task: TTask,
  ) => readonly ResolvedExternalLinkView[];
}): OutlinerColumnWidths {
  const {
    groups,
    compact,
    formatDatesText,
    getTaskOwnerLabel,
    ownerDisplayMode,
    resolveTaskExternalLinks,
  } = params;
  let maxStatusLabelPx = 0;
  let maxOwnerLabelPx = 0;
  let maxPriorityLabelPx = 0;
  let maxDatesTextPx = 0;
  let maxSourceLabelPx = 0;

  const visitNodes = (nodes: readonly OutlinerTreeNode<TTask>[]) => {
    for (const node of nodes) {
      const task = node.task;
      const statusLabel = STATUS_LABELS[task.status] ?? task.status;
      maxStatusLabelPx = Math.max(
        maxStatusLabelPx,
        estimateTextWidthPx(statusLabel),
      );

      if (getTaskOwnerLabel) {
        const ownerLabel = getTaskOwnerLabel(task);
        if (ownerLabel) {
          maxOwnerLabelPx = Math.max(
            maxOwnerLabelPx,
            estimateTextWidthPx(ownerLabel),
          );
        }
      }

      if (task.priority.toLowerCase() !== "none") {
        const priorityLabel = formatPriorityLabel(task.priority);
        maxPriorityLabelPx = Math.max(
          maxPriorityLabelPx,
          estimateTextWidthPx(priorityLabel),
        );
      }

      const datesText = formatDatesText(task);
      if (datesText) {
        maxDatesTextPx = Math.max(
          maxDatesTextPx,
          estimateTextWidthPx(datesText),
        );
      }

      if (resolveTaskExternalLinks) {
        const links = resolveTaskExternalLinks(task);
        const sourceLabel =
          links.length === 1
            ? `Open in ${links[0]?.appName ?? ""}`
            : links.length > 1
              ? `Open… (${links.length})`
              : "";
        if (sourceLabel) {
          maxSourceLabelPx = Math.max(
            maxSourceLabelPx,
            estimateTextWidthPx(sourceLabel),
          );
        }
      }

      if (node.subRows && node.subRows.length > 0) {
        visitNodes(node.subRows);
      }
    }
  };

  for (const group of groups) {
    visitNodes(group.nodes);
  }

  return {
    actions: compact ? 134 : 140,
    status: clampWidth(
      maxStatusLabelPx + 48,
      compact ? 96 : 104,
      compact ? 124 : 138,
    ),
    owner:
      ownerDisplayMode !== "avatar_name"
        ? compact
          ? 56
          : 60
        : clampWidth(
            maxOwnerLabelPx + 46,
            compact ? 114 : 138,
            compact ? 148 : 180,
          ),
    priority: clampWidth(maxPriorityLabelPx + 42, 64, compact ? 92 : 104),
    dates: clampWidth(maxDatesTextPx + 28, 72, compact ? 145 : 185),
    source: clampWidth(maxSourceLabelPx + 42, 156, 185),
  };
}

export function getOutlinerNameMinWidth(compact: boolean): number {
  return compact ? 260 : 320;
}

export function computeOutlinerTableMinWidth(params: {
  visibleColumnIds: readonly string[];
  colWidths: OutlinerColumnWidths;
  columnSizing?: Readonly<Record<string, number>> | undefined;
  compact: boolean;
}): number {
  const { visibleColumnIds, colWidths, columnSizing, compact } = params;
  let total = 0;
  for (const colId of visibleColumnIds) {
    if (colId === "name") {
      const customNameWidth = columnSizing?.name;
      total += Math.max(getOutlinerNameMinWidth(compact), customNameWidth ?? 0);
    } else {
      const w =
        columnSizing?.[colId] ??
        (colWidths as unknown as Record<string, number>)[colId] ??
        100;
      total += w;
    }
  }
  return total;
}

export const OUTLINER_GUTTER_WIDTH = 38;
export const OUTLINER_CARET_WIDTH = 22;

export function getOutlinerGlyphOffset(
  compact: boolean,
  _hasGutter?: boolean,
): number {
  const gap = compact ? 6 : 8;
  return OUTLINER_CARET_WIDTH + gap;
}

export type DropZone = "before" | "inside" | "after";

export interface DropIndicator {
  targetTaskId: string;
  zone: DropZone;
}

export interface TaskPlacement<TTask extends OutlinerTaskItem> {
  task: TTask;
  parentId: string | null;
  prevOrder: number | null;
  nextOrder: number | null;
  lastChildOrder: number | null;
}

export const PRIORITY_OPTIONS = [
  "urgent",
  "high",
  "medium",
  "low",
  "none",
] as const;

export function computeDropSortOrder(
  prevOrder: number | null,
  nextOrder: number | null,
): number {
  if (prevOrder !== null && nextOrder !== null) {
    return (prevOrder + nextOrder) / 2;
  }
  if (prevOrder !== null) {
    return prevOrder + 1000;
  }
  if (nextOrder !== null) {
    return nextOrder - 1000;
  }
  return 1000;
}

export function buildPlacementMap<TTask extends OutlinerTaskItem>(
  nodes: readonly OutlinerTreeNode<TTask>[],
  parentId: string | null,
  out: Map<string, TaskPlacement<TTask>>,
): void {
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (!node) {
      continue;
    }
    const prevNode = i > 0 ? nodes[i - 1] : undefined;
    const nextNode = i + 1 < nodes.length ? nodes[i + 1] : undefined;
    const children = node.subRows ?? [];
    const lastChild =
      children.length > 0 ? children[children.length - 1] : undefined;

    out.set(node.task.id, {
      task: node.task,
      parentId,
      prevOrder: prevNode ? (prevNode.task.sortOrder ?? 1000) : null,
      nextOrder: nextNode ? (nextNode.task.sortOrder ?? 1000) : null,
      lastChildOrder: lastChild ? (lastChild.task.sortOrder ?? 1000) : null,
    });

    if (children.length > 0) {
      buildPlacementMap(children, node.task.id, out);
    }
  }
}

export function buildPlacementMapForGroups<TTask extends OutlinerTaskItem>(
  groups: readonly OutlinerGroup<TTask>[],
  rootTaskId: string | null = null,
): Map<string, TaskPlacement<TTask>> {
  const map = new Map<string, TaskPlacement<TTask>>();
  for (const group of groups) {
    buildPlacementMap(group.nodes, rootTaskId, map);
  }
  return map;
}
