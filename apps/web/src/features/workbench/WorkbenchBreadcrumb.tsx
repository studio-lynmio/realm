import { Tooltip } from "antd";
import type { Context, Task } from "../../domain/types";
import { IconPopOut, KIND_ICONS } from "../../ui/icons";
import {
  type MultiContextBreadcrumbData,
  MultiContextBreadcrumbView,
} from "../../ui/MultiContextBreadcrumb";
import { StatusGlyph } from "../../ui/status-glyph";

export interface WorkbenchBreadcrumbProps {
  contextBreadcrumb?: MultiContextBreadcrumbData;
  contextBreadcrumbs?: readonly Context[];
  taskBreadcrumbs: readonly Task[];
  activeDetailId: string | null;
  onClearScope: () => void;
  onSelectContext: (contextId: string) => void;
  onSelectTaskId: (taskId: string | null) => void;
  onOpenDetails: (entityId: string) => void;
}

const SEPARATOR_STYLE = {
  color: "var(--text-5)",
  opacity: 0.6,
  fontSize: "var(--fs-control)",
  padding: "0 2px",
} as const;

export function WorkbenchBreadcrumb({
  contextBreadcrumb,
  contextBreadcrumbs = [],
  taskBreadcrumbs,
  activeDetailId,
  onClearScope,
  onSelectContext,
  onSelectTaskId,
  onOpenDetails,
}: WorkbenchBreadcrumbProps) {
  const hasTasks = taskBreadcrumbs.length > 0;
  const hasContext = contextBreadcrumb
    ? contextBreadcrumb.singleChain.length > 0 ||
      contextBreadcrumb.peers.length > 0
    : contextBreadcrumbs.length > 0;

  return (
    <nav
      aria-label="Breadcrumb"
      style={{
        padding: "10px 0 2px",
        minHeight: 34,
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 2,
      }}
    >
      {!hasContext && (
        <button
          type="button"
          className="realm-breadcrumb-item"
          style={{ fontSize: "var(--fs-control)" }}
          onClick={onClearScope}
        >
          <KIND_ICONS.task size={15} />
          <span>All Tasks</span>
        </button>
      )}

      {contextBreadcrumb ? (
        <MultiContextBreadcrumbView
          breadcrumb={contextBreadcrumb}
          onSelectContext={onSelectContext}
          highlightLast={!hasTasks}
          iconSize={15}
          separatorStyle={SEPARATOR_STYLE}
          fontSize="var(--fs-control)"
        />
      ) : (
        contextBreadcrumbs.map((ctx, idx) => {
          const isLast = !hasTasks && idx === contextBreadcrumbs.length - 1;
          return (
            <span
              key={ctx.id}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 2,
              }}
            >
              {idx > 0 && (
                <span aria-hidden="true" style={SEPARATOR_STYLE}>
                  /
                </span>
              )}
              <button
                type="button"
                className="realm-breadcrumb-item"
                style={{
                  fontSize: "var(--fs-control)",
                  ...(isLast
                    ? { color: "var(--text-1)", fontWeight: 600 }
                    : {}),
                }}
                onClick={() => onSelectContext(ctx.id)}
              >
                <KIND_ICONS.context size={15} />
                <span>{ctx.name}</span>
              </button>
            </span>
          );
        })
      )}

      {taskBreadcrumbs.map((crumb, idx) => {
        const isLast = idx === taskBreadcrumbs.length - 1;
        return (
          <span
            key={crumb.id}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 2,
            }}
          >
            <span aria-hidden="true" style={SEPARATOR_STYLE}>
              /
            </span>
            <button
              type="button"
              className="realm-breadcrumb-item"
              style={{
                fontSize: "var(--fs-control)",
                ...(isLast ? { color: "var(--text-1)", fontWeight: 600 } : {}),
              }}
              onClick={() => onSelectTaskId(crumb.id)}
            >
              <StatusGlyph status={crumb.status} size={14} />
              <span>{crumb.name}</span>
            </button>
          </span>
        );
      })}

      {activeDetailId && (
        <Tooltip title="Open details" placement="top">
          <button
            type="button"
            aria-label="Open details"
            className="realm-icon-btn"
            onClick={() => onOpenDetails(activeDetailId)}
          >
            <IconPopOut size={15} />
          </button>
        </Tooltip>
      )}
    </nav>
  );
}
