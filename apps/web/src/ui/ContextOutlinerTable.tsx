import {
  DndContext,
  type DragEndEvent,
  type DragMoveEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  type ColumnDef,
  type ExpandedState,
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { App as AntdApp, Dropdown, Input, type MenuProps, Tooltip } from "antd";
import {
  type CSSProperties,
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type ExternalLinkItemView,
  type ExternalLinkRuleView,
  ExternalLinksControl,
  type ResolvedExternalLinkView,
} from "./ExternalLinksControl";
import {
  IconAdd,
  IconArchive,
  IconCaretRight,
  IconCopyLink,
  IconDrag,
  IconPopOut,
  IconRename,
  IconSubtasks,
  IconTrash,
  KIND_ICONS,
} from "./icons";
import { buildStatusMenuItems } from "./outliner/OutlinerMenus";
import { OUTLINER_CARET_WIDTH } from "./outliner/outlinerTypes";
import { StatusTag } from "./StatusTag";
import { REALM_PALETTE, STATUS_ICON_COLORS, STATUS_LABELS } from "./theme";

const actionBtnStyle: CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: 4,
  border: `1px solid ${REALM_PALETTE.border}`,
  backgroundColor: REALM_PALETTE.bgElevated,
  color: REALM_PALETTE.textPrimary,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "var(--fs-meta)",
  lineHeight: 1,
  padding: 0,
};

export interface ContextOutlinerItem {
  id: string;
  code: string;
  name: string;
  status: string;
  contextType: string;
  sortOrder?: number;
  archivedAt?: string | null;
  externalLinks?: readonly ExternalLinkItemView[];
}

export interface ContextOutlinerNode<
  TContext extends ContextOutlinerItem = ContextOutlinerItem,
> {
  context: TContext;
  depth: number;
  totalDescendants: number;
  subRows?: ContextOutlinerNode<TContext>[];
}

export type ContextDisciplineSlotStatus =
  | "completed"
  | "in_progress"
  | "suspended_in_progress"
  | "suspended_reserved"
  | "suspended_ready"
  | "reserved"
  | "ready"
  | "created";

export interface ContextDisciplineSlot {
  taskType: string;
  total: number;
  done: number;
  status: ContextDisciplineSlotStatus;
}

export interface ContextTaskCount {
  total: number;
  done: number;
  disciplines?: readonly ContextDisciplineSlot[];
}

export interface ContextOutlinerTableProps<
  TContext extends ContextOutlinerItem = ContextOutlinerItem,
> {
  nodes: readonly ContextOutlinerNode<TContext>[];
  taskCountsByContextId?: ReadonlyMap<string, ContextTaskCount>;
  getAllowedNextStatuses?: (ctx: TContext) => readonly string[];
  onOpenDetail: (ctx: TContext) => void;
  onOpenContextTasks?: (ctx: TContext) => void;
  onAddSubContext?: (parentCtx: TContext) => void;
  onRenameContext: (ctx: TContext, nextName: string) => Promise<void> | void;
  onTransitionStatus: (ctx: TContext, toStatus: string) => Promise<void> | void;
  onMoveContext?: (
    contextId: string,
    newParentId: string | null,
    sortOrder: number,
  ) => Promise<void> | void;
  onToggleArchive?: (ctx: TContext) => Promise<void> | void;
  onDeleteContext?: (ctx: TContext) => Promise<void> | void;
  onCopyLink?: (ctx: TContext) => void;
  onCopyCode?: (ctx: TContext) => void;
  onOpenInNewTab?: (ctx: TContext) => void;
  externalLinkRules?: readonly ExternalLinkRuleView[];
  onSaveExternalLinkRules?: (nextRules: ExternalLinkRuleView[]) => void;
  resolveContextExternalLinks?: (
    ctx: TContext,
  ) => readonly ResolvedExternalLinkView[];
  resolveCandidateExternalLink?: (
    url: string,
  ) => ResolvedExternalLinkView | null;
  onSaveContextExternalLinks?: (
    ctx: TContext,
    nextLinks: ExternalLinkItemView[],
  ) => Promise<void> | void;
}

type DropZone = "before" | "inside" | "after";

interface Placement<TContext extends ContextOutlinerItem> {
  node: ContextOutlinerNode<TContext>;
  parentId: string | null;
  siblings: readonly ContextOutlinerNode<TContext>[];
  index: number;
}

function buildPlacements<TContext extends ContextOutlinerItem>(
  nodes: readonly ContextOutlinerNode<TContext>[],
  parentId: string | null,
  map: Map<string, Placement<TContext>>,
) {
  nodes.forEach((node, index) => {
    map.set(node.context.id, { node, parentId, siblings: nodes, index });
    if (node.subRows && node.subRows.length > 0) {
      buildPlacements(node.subRows, node.context.id, map);
    }
  });
}

function isDescendantNode<TContext extends ContextOutlinerItem>(
  ancestorId: string,
  candidateId: string,
  map: ReadonlyMap<string, Placement<TContext>>,
): boolean {
  let cursor: string | null = candidateId;
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    if (cursor === ancestorId) {
      return true;
    }
    cursor = map.get(cursor)?.parentId ?? null;
  }
  return false;
}

function computeMidpoint(prev: number | null, next: number | null): number {
  if (prev !== null && next !== null) return (prev + next) / 2;
  if (prev !== null) return prev + 1000;
  if (next !== null) return next - 1000;
  return 1000;
}

function ContextDragHandle({ id, code }: { id: string; code: string }) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id });
  return (
    <button
      ref={setNodeRef}
      type="button"
      aria-label={`Drag ${code}`}
      className="realm-drag-handle"
      onClick={(e) => e.stopPropagation()}
      {...attributes}
      {...listeners}
    >
      <IconDrag size={14} />
    </button>
  );
}

function ContextOutlinerRow<TContext extends ContextOutlinerItem>({
  row,
  dndEnabled,
  dropZone,
  isEditing,
  contextMenu,
  topActions,
  onOpenDetail,
}: {
  row: ReturnType<
    ReturnType<
      typeof useReactTable<ContextOutlinerNode<TContext>>
    >["getRowModel"]
  >["rows"][number];
  dndEnabled: boolean;
  dropZone: DropZone | null;
  isEditing: boolean;
  contextMenu: MenuProps;
  topActions: ReadonlyArray<{
    key: string;
    label: string;
    onClick: () => void;
  }>;
  onOpenDetail: (ctx: TContext) => void;
}) {
  const ctx = row.original.context;
  const [ctxOpen, setCtxOpen] = useState(false);
  const { setNodeRef } = useDroppable({ id: ctx.id, disabled: !dndEnabled });

  const dropBoxShadow =
    dropZone === "before"
      ? `inset 0 2px 0 0 ${REALM_PALETTE.accent}`
      : dropZone === "after"
        ? `inset 0 -2px 0 0 ${REALM_PALETTE.accent}`
        : dropZone === "inside"
          ? `inset 3px 0 0 0 ${REALM_PALETTE.accent}, inset 0 0 0 1px ${REALM_PALETTE.accent}`
          : undefined;

  return (
    <Dropdown
      trigger={["contextMenu"]}
      open={ctxOpen}
      onOpenChange={setCtxOpen}
      menu={contextMenu}
      {...(topActions.length > 0
        ? {
            popupRender: (originNode) => (
              <div className="realm-ctx-popup">
                <div className="realm-ctx-top-bar">
                  {topActions.map((act) => (
                    <button
                      key={act.key}
                      type="button"
                      className="realm-ctx-top-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        act.onClick();
                        setCtxOpen(false);
                      }}
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
                {originNode}
              </div>
            ),
          }
        : {})}
    >
      <tr
        ref={setNodeRef}
        onContextMenu={(e) => {
          e.stopPropagation();
        }}
        className={[
          "realm-outliner-row",
          isEditing ? "realm-outliner-row--editing" : "",
          dropZone === "inside" ? "realm-outliner-row--drop-inside" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        style={dropBoxShadow ? { boxShadow: dropBoxShadow } : undefined}
      >
        {row.getVisibleCells().map((cell) => {
          const isNameCell = cell.column.id === "name";
          return (
            <td
              key={cell.id}
              className={
                isNameCell && !isEditing ? "realm-name-cell" : undefined
              }
              onClick={
                isNameCell && !isEditing
                  ? () => {
                      if (
                        typeof window !== "undefined" &&
                        window.getSelection()?.toString()
                      ) {
                        return;
                      }
                      onOpenDetail(ctx);
                    }
                  : undefined
              }
              onKeyDown={
                isNameCell && !isEditing
                  ? (e) => {
                      if (e.key === "Enter") {
                        onOpenDetail(ctx);
                      }
                    }
                  : undefined
              }
              style={{
                padding: isNameCell ? "3px 8px 3px 0" : "3px 0",
                verticalAlign: "middle",
                borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
                ...(isNameCell ? {} : { overflow: "hidden" }),
                position: isNameCell ? "relative" : undefined,
                cursor: isNameCell && !isEditing ? "pointer" : undefined,
              }}
            >
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </td>
          );
        })}
      </tr>
    </Dropdown>
  );
}

export function ContextOutlinerTable<TContext extends ContextOutlinerItem>({
  nodes,
  taskCountsByContextId,
  getAllowedNextStatuses,
  onOpenDetail,
  onOpenContextTasks,
  onAddSubContext,
  onRenameContext,
  onTransitionStatus,
  onMoveContext,
  onToggleArchive,
  onDeleteContext,
  onCopyLink,
  onCopyCode,
  onOpenInNewTab,
  externalLinkRules = [],
  onSaveExternalLinkRules,
  resolveContextExternalLinks,
  resolveCandidateExternalLink,
  onSaveContextExternalLinks,
}: ContextOutlinerTableProps<TContext>) {
  const { message } = AntdApp.useApp();
  const [expanded, setExpanded] = useState<ExpandedState>(true);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    targetId: string;
    zone: DropZone;
  } | null>(null);
  const pointerYRef = useRef<number>(0);

  const dndEnabled = Boolean(onMoveContext);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  useEffect(() => {
    if (!activeId) return;
    const onMove = (e: PointerEvent) => {
      pointerYRef.current = e.clientY;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [activeId]);

  const placementMap = useMemo(() => {
    const map = new Map<string, Placement<TContext>>();
    buildPlacements(nodes, null, map);
    return map;
  }, [nodes]);

  const activeContext = activeId
    ? (placementMap.get(activeId)?.node.context ?? null)
    : null;

  const colWidths = useMemo(() => {
    let maxStatusLen = 6;
    const visit = (list: readonly ContextOutlinerNode<TContext>[]) => {
      for (const n of list) {
        const label = STATUS_LABELS[n.context.status] ?? n.context.status;
        maxStatusLen = Math.max(maxStatusLen, label.length);
        if (n.subRows) visit(n.subRows);
      }
    };
    visit(nodes);
    return {
      type: 100,
      status: Math.min(138, Math.max(104, Math.round(maxStatusLen * 7.5 + 48))),
      tasks: 136,
      source: 156,
    };
  }, [nodes]);

  const tableMinWidth = useMemo(
    () =>
      280 +
      colWidths.type +
      colWidths.status +
      colWidths.tasks +
      colWidths.source,
    [colWidths],
  );

  const columns = useMemo<ColumnDef<ContextOutlinerNode<TContext>>[]>(
    () => [
      {
        id: "name",
        header: "Context",
        cell: ({ row }) => {
          const node = row.original;
          const ctx = node.context;
          const isEditing = editingRowId === ctx.id;
          return (
            <div
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                minHeight: 36,
                minWidth: 0,
              }}
            >
              {dndEnabled && (
                <div
                  style={{
                    width: 30,
                    height: 36,
                    flexShrink: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "flex-end",
                    paddingRight: 4,
                  }}
                >
                  <ContextDragHandle id={ctx.id} code={ctx.code} />
                </div>
              )}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  flex: 1,
                  minWidth: 0,
                  paddingLeft: row.depth * 20,
                  gap: 8,
                }}
              >
                {row.depth > 0 &&
                  Array.from({ length: row.depth }, (_, i) => i).map(
                    (depthLevel) => (
                      <span
                        key={`${ctx.id}-guide-${depthLevel}`}
                        aria-hidden="true"
                        style={{
                          position: "absolute",
                          left:
                            (dndEnabled ? 30 : 0) +
                            depthLevel * 20 +
                            OUTLINER_CARET_WIDTH +
                            18,
                          top: -4,
                          bottom: -4,
                          width: 1,
                          backgroundColor: "rgba(255, 255, 255, 0.08)",
                          pointerEvents: "none",
                        }}
                      />
                    ),
                  )}
                {row.getCanExpand() ? (
                  <button
                    type="button"
                    aria-label={
                      row.getIsExpanded() ? "Collapse row" : "Expand row"
                    }
                    className="realm-leaf-caret realm-leaf-caret--visible"
                    onClick={(e) => {
                      e.stopPropagation();
                      row.toggleExpanded();
                    }}
                    style={{
                      width: OUTLINER_CARET_WIDTH,
                      height: OUTLINER_CARET_WIDTH,
                      border: "none",
                      background: "transparent",
                      cursor: "pointer",
                      padding: 0,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "var(--text-3)",
                      transform: row.getIsExpanded() ? "rotate(90deg)" : "none",
                      transition: "transform 0.12s ease",
                      flexShrink: 0,
                    }}
                  >
                    <IconCaretRight size={13} />
                  </button>
                ) : (
                  <span
                    style={{ width: OUTLINER_CARET_WIDTH, flexShrink: 0 }}
                  />
                )}
                <span
                  style={{
                    color: "var(--text-3)",
                    display: "inline-flex",
                    flexShrink: 0,
                  }}
                >
                  <KIND_ICONS.context size={16} />
                </span>
                {isEditing ? (
                  <Input
                    size="small"
                    autoFocus
                    aria-label="Inline rename context"
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const trimmed = editingName.trim();
                        setEditingRowId(null);
                        if (trimmed && trimmed !== ctx.name)
                          void onRenameContext(ctx, trimmed);
                      } else if (e.key === "Escape") {
                        setEditingRowId(null);
                      }
                    }}
                    onBlur={() => {
                      const trimmed = editingName.trim();
                      setEditingRowId(null);
                      if (trimmed && trimmed !== ctx.name)
                        void onRenameContext(ctx, trimmed);
                    }}
                    style={{ maxWidth: 320 }}
                  />
                ) : (
                  <button
                    type="button"
                    title={`${ctx.code} · ${ctx.name}`}
                    className="realm-task-title"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDetail(ctx);
                    }}
                    style={{
                      border: "none",
                      background: "transparent",
                      cursor: "pointer",
                      padding: 0,
                      textAlign: "left",
                      fontSize: "var(--fs-body)",
                      fontWeight: 500,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {ctx.name}
                  </button>
                )}
                {node.totalDescendants > 0 && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 3,
                      fontSize: "var(--fs-meta)",
                      color: "var(--text-4)",
                      flexShrink: 0,
                    }}
                  >
                    <IconSubtasks size={12} />
                    <span>{node.totalDescendants}</span>
                  </span>
                )}
                {!isEditing && (
                  <div
                    className="realm-row-actions"
                    style={{
                      position: "absolute",
                      right: 4,
                      top: "50%",
                      transform: "translateY(-50%)",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      paddingLeft: 28,
                      paddingRight: 4,
                      background: `linear-gradient(to right, transparent, ${REALM_PALETTE.bgHover} 28%)`,
                    }}
                  >
                    {onAddSubContext && (
                      <Tooltip title="Add sub-context" placement="top">
                        <button
                          type="button"
                          aria-label={`Add sub-context under ${ctx.code}`}
                          style={actionBtnStyle}
                          onClick={(e) => {
                            e.stopPropagation();
                            onAddSubContext(ctx);
                          }}
                        >
                          <IconAdd size={14} />
                        </button>
                      </Tooltip>
                    )}
                    <Tooltip title="Rename" placement="top">
                      <button
                        type="button"
                        aria-label={`Rename ${ctx.code}`}
                        style={actionBtnStyle}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingRowId(ctx.id);
                          setEditingName(ctx.name);
                        }}
                      >
                        <IconRename size={14} />
                      </button>
                    </Tooltip>
                    {onCopyLink && (
                      <Tooltip title="Copy link" placement="top">
                        <button
                          type="button"
                          aria-label={`Copy link ${ctx.code}`}
                          style={actionBtnStyle}
                          onClick={(e) => {
                            e.stopPropagation();
                            onCopyLink(ctx);
                          }}
                        >
                          <IconCopyLink size={14} />
                        </button>
                      </Tooltip>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        },
      },
      {
        id: "type",
        header: "Type",
        cell: ({ row }) => {
          const raw = row.original.context.contextType;
          const label = raw
            ? raw.charAt(0).toUpperCase() + raw.slice(1)
            : "Context";
          return (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "1px 7px",
                borderRadius: 4,
                backgroundColor: "rgba(255, 255, 255, 0.05)",
                border: "1px solid rgba(255, 255, 255, 0.10)",
                color: "var(--text-3)",
                fontSize: "var(--fs-meta)",
                lineHeight: "18px",
              }}
            >
              {label}
            </span>
          );
        },
      },
      {
        id: "status",
        header: "Status",
        cell: ({ row }) => {
          const ctx = row.original.context;
          const nextStatuses = getAllowedNextStatuses
            ? getAllowedNextStatuses(ctx)
            : [];
          if (nextStatuses.length === 0)
            return <StatusTag status={ctx.status} />;
          return (
            <Dropdown
              trigger={["click"]}
              menu={{
                items: buildStatusMenuItems(ctx.status, nextStatuses),
                onClick: ({ key }) => {
                  if (key !== ctx.status) void onTransitionStatus(ctx, key);
                },
              }}
            >
              <button type="button" className="realm-cell-trigger">
                <StatusTag status={ctx.status} />
              </button>
            </Dropdown>
          );
        },
      },
      {
        id: "tasks",
        header: "Tasks",
        cell: ({ row }) => {
          const ctx = row.original.context;
          const count = taskCountsByContextId?.get(ctx.id);
          if (!count || count.total === 0) {
            return (
              <span
                style={{ color: "var(--text-5)", fontSize: "var(--fs-meta)" }}
              >
                —
              </span>
            );
          }
          const disciplines = count.disciplines ?? [];
          const tooltipTitle =
            disciplines.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                {disciplines.map((d) => {
                  const typeLabel =
                    d.taskType.charAt(0).toUpperCase() + d.taskType.slice(1);
                  const statusLabel = STATUS_LABELS[d.status] ?? d.status;
                  return (
                    <div
                      key={d.taskType}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: "var(--fs-meta)",
                      }}
                    >
                      <span
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: 2,
                          backgroundColor:
                            STATUS_ICON_COLORS[d.status] ?? "#8e8e8e",
                          flexShrink: 0,
                        }}
                      />
                      <span>
                        {typeLabel} · {statusLabel} ({d.done}/{d.total})
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null;

          const triggerBtn = (
            <button
              type="button"
              className="realm-cell-trigger"
              onClick={() => onOpenContextTasks?.(ctx)}
              style={{
                color: "var(--text-3)",
                fontSize: "var(--fs-pill)",
                fontVariantNumeric: "tabular-nums",
                gap: 8,
              }}
            >
              <span>
                {count.done}/{count.total}
              </span>
              {disciplines.length > 0 && (
                <span
                  aria-hidden="true"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 3,
                  }}
                >
                  {disciplines.map((d) => (
                    <span
                      key={d.taskType}
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 2,
                        backgroundColor:
                          STATUS_ICON_COLORS[d.status] ?? "#8e8e8e",
                        flexShrink: 0,
                      }}
                    />
                  ))}
                </span>
              )}
            </button>
          );

          return tooltipTitle ? (
            <Tooltip title={tooltipTitle} placement="top">
              {triggerBtn}
            </Tooltip>
          ) : (
            triggerBtn
          );
        },
      },
      {
        id: "source",
        header: "Source",
        cell: ({ row }) => {
          const ctx = row.original.context;
          const resolvedLinks = resolveContextExternalLinks
            ? resolveContextExternalLinks(ctx)
            : [];
          return (
            <ExternalLinksControl
              variant="cell"
              rawLinks={ctx.externalLinks ?? []}
              resolvedLinks={resolvedLinks}
              editable={Boolean(onSaveContextExternalLinks)}
              rules={externalLinkRules}
              onSaveLinks={(nextLinks) =>
                onSaveContextExternalLinks
                  ? onSaveContextExternalLinks(ctx, nextLinks)
                  : undefined
              }
              {...(onSaveExternalLinkRules
                ? { onSaveRules: onSaveExternalLinkRules }
                : {})}
              {...(resolveCandidateExternalLink
                ? { resolveCandidateLink: resolveCandidateExternalLink }
                : {})}
              onNotifySuccess={(text) => void message.success(text)}
            />
          );
        },
      },
    ],
    [
      dndEnabled,
      editingName,
      editingRowId,
      externalLinkRules,
      getAllowedNextStatuses,
      message,
      onAddSubContext,
      onCopyLink,
      onOpenContextTasks,
      onOpenDetail,
      onRenameContext,
      onSaveContextExternalLinks,
      onSaveExternalLinkRules,
      onTransitionStatus,
      resolveCandidateExternalLink,
      resolveContextExternalLinks,
      taskCountsByContextId,
    ],
  );

  const data = useMemo(() => [...nodes], [nodes]);

  const table = useReactTable({
    data,
    columns,
    state: { expanded },
    onExpandedChange: setExpanded,
    getSubRows: (row) => row.subRows,
    getCoreRowModel: getCoreRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getRowId: (row) => row.context.id,
  });

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
    setDropIndicator(null);
  };

  const handleDragMove = (event: DragMoveEvent) => {
    const draggedId = String(event.active.id);
    if (!event.over) {
      setDropIndicator(null);
      return;
    }
    const targetId = String(event.over.id);
    if (
      targetId === draggedId ||
      isDescendantNode(draggedId, targetId, placementMap)
    ) {
      setDropIndicator(null);
      return;
    }
    const rect = event.over.rect;
    const relY =
      rect.height > 0 ? (pointerYRef.current - rect.top) / rect.height : 0.5;
    setDropIndicator({
      targetId,
      zone: relY < 0.25 ? "before" : relY > 0.75 ? "after" : "inside",
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const draggedId = String(event.active.id);
    const indicator = dropIndicator;
    setActiveId(null);
    setDropIndicator(null);
    if (!indicator || !onMoveContext) return;
    const targetPlacement = placementMap.get(indicator.targetId);
    if (
      !targetPlacement ||
      isDescendantNode(draggedId, indicator.targetId, placementMap)
    )
      return;

    if (indicator.zone === "inside") {
      const siblings = targetPlacement.node.subRows ?? [];
      const maxOrder = siblings.reduce(
        (m, s) => Math.max(m, s.context.sortOrder ?? 1000),
        0,
      );
      void onMoveContext(draggedId, indicator.targetId, maxOrder + 1000);
      return;
    }
    const siblings = targetPlacement.siblings;
    const idx = targetPlacement.index;
    const prevOrder =
      indicator.zone === "before"
        ? idx > 0
          ? (siblings[idx - 1]?.context.sortOrder ?? 1000)
          : null
        : (targetPlacement.node.context.sortOrder ?? 1000);
    const nextOrder =
      indicator.zone === "before"
        ? (targetPlacement.node.context.sortOrder ?? 1000)
        : idx + 1 < siblings.length
          ? (siblings[idx + 1]?.context.sortOrder ?? 1000)
          : null;
    void onMoveContext(
      draggedId,
      targetPlacement.parentId,
      computeMidpoint(prevOrder, nextOrder),
    );
  };

  if (nodes.length === 0) {
    return (
      <div
        data-testid="context-outliner-table"
        style={{
          padding: "32px 16px",
          textAlign: "center",
          color: "var(--text-4)",
          fontSize: "var(--fs-pill)",
        }}
      >
        No contexts yet.
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setActiveId(null);
        setDropIndicator(null);
      }}
    >
      <div
        data-testid="context-outliner-table"
        style={{
          display: "flex",
          flexDirection: "column",
          overflowX: "auto",
          overscrollBehaviorX: "contain",
        }}
      >
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 5,
            backgroundColor: "#0c0c0c",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
            minWidth: tableMinWidth,
          }}
        >
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              tableLayout: "fixed",
              minWidth: tableMinWidth,
            }}
          >
            <colgroup>
              <col />
              <col style={{ width: colWidths.type }} />
              <col style={{ width: colWidths.status }} />
              <col style={{ width: colWidths.tasks }} />
              <col style={{ width: colWidths.source }} />
            </colgroup>
            <thead>
              <tr>
                {["Context", "Type", "Status", "Tasks", "Source"].map(
                  (label, idx) => (
                    <th
                      key={label}
                      style={{
                        textAlign: "left",
                        padding: idx === 0 ? "6px 8px" : "6px 0",
                        ...(idx === 0
                          ? {
                              paddingLeft:
                                (dndEnabled ? 30 : 0) +
                                OUTLINER_CARET_WIDTH +
                                8,
                            }
                          : {}),
                        fontSize: "var(--fs-meta)",
                        fontWeight: 500,
                        color: "var(--text-4)",
                      }}
                    >
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
          </table>
        </div>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            tableLayout: "fixed",
            minWidth: tableMinWidth,
          }}
        >
          <colgroup>
            <col />
            <col style={{ width: colWidths.type }} />
            <col style={{ width: colWidths.status }} />
            <col style={{ width: colWidths.tasks }} />
            <col style={{ width: colWidths.source }} />
          </colgroup>
          <tbody>
            {table.getRowModel().rows.map((row) => {
              const ctx = row.original.context;
              const dropZone =
                dropIndicator?.targetId === ctx.id ? dropIndicator.zone : null;
              const topActions = [
                ...(onCopyLink
                  ? [
                      {
                        key: "copy-link",
                        label: "Copy link",
                        onClick: () => onCopyLink(ctx),
                      },
                    ]
                  : []),
                ...(onCopyCode
                  ? [
                      {
                        key: "copy-code",
                        label: "Copy ID",
                        onClick: () => onCopyCode(ctx),
                      },
                    ]
                  : []),
                ...(onOpenInNewTab
                  ? [
                      {
                        key: "new-tab",
                        label: "New tab",
                        onClick: () => onOpenInNewTab(ctx),
                      },
                    ]
                  : []),
              ];
              const menu: MenuProps = {
                items: [
                  {
                    key: "open",
                    label: "Open details",
                    icon: <IconPopOut size={14} />,
                  },
                  ...(onAddSubContext
                    ? [
                        {
                          key: "add-sub",
                          label: "Add sub-context",
                          icon: <IconAdd size={14} />,
                        },
                      ]
                    : []),
                  {
                    key: "rename",
                    label: "Rename",
                    icon: <IconRename size={14} />,
                  },
                  { type: "divider" as const },
                  ...(onToggleArchive
                    ? [
                        {
                          key: "archive",
                          label: ctx.archivedAt ? "Unarchive" : "Archive",
                          icon: <IconArchive size={14} />,
                        },
                      ]
                    : []),
                  ...(onDeleteContext
                    ? [
                        {
                          key: "delete",
                          label: "Delete",
                          icon: <IconTrash size={14} />,
                          danger: true,
                        },
                      ]
                    : []),
                ],
                onClick: ({ key }) => {
                  if (key === "open") onOpenDetail(ctx);
                  else if (key === "add-sub") onAddSubContext?.(ctx);
                  else if (key === "rename") {
                    setEditingRowId(ctx.id);
                    setEditingName(ctx.name);
                  } else if (key === "archive") void onToggleArchive?.(ctx);
                  else if (key === "delete") void onDeleteContext?.(ctx);
                },
              };
              return (
                <Fragment key={row.id}>
                  <ContextOutlinerRow
                    row={row}
                    dndEnabled={dndEnabled}
                    dropZone={dropZone}
                    isEditing={editingRowId === ctx.id}
                    contextMenu={menu}
                    topActions={topActions}
                    onOpenDetail={onOpenDetail}
                  />
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <DragOverlay>
        {activeContext ? (
          <div
            style={{
              padding: "4px 10px",
              borderRadius: 4,
              backgroundColor: "#1f1f1f",
              border: "1px solid rgba(255, 239, 117, 0.45)",
              color: "var(--text-1)",
              fontSize: "var(--fs-pill)",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              boxShadow: "0 6px 18px rgba(0, 0, 0, 0.55)",
            }}
          >
            <KIND_ICONS.context size={14} />
            <span>{activeContext.name}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
