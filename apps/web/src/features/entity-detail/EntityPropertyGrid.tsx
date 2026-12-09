import { Dropdown, type MenuProps, Typography } from "antd";
import dayjs from "dayjs";
import {
  type ExternalLinkRule,
  resolveExternalLink,
} from "../../domain/externalLinks";
import {
  type EntityExternalLink,
  getEntitySubtype,
  type RealmEntity,
  type Task,
} from "../../domain/types";
import { ExternalLinksControl } from "../../ui/ExternalLinksControl";
import {
  FIELD_ICONS,
  IconBlocking,
  IconCopyLink,
  IconWaitingOn,
} from "../../ui/icons";
import type { TaskActionDescriptor } from "../../ui/outliner/outlinerTypes";
import { TaskStatusActionPopover } from "../../ui/outliner/TaskStatusActionPopover";
import { type SchedulePatch, SchedulePopover } from "../../ui/SchedulePopover";
import { PriorityTag, StatusTag } from "../../ui/StatusTag";
import { StatusGlyph } from "../../ui/status-glyph";
import { formatHoursAsDays, REALM_PALETTE } from "../../ui/theme";

export interface EntityPropertyGridProps {
  entity: RealmEntity;
  editable: boolean;
  saving: boolean;
  statusMenuItems: NonNullable<MenuProps["items"]>;
  priorityMenuItems: NonNullable<MenuProps["items"]>;
  waitingOnTasks: readonly Task[];
  blockingTasks: readonly Task[];
  onScheduleChange: (patch: SchedulePatch) => Promise<void> | void;
  onSelectEntityId?: (id: string) => void;
  taskActions?: readonly TaskActionDescriptor[];
  onTaskActionSelect?: (actionKey: string) => void;
  externalLinkRules?: readonly ExternalLinkRule[];
  onSaveExternalLinks?: (
    nextLinks: EntityExternalLink[],
  ) => Promise<void> | void;
  onSaveExternalLinkRules?: (nextRules: ExternalLinkRule[]) => void;
  onNotifySuccess?: (msg: string) => void;
}

export function EntityPropertyGrid({
  entity,
  editable,
  saving,
  statusMenuItems,
  priorityMenuItems,
  waitingOnTasks,
  blockingTasks,
  onScheduleChange,
  onSelectEntityId,
  taskActions,
  onTaskActionSelect,
  externalLinkRules = [],
  onSaveExternalLinks,
  onSaveExternalLinkRules,
  onNotifySuccess,
}: EntityPropertyGridProps) {
  const resolvedExternalLinks = (entity.externalLinks ?? [])
    .map((l) => resolveExternalLink(l, externalLinkRules))
    .filter((r): r is NonNullable<typeof r> => r !== null);

  return (
    <>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "100px minmax(0, 1fr) 100px minmax(0, 1fr)",
          maxWidth: 720,
          rowGap: 10,
          columnGap: 24,
          alignItems: "center",
          padding: "8px 0",
          borderTop: `1px solid ${REALM_PALETTE.border}`,
          borderBottom: `1px solid ${REALM_PALETTE.border}`,
          marginBottom: 12,
          fontSize: "var(--fs-control)",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            color: "var(--text-3)",
          }}
        >
          <FIELD_ICONS.status size={15} />
          <span>Status</span>
        </span>
        <div>
          {entity.entityKind === "task" && taskActions && onTaskActionSelect ? (
            <TaskStatusActionPopover
              status={entity.status}
              actions={taskActions}
              onActionSelect={onTaskActionSelect}
              disabled={!editable || saving}
              allowedScopes={["status", "protocol"]}
              faultName={entity.faultName}
              faultData={entity.faultData}
            />
          ) : statusMenuItems.length > 0 ? (
            <Dropdown
              trigger={["click"]}
              menu={{ items: statusMenuItems }}
              disabled={saving}
            >
              <button
                type="button"
                aria-label="Change status"
                className="realm-cell-trigger"
              >
                <StatusTag status={entity.status} />
              </button>
            </Dropdown>
          ) : (
            <StatusTag status={entity.status} />
          )}
        </div>

        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            color: "var(--text-3)",
          }}
        >
          <FIELD_ICONS.priority size={15} />
          <span>Priority</span>
        </span>
        <div>
          {entity.entityKind === "task" ? (
            editable ? (
              <Dropdown
                trigger={["click"]}
                menu={{ items: priorityMenuItems }}
                disabled={saving}
              >
                <button
                  type="button"
                  aria-label="Change priority"
                  className="realm-cell-trigger"
                >
                  <PriorityTag priority={entity.priority} />
                </button>
              </Dropdown>
            ) : (
              <PriorityTag priority={entity.priority} />
            )
          ) : (
            <Typography.Text style={{ color: "var(--text-3)" }}>
              —
            </Typography.Text>
          )}
        </div>

        {entity.entityKind !== "task" && (
          <>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                color: "var(--text-3)",
              }}
            >
              <FIELD_ICONS.subtype size={15} />
              <span>Subtype</span>
            </span>
            <div
              style={{
                minHeight: 32,
                padding: "4px 8px",
                display: "flex",
                alignItems: "center",
              }}
            >
              <Typography.Text
                style={{
                  fontSize: "var(--fs-control)",
                  color: "var(--text-2)",
                }}
              >
                {getEntitySubtype(entity)}
              </Typography.Text>
            </div>
          </>
        )}

        {entity.entityKind === "task" && (
          <>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                color: "var(--text-3)",
              }}
            >
              <FIELD_ICONS.dates size={15} />
              <span>Dates</span>
            </span>
            <div>
              {(() => {
                const parts: string[] = [];
                if (entity.deferUntil) {
                  parts.push(
                    `Defer · ${dayjs(entity.deferUntil).format("MMM D")}`,
                  );
                }
                if (entity.plannedAt) {
                  parts.push(
                    `Plan · ${dayjs(entity.plannedAt).format("MMM D")}`,
                  );
                }
                if (entity.dueAt) {
                  parts.push(`Due · ${dayjs(entity.dueAt).format("MMM D")}`);
                }
                const summary = parts.length > 0 ? parts.join(" · ") : "Empty";
                return editable ? (
                  <SchedulePopover
                    placement="bottomLeft"
                    value={{
                      deferUntil: entity.deferUntil,
                      plannedAt: entity.plannedAt,
                      dueAt: entity.dueAt,
                      estimatedHours: entity.estimatedHours,
                    }}
                    onChange={onScheduleChange}
                  >
                    <button
                      type="button"
                      aria-label="Edit dates"
                      className="realm-cell-trigger"
                      style={{
                        color:
                          parts.length > 0 ? "var(--text-2)" : "var(--text-5)",
                        fontSize: "var(--fs-control)",
                      }}
                    >
                      {summary}
                    </button>
                  </SchedulePopover>
                ) : (
                  <span
                    style={{
                      padding: "4px 8px",
                      color:
                        parts.length > 0 ? "var(--text-2)" : "var(--text-5)",
                      fontSize: "var(--fs-control)",
                    }}
                  >
                    {summary}
                  </span>
                );
              })()}
            </div>

            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                color: "var(--text-3)",
              }}
            >
              <FIELD_ICONS.estimate size={15} />
              <span>Estimate</span>
            </span>
            <div>
              {editable ? (
                <SchedulePopover
                  placement="bottomLeft"
                  value={{
                    deferUntil: entity.deferUntil,
                    plannedAt: entity.plannedAt,
                    dueAt: entity.dueAt,
                    estimatedHours: entity.estimatedHours,
                  }}
                  onChange={onScheduleChange}
                >
                  <button
                    type="button"
                    aria-label="Edit estimate"
                    className="realm-cell-trigger"
                    style={{
                      color:
                        entity.estimatedHours !== null
                          ? "var(--text-2)"
                          : "var(--text-5)",
                      fontSize: "var(--fs-control)",
                    }}
                  >
                    {entity.estimatedHours !== null
                      ? formatHoursAsDays(entity.estimatedHours)
                      : "Empty"}
                  </button>
                </SchedulePopover>
              ) : (
                <span
                  style={{
                    padding: "4px 8px",
                    color:
                      entity.estimatedHours !== null
                        ? "var(--text-2)"
                        : "var(--text-5)",
                    fontSize: "var(--fs-control)",
                  }}
                >
                  {entity.estimatedHours !== null
                    ? formatHoursAsDays(entity.estimatedHours)
                    : "Empty"}
                </span>
              )}
            </div>
          </>
        )}

        {onSaveExternalLinks && (
          <>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                color: "var(--text-3)",
              }}
            >
              <IconCopyLink size={15} />
              <span>Source</span>
            </span>
            <div style={{ gridColumn: "2 / -1", minWidth: 0 }}>
              <ExternalLinksControl
                rawLinks={entity.externalLinks ?? []}
                resolvedLinks={resolvedExternalLinks}
                rules={externalLinkRules}
                editable={editable}
                onSaveLinks={onSaveExternalLinks}
                {...(onSaveExternalLinkRules
                  ? { onSaveRules: onSaveExternalLinkRules }
                  : {})}
                resolveCandidateLink={(url) =>
                  resolveExternalLink({ id: "preview", url }, externalLinkRules)
                }
                {...(onNotifySuccess ? { onNotifySuccess } : {})}
              />
            </div>
          </>
        )}
      </div>

      {(waitingOnTasks.length > 0 || blockingTasks.length > 0) && (
        <div
          style={{
            borderTop: "1px solid rgba(255, 255, 255, 0.08)",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
            padding: "8px 0",
            marginBottom: 14,
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          {waitingOnTasks.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  width: 100,
                  flexShrink: 0,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  color: "var(--text-3)",
                  fontSize: "var(--fs-control)",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    color: "rgba(245, 158, 11, 0.85)",
                  }}
                >
                  <IconWaitingOn size={15} />
                </span>
                <span>Blocked by</span>
              </span>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 6,
                }}
              >
                {waitingOnTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="realm-breadcrumb-item"
                    style={{
                      fontSize: "var(--fs-control)",
                      color: "var(--text-2)",
                    }}
                    onClick={() => onSelectEntityId?.(t.id)}
                  >
                    <StatusGlyph status={t.status} size={14} />
                    <span>{t.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {blockingTasks.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  width: 100,
                  flexShrink: 0,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  color: "var(--text-3)",
                  fontSize: "var(--fs-control)",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    color: "rgba(239, 68, 68, 0.85)",
                  }}
                >
                  <IconBlocking size={15} />
                </span>
                <span>Blocking</span>
              </span>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 6,
                }}
              >
                {blockingTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="realm-breadcrumb-item"
                    style={{
                      fontSize: "var(--fs-control)",
                      color: "var(--text-2)",
                    }}
                    onClick={() => onSelectEntityId?.(t.id)}
                  >
                    <StatusGlyph status={t.status} size={14} />
                    <span>{t.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
