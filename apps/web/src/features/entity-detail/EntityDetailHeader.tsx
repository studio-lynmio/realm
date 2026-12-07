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
import { isDescendantTask } from "../../domain/taskTree";
import type { RealmEntity, Relationship, Task } from "../../domain/types";
import { KIND_ICONS } from "../../ui/icons";
import { StatusGlyph } from "../../ui/status-glyph";

export interface EntityDetailHeaderProps {
  entity: RealmEntity;
  editable: boolean;
  parentBreadcrumbs: readonly Task[];
  allTasks: readonly Task[];
  relationships: readonly Relationship[];
  moreMenuItems: NonNullable<MenuProps["items"]>;
  containerMode: "modal" | "drawer";
  onToggleContainerMode: () => void;
  onSelectEntityId?: (id: string) => void;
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
  parentBreadcrumbs,
  allTasks,
  relationships,
  moreMenuItems,
  containerMode,
  onToggleContainerMode,
  onSelectEntityId,
  onMoveTask,
  onFocusTask,
  onPopOutNewTab,
  onClose,
}: EntityDetailHeaderProps) {
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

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
        {parentBreadcrumbs.length > 0 ? (
          <nav
            aria-label="Breadcrumb"
            style={{
              display: "inline-flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 2,
            }}
          >
            {parentBreadcrumbs.map((crumb, idx) => (
              <span
                key={crumb.id}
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
                  onClick={() => onSelectEntityId?.(crumb.id)}
                >
                  <StatusGlyph status={crumb.status} size={14} />
                  <span>{crumb.name}</span>
                </button>
              </span>
            ))}
          </nav>
        ) : (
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
                {
                  key: "__top__",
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
                    key: t.id,
                    label: t.name,
                    disabled: parentBreadcrumbs.at(-1)?.id === t.id,
                  })),
              ],
              onClick: ({ key }) => {
                const nextParentId = key === "__top__" ? null : key;
                void onMoveTask(entity.id, nextParentId, 0);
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
          <Tooltip title="Focus" placement="top">
            <button
              type="button"
              aria-label="Focus"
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
