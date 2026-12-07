import { Tooltip } from "antd";
import type { Task } from "../../domain/types";
import { IconPopOut, KIND_ICONS } from "../../ui/icons";
import { StatusGlyph } from "../../ui/status-glyph";

export interface WorkbenchBreadcrumbProps {
  focusedTaskId: string;
  taskBreadcrumbs: readonly Task[];
  onSelectTaskId: (taskId: string | null) => void;
  onOpenDetails: (taskId: string) => void;
}

export function WorkbenchBreadcrumb({
  focusedTaskId,
  taskBreadcrumbs,
  onSelectTaskId,
  onOpenDetails,
}: WorkbenchBreadcrumbProps) {
  return (
    <nav
      aria-label="Breadcrumb"
      style={{
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 4,
        padding: "6px 0 10px",
        marginBottom: 14,
        borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
      }}
    >
      <button
        type="button"
        className="realm-breadcrumb-item"
        style={{ fontSize: "var(--fs-body)" }}
        onClick={() => onSelectTaskId(null)}
      >
        <KIND_ICONS.task size={16} />
        <span>All Tasks</span>
      </button>
      {taskBreadcrumbs.map((crumb, idx) => {
        const isLast = idx === taskBreadcrumbs.length - 1;
        return (
          <span
            key={crumb.id}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                color: "var(--text-5)",
                opacity: 0.6,
                fontSize: "var(--fs-body)",
                padding: "0 2px",
              }}
            >
              /
            </span>
            <button
              type="button"
              className="realm-breadcrumb-item"
              style={{
                fontSize: "var(--fs-body)",
                ...(isLast ? { color: "var(--text-1)", fontWeight: 600 } : {}),
              }}
              onClick={() => onSelectTaskId(crumb.id)}
            >
              <StatusGlyph status={crumb.status} size={15} />
              <span>{crumb.name}</span>
            </button>
          </span>
        );
      })}
      <Tooltip title="Open details" placement="top">
        <button
          type="button"
          aria-label="Open details"
          className="realm-icon-btn"
          onClick={() => onOpenDetails(focusedTaskId)}
        >
          <IconPopOut size={15} />
        </button>
      </Tooltip>
    </nav>
  );
}
