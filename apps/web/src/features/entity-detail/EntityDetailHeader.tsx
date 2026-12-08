import {
  ArrowSquareOut,
  CrosshairSimple,
  DotsThree,
  SidebarSimple,
  SignOut,
  X,
} from "@phosphor-icons/react";
import { Dropdown, type MenuProps, Space, Tag, Tooltip } from "antd";
import { useState } from "react";
import { getContextBreadcrumbs, isDescendantTask } from "../../domain/taskTree";
import type {
  Context,
  RealmEntity,
  Relationship,
  Task,
} from "../../domain/types";
import { IconAdd, IconCheck, KIND_ICONS } from "../../ui/icons";
import {
  type MultiContextBreadcrumbData,
  MultiContextBreadcrumbView,
} from "../../ui/MultiContextBreadcrumb";
import { StatusGlyph } from "../../ui/status-glyph";

export interface EntityDetailHeaderProps {
  entity: RealmEntity;
  editable: boolean;
  contextBreadcrumbs?: readonly Context[];
  contextBreadcrumb?: MultiContextBreadcrumbData;
  attachedContextIds?: readonly string[];
  allContexts: readonly Context[];
  parentBreadcrumbs: readonly Task[];
  allTasks: readonly Task[];
  relationships: readonly Relationship[];
  moreMenuItems: NonNullable<MenuProps["items"]>;
  containerMode: "modal" | "drawer";
  onToggleContainerMode: () => void;
  onSelectEntityId?: (id: string) => void;
  onSelectContext?: (contextId: string) => void;
  onChangeContext?: (contextId: string | null) => Promise<void> | void;
  onToggleContext?: (
    contextId: string,
    attach: boolean,
  ) => Promise<void> | void;
  onMoveTask?: (
    taskId: string,
    newParentTaskId: string | null,
    sortOrder: number,
  ) => Promise<void> | void;
  onFocusTask?: (taskId: string) => void;
  onPopOutNewTab: () => void;
  onClose: () => void;
}

export function EntityDetailHeader({
  entity,
  editable,
  contextBreadcrumbs = [],
  contextBreadcrumb,
  attachedContextIds,
  allContexts,
  parentBreadcrumbs,
  allTasks,
  relationships,
  moreMenuItems,
  containerMode,
  onToggleContainerMode,
  onSelectEntityId,
  onSelectContext,
  onChangeContext,
  onToggleContext,
  onMoveTask,
  onFocusTask,
  onPopOutNewTab,
  onClose,
}: EntityDetailHeaderProps) {
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const availableContexts = allContexts.filter(
    (ctx) => !ctx.deletedAt && !ctx.archivedAt,
  );
  const attachedIds =
    attachedContextIds ??
    (entity.entityKind === "task" || entity.entityKind === "asset"
      ? entity.contextId
        ? [entity.contextId]
        : []
      : []);

  const formatContextLabel = (ctx: Context) => {
    const chain = getContextBreadcrumbs(ctx.id, allContexts, relationships);
    return chain.length > 0
      ? chain.map((c) => c.name).join(" / ")
      : `${ctx.code} · ${ctx.name}`;
  };

  const contextMenuItems: NonNullable<MenuProps["items"]> =
    availableContexts.length > 0
      ? availableContexts.map((ctx) => {
          const isAttached = attachedIds.includes(ctx.id);
          return {
            key: `ctx:${ctx.id}`,
            label: (
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span>{formatContextLabel(ctx)}</span>
                {isAttached && (
                  <span
                    style={{
                      color: "var(--accent)",
                      display: "inline-flex",
                      alignItems: "center",
                    }}
                  >
                    <IconCheck size={12} />
                  </span>
                )}
              </span>
            ),
          };
        })
      : [
          {
            key: "ctx:__empty__",
            label: "No contexts yet",
            disabled: true,
          },
        ];

  const handleContextMenuItemClick = ({ key }: { key: string }) => {
    if (key.startsWith("ctx:") && key !== "ctx:__empty__") {
      const cid = key.slice(4);
      const isAttached = attachedIds.includes(cid);
      if (onToggleContext) {
        void onToggleContext(cid, !isAttached);
      } else if (onChangeContext) {
        void onChangeContext(isAttached ? null : cid);
      }
    }
  };

  const canManageContexts =
    editable &&
    (Boolean(onToggleContext) || Boolean(onChangeContext)) &&
    (entity.entityKind === "task" || entity.entityKind === "asset");

  const addContextButton = (
    <Dropdown
      trigger={["click"]}
      open={contextMenuOpen}
      onOpenChange={setContextMenuOpen}
      menu={{
        items: contextMenuItems,
        onClick: handleContextMenuItemClick,
      }}
    >
      <button
        type="button"
        className="realm-breadcrumb-item"
        style={{ color: "var(--text-4)", gap: 4 }}
      >
        <IconAdd size={12} />
        <span>Context</span>
      </button>
    </Dropdown>
  );

  const manageContextButton = (
    <Dropdown
      trigger={["click"]}
      open={contextMenuOpen}
      onOpenChange={setContextMenuOpen}
      menu={{
        items: contextMenuItems,
        onClick: handleContextMenuItemClick,
      }}
    >
      <Tooltip title="Manage contexts">
        <button
          type="button"
          className="realm-icon-btn"
          aria-label="Manage contexts"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "2px 4px",
            color: "var(--text-4)",
            cursor: "pointer",
          }}
        >
          <IconAdd size={12} />
        </button>
      </Tooltip>
    </Dropdown>
  );

  const hasContextBreadcrumbs = contextBreadcrumb
    ? contextBreadcrumb.singleChain.length > 0 ||
      contextBreadcrumb.peers.length > 0
    : contextBreadcrumbs.length > 0;

  const hasBreadcrumbs = hasContextBreadcrumbs || parentBreadcrumbs.length > 0;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
      }}
    >
      <Space size={8} wrap>
        {hasBreadcrumbs ? (
          <nav
            aria-label="Breadcrumb"
            style={{
              display: "inline-flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 2,
            }}
          >
            {contextBreadcrumb ? (
              <MultiContextBreadcrumbView
                breadcrumb={contextBreadcrumb}
                onSelectContext={(cid) => {
                  onSelectContext?.(cid);
                  onClose();
                }}
                iconSize={14}
              />
            ) : (
              contextBreadcrumbs.map((ctx, idx) => (
                <span
                  key={ctx.id}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 2,
                  }}
                >
                  {idx > 0 && (
                    <span
                      aria-hidden="true"
                      style={{
                        color: "var(--text-5)",
                        opacity: 0.6,
                        fontSize: "var(--fs-pill)",
                        padding: "0 2px",
                      }}
                    >
                      /
                    </span>
                  )}
                  <button
                    type="button"
                    className="realm-breadcrumb-item"
                    onClick={() => {
                      onSelectContext?.(ctx.id);
                      onClose();
                    }}
                  >
                    <KIND_ICONS.context size={14} />
                    <span>{ctx.name}</span>
                  </button>
                </span>
              ))
            )}

            {canManageContexts &&
              (attachedIds.length > 0 ? manageContextButton : addContextButton)}

            {parentBreadcrumbs.map((crumb, idx) => (
              <span
                key={crumb.id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                }}
              >
                {(idx > 0 || hasContextBreadcrumbs) && (
                  <span
                    aria-hidden="true"
                    style={{
                      color: "var(--text-5)",
                      opacity: 0.6,
                      fontSize: "var(--fs-pill)",
                      padding: "0 2px",
                    }}
                  >
                    /
                  </span>
                )}
                <button
                  type="button"
                  className="realm-breadcrumb-item"
                  onClick={() => onSelectEntityId?.(crumb.id)}
                >
                  <StatusGlyph status={crumb.status} size={14} />
                  <span>{crumb.name}</span>
                </button>
              </span>
            ))}
          </nav>
        ) : (
          <>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: "var(--fs-control)",
                color: "var(--text-2)",
              }}
            >
              {entity.entityKind === "task" ? (
                <>
                  <KIND_ICONS.task size={15} />
                  <span>Tasks</span>
                </>
              ) : entity.entityKind === "asset" ? (
                <>
                  <KIND_ICONS.asset size={15} />
                  <span>Assets</span>
                </>
              ) : (
                <>
                  <KIND_ICONS.context size={15} />
                  <span>Contexts</span>
                </>
              )}
            </span>
            {canManageContexts && addContextButton}
          </>
        )}

        {entity.entityKind === "task" &&
          ((editable && onMoveTask) || onFocusTask) && (
            <span
              aria-hidden="true"
              style={{
                width: 1,
                height: 14,
                backgroundColor: "rgba(255, 255, 255, 0.10)",
                margin: "0 2px",
              }}
            />
          )}

        {entity.entityKind === "task" && editable && onMoveTask && (
          <Dropdown
            trigger={["click"]}
            open={moveMenuOpen}
            onOpenChange={setMoveMenuOpen}
            menu={{
              items: [
                ...(onChangeContext || onToggleContext
                  ? [
                      {
                        type: "group" as const,
                        label: "Context",
                        children: [
                          {
                            key: "ctx:__none__",
                            label: "No context",
                            disabled: attachedIds.length === 0,
                          },
                          ...contextMenuItems,
                        ],
                      },
                    ]
                  : []),
                {
                  type: "group" as const,
                  label: "Parent Task",
                  children: [
                    {
                      key: "task:__top__",
                      label: "Top level (No parent)",
                      disabled: parentBreadcrumbs.length === 0,
                    },
                    ...allTasks
                      .filter(
                        (t) =>
                          t.id !== entity.id &&
                          !t.archivedAt &&
                          !isDescendantTask(entity.id, t.id, relationships),
                      )
                      .map((t) => ({
                        key: `task:${t.id}`,
                        label: t.name,
                        disabled: parentBreadcrumbs.at(-1)?.id === t.id,
                      })),
                  ],
                },
              ],
              onClick: ({ key }) => {
                if (key === "ctx:__none__") {
                  if (onChangeContext) {
                    void onChangeContext(null);
                  } else if (onToggleContext) {
                    for (const cid of attachedIds) {
                      void onToggleContext(cid, false);
                    }
                  }
                  return;
                }
                if (key.startsWith("ctx:") && key !== "ctx:__empty__") {
                  const cid = key.slice(4);
                  const isAttached = attachedIds.includes(cid);
                  if (onToggleContext) {
                    void onToggleContext(cid, !isAttached);
                  } else if (onChangeContext) {
                    void onChangeContext(isAttached ? null : cid);
                  }
                  return;
                }
                if (key.startsWith("task:")) {
                  const nextParentId =
                    key === "task:__top__" ? null : key.slice(5);
                  void onMoveTask(entity.id, nextParentId, 0);
                }
              },
            }}
          >
            <Tooltip
              title="Move task"
              placement="top"
              {...(moveMenuOpen ? { open: false } : {})}
            >
              <button
                type="button"
                aria-label="Move task"
                className="realm-icon-btn"
              >
                <SignOut size={14} weight="bold" />
              </button>
            </Tooltip>
          </Dropdown>
        )}

        {entity.entityKind === "task" && onFocusTask && (
          <Tooltip title="Zoom in" placement="top">
            <button
              type="button"
              aria-label="Zoom in"
              className="realm-icon-btn"
              onClick={() => {
                onFocusTask(entity.id);
                onClose();
              }}
            >
              <CrosshairSimple size={14} weight="bold" />
            </button>
          </Tooltip>
        )}

        {entity.archivedAt && (
          <Tag color="default" style={{ borderRadius: 4, margin: 0 }}>
            Archived
          </Tag>
        )}
      </Space>

      <Space size={4}>
        <Dropdown
          trigger={["click"]}
          open={moreMenuOpen}
          onOpenChange={setMoreMenuOpen}
          menu={{ items: moreMenuItems }}
        >
          <Tooltip
            title="More actions"
            placement="top"
            {...(moreMenuOpen ? { open: false } : {})}
          >
            <button
              type="button"
              aria-label="More actions"
              className="realm-icon-btn"
            >
              <DotsThree size={16} weight="bold" />
            </button>
          </Tooltip>
        </Dropdown>

        <Tooltip title="Pop out to new tab" placement="top">
          <button
            type="button"
            aria-label="Pop out to new tab"
            className="realm-icon-btn"
            onClick={onPopOutNewTab}
          >
            <ArrowSquareOut size={16} weight="bold" />
          </button>
        </Tooltip>

        <Tooltip
          placement="top"
          title={
            containerMode === "modal" ? "Switch to Drawer" : "Switch to Modal"
          }
        >
          <button
            type="button"
            aria-label={
              containerMode === "modal" ? "Switch to Drawer" : "Switch to Modal"
            }
            className="realm-icon-btn"
            onClick={onToggleContainerMode}
          >
            <SidebarSimple size={16} weight="bold" />
          </button>
        </Tooltip>

        <Tooltip title="Close" placement="top">
          <button
            type="button"
            aria-label="Close detail"
            className="realm-icon-btn"
            onClick={onClose}
          >
            <X size={16} weight="bold" />
          </button>
        </Tooltip>
      </Space>
    </div>
  );
}
