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
import { Dropdown, Input, type MenuProps } from "antd";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { IconCaretRight, KIND_ICONS } from "./icons";
import { StatusGlyph } from "./status-glyph";

export interface SidebarTreeNode {
  id: string;
  label: string;
  status?: string;
  kind?: "task" | "context";
  sortOrder?: number;
  count?: number;
  children: readonly SidebarTreeNode[];
}

export interface SidebarTreeSection {
  title: string;
  emptyText?: string;
  nodes: readonly SidebarTreeNode[];
  activeNodeId: string | null;
  onSelectNode: (id: string) => void;
  onClickTitle?: () => void;
  titleActive?: boolean;
  onAdd?: () => void;
  addLabel?: string;
  onMoveNode?: (
    nodeId: string,
    newParentId: string | null,
    sortOrder: number,
  ) => Promise<void> | void;
  renamingNodeId?: string | null;
  onCommitRename?: (nodeId: string, nextName: string) => Promise<void> | void;
  onCancelRename?: () => void;
  renderNodeContextMenu?: (node: SidebarTreeNode) => {
    menu: MenuProps;
    topActions?: ReadonlyArray<{
      key: string;
      label: string;
      onClick: () => void;
    }>;
  };
}

type TreeDropZone = "before" | "inside" | "after";

interface TreeDropIndicator {
  targetId: string;
  zone: TreeDropZone;
}

interface TreePlacement {
  node: SidebarTreeNode;
  parentId: string | null;
  siblings: readonly SidebarTreeNode[];
  index: number;
}

function buildTreePlacements(
  nodes: readonly SidebarTreeNode[],
  parentId: string | null,
  map: Map<string, TreePlacement>,
): void {
  nodes.forEach((node, index) => {
    map.set(node.id, { node, parentId, siblings: nodes, index });
    if (node.children.length > 0) {
      buildTreePlacements(node.children, node.id, map);
    }
  });
}

function isTreeDescendant(
  ancestorId: string,
  candidateId: string,
  placementMap: ReadonlyMap<string, TreePlacement>,
): boolean {
  let cursor: string | null = candidateId;
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    if (cursor === ancestorId) {
      return true;
    }
    cursor = placementMap.get(cursor)?.parentId ?? null;
  }
  return false;
}

function computeMidpoint(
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

function SidebarTreeRow({
  node,
  depth,
  hasChildren,
  isExpanded,
  isActive,
  isRenaming,
  dndEnabled,
  dropZone,
  contextMenuData,
  onToggleExpand,
  onSelect,
  onCommitRename,
  onCancelRename,
}: {
  node: SidebarTreeNode;
  depth: number;
  hasChildren: boolean;
  isExpanded: boolean;
  isActive: boolean;
  isRenaming: boolean;
  dndEnabled: boolean;
  dropZone: TreeDropZone | null;
  contextMenuData?:
    | {
        menu: MenuProps;
        topActions?: ReadonlyArray<{
          key: string;
          label: string;
          onClick: () => void;
        }>;
      }
    | undefined;
  onToggleExpand: (id: string) => void;
  onSelect: (id: string) => void;
  onCommitRename?:
    | ((nodeId: string, nextName: string) => Promise<void> | void)
    | undefined;
  onCancelRename?: (() => void) | undefined;
}) {
  const [ctxOpen, setCtxOpen] = useState(false);
  const [renameValue, setRenameValue] = useState(node.label);
  useEffect(() => {
    if (isRenaming) {
      setRenameValue(node.label);
    }
  }, [isRenaming, node.label]);
  const { setNodeRef: setDropRef } = useDroppable({
    id: node.id,
    disabled: !dndEnabled,
  });
  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: node.id,
    disabled: !dndEnabled || isRenaming,
  });

  const dropStyle =
    dropZone === "before"
      ? { boxShadow: "inset 0 2px 0 0 var(--accent-yellow)" }
      : dropZone === "after"
        ? { boxShadow: "inset 0 -2px 0 0 var(--accent-yellow)" }
        : dropZone === "inside"
          ? {
              boxShadow: "inset 3px 0 0 0 var(--accent-yellow)",
              backgroundColor: "var(--accent-yellow-subtle)",
            }
          : undefined;

  const rowEl = (
    <div
      ref={(el) => {
        setDropRef(el);
        setDragRef(el);
      }}
      {...(dndEnabled && !isRenaming ? { ...attributes, ...listeners } : {})}
      onContextMenu={(e) => {
        e.stopPropagation();
      }}
      role="treeitem"
      tabIndex={isRenaming ? -1 : 0}
      aria-selected={isActive}
      onClick={() => {
        if (!isRenaming) {
          onSelect(node.id);
        }
      }}
      onKeyDown={(e) => {
        if (isRenaming) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(node.id);
        }
      }}
      data-sidebar-context-id={node.kind === "context" ? node.id : undefined}
      data-sidebar-context-label={
        node.kind === "context" ? node.label : undefined
      }
      className={`realm-sidebar-item${
        isActive ? " realm-sidebar-item--active" : ""
      }`}
      style={{
        boxSizing: "border-box",
        width: "100%",
        overflow: "hidden",
        padding: "6px 8px",
        paddingLeft: 8 + depth * 14,
        minHeight: 34,
        gap: 6,
        fontSize: "var(--fs-body)",
        cursor: isRenaming ? "default" : "pointer",
        opacity: isDragging ? 0.4 : 1,
        ...dropStyle,
      }}
    >
      {hasChildren ? (
        <button
          type="button"
          aria-label={isExpanded ? "Collapse" : "Expand"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand(node.id);
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          style={{
            width: 16,
            height: 16,
            padding: 0,
            border: "none",
            background: "transparent",
            color: "var(--text-3)",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            transform: isExpanded ? "rotate(90deg)" : "none",
            transition: "transform 0.12s ease",
          }}
        >
          <IconCaretRight size={12} />
        </button>
      ) : (
        <span
          aria-hidden="true"
          style={{ width: 16, height: 16, flexShrink: 0 }}
        />
      )}
      {isRenaming ? (
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              flexShrink: 0,
              color: "var(--text-3)",
            }}
          >
            {node.status ? (
              <StatusGlyph status={node.status} size={16} />
            ) : (
              <KIND_ICONS.context size={17} />
            )}
          </span>
          <Input
            size="small"
            autoFocus
            aria-label={`Rename ${node.label}`}
            value={renameValue}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setRenameValue(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                const trimmed = renameValue.trim();
                if (trimmed && trimmed !== node.label) {
                  void onCommitRename?.(node.id, trimmed);
                } else {
                  onCancelRename?.();
                }
              } else if (e.key === "Escape") {
                e.stopPropagation();
                onCancelRename?.();
              }
            }}
            onBlur={() => {
              const trimmed = renameValue.trim();
              if (trimmed && trimmed !== node.label) {
                void onCommitRename?.(node.id, trimmed);
              } else {
                onCancelRename?.();
              }
            }}
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: "var(--fs-body)",
            }}
          />
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            minWidth: 0,
            overflow: "hidden",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              flexShrink: 0,
              color: "var(--text-3)",
            }}
          >
            {node.status ? (
              <StatusGlyph status={node.status} size={16} />
            ) : (
              <KIND_ICONS.context size={17} />
            )}
          </span>
          <span
            style={{
              minWidth: 0,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {node.label}
          </span>
          {node.count !== undefined && node.count > 0 && (
            <span
              style={{
                marginLeft: "auto",
                paddingLeft: 8,
                fontSize: "var(--fs-control)",
                color: "var(--text-4)",
                fontVariantNumeric: "tabular-nums",
                flexShrink: 0,
              }}
            >
              {node.count}
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (!contextMenuData) {
    return rowEl;
  }

  return (
    <Dropdown
      trigger={["contextMenu"]}
      open={ctxOpen}
      onOpenChange={setCtxOpen}
      menu={contextMenuData.menu}
      {...(contextMenuData.topActions && contextMenuData.topActions.length > 0
        ? {
            popupRender: (originNode) => (
              <div className="realm-ctx-popup">
                <div className="realm-ctx-top-bar">
                  {contextMenuData.topActions?.map((act) => (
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
      {rowEl}
    </Dropdown>
  );
}

export function SidebarTreeList({ section }: { section: SidebarTreeSection }) {
  const [collapsedTreeIds, setCollapsedTreeIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<TreeDropIndicator | null>(
    null,
  );
  const pointerYRef = useRef<number>(0);

  const dndEnabled = Boolean(section.onMoveNode);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 12 },
    }),
  );

  useEffect(() => {
    if (!activeId) {
      return;
    }
    const handlePointerMove = (e: PointerEvent) => {
      pointerYRef.current = e.clientY;
    };
    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
    };
  }, [activeId]);

  const placementMap = useMemo(() => {
    const map = new Map<string, TreePlacement>();
    buildTreePlacements(section.nodes, null, map);
    return map;
  }, [section.nodes]);

  const activeNode = activeId
    ? (placementMap.get(activeId)?.node ?? null)
    : null;

  const toggleTreeNode = (id: string) => {
    setCollapsedTreeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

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
      isTreeDescendant(draggedId, targetId, placementMap)
    ) {
      setDropIndicator(null);
      return;
    }
    const rect = event.over.rect;
    const relY =
      rect.height > 0 ? (pointerYRef.current - rect.top) / rect.height : 0.5;
    const zone: TreeDropZone =
      relY < 0.25 ? "before" : relY > 0.75 ? "after" : "inside";
    setDropIndicator({ targetId, zone });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const draggedId = String(event.active.id);
    const indicator = dropIndicator;
    setActiveId(null);
    setDropIndicator(null);

    if (!indicator || !section.onMoveNode) {
      return;
    }
    const targetPlacement = placementMap.get(indicator.targetId);
    if (!targetPlacement) {
      return;
    }
    if (
      indicator.targetId === draggedId ||
      isTreeDescendant(draggedId, indicator.targetId, placementMap)
    ) {
      return;
    }

    if (indicator.zone === "inside") {
      const siblings = targetPlacement.node.children;
      const maxOrder = siblings.reduce(
        (max, item) => Math.max(max, item.sortOrder ?? 1000),
        0,
      );
      void section.onMoveNode(draggedId, indicator.targetId, maxOrder + 1000);
      return;
    }

    const siblings = targetPlacement.siblings;
    const idx = targetPlacement.index;
    const prevOrder =
      indicator.zone === "before"
        ? idx > 0
          ? (siblings[idx - 1]?.sortOrder ?? 1000)
          : null
        : (targetPlacement.node.sortOrder ?? 1000);
    const nextOrder =
      indicator.zone === "before"
        ? (targetPlacement.node.sortOrder ?? 1000)
        : idx + 1 < siblings.length
          ? (siblings[idx + 1]?.sortOrder ?? 1000)
          : null;

    void section.onMoveNode(
      draggedId,
      targetPlacement.parentId,
      computeMidpoint(prevOrder, nextOrder),
    );
  };

  const renderNodes = (
    nodes: readonly SidebarTreeNode[],
    depth: number,
  ): ReactNode =>
    nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = hasChildren && !collapsedTreeIds.has(node.id);
      const isActive = section.activeNodeId === node.id;
      const dropZone =
        dropIndicator?.targetId === node.id ? dropIndicator.zone : null;
      return (
        <div key={node.id}>
          <SidebarTreeRow
            node={node}
            depth={depth}
            hasChildren={hasChildren}
            isExpanded={isExpanded}
            isActive={isActive}
            isRenaming={section.renamingNodeId === node.id}
            dndEnabled={dndEnabled}
            dropZone={dropZone}
            contextMenuData={section.renderNodeContextMenu?.(node)}
            onToggleExpand={toggleTreeNode}
            onSelect={section.onSelectNode}
            onCommitRename={section.onCommitRename}
            onCancelRename={section.onCancelRename}
          />
          {isExpanded && renderNodes(node.children, depth + 1)}
        </div>
      );
    });

  const treeBody = (
    <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
      {renderNodes(section.nodes, 0)}
    </div>
  );

  if (!dndEnabled) {
    return treeBody;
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
      {treeBody}
      <DragOverlay>
        {activeNode ? (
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
            <span>{activeNode.label}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
