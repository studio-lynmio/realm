import {
  ArrowsLeftRight,
  CaretDoubleLeft,
  CaretDoubleRight,
  Pulse,
} from "@phosphor-icons/react";
import { Tag, Tooltip, Typography } from "antd";
import dayjs from "dayjs";
import type { ReactNode } from "react";
import type {
  ProvActivity,
  RealmEntity,
  Relationship,
  Task,
} from "../../domain/types";
import { KIND_ICONS, PriorityFlagIcon } from "../../ui/icons";
import { StatusGlyph } from "../../ui/status-glyph";
import {
  formatHoursAsDays,
  formatPriorityLabel,
  PRIORITY_FLAG_COLORS,
  REALM_PALETTE,
  STATUS_LABELS,
} from "../../ui/theme";

export type RightPanelTab = "activity" | "relationships";

interface ActivityEntry {
  key: string;
  actor: string;
  startedAt: string;
  content: ReactNode;
}

function asString(val: unknown): string | null {
  return typeof val === "string" ? val : null;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function formatDateLabel(raw: unknown): string {
  if (typeof raw !== "string" || !raw) {
    return "";
  }
  const parsed = dayjs(raw);
  return parsed.isValid() ? parsed.format("MMM D") : raw;
}

function inlineChip(children: ReactNode): ReactNode {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        verticalAlign: "middle",
      }}
    >
      {children}
    </span>
  );
}

const DATE_FIELD_LABELS: Record<string, string> = {
  defer_until: "Defer",
  planned_at: "Planned",
  due_at: "Due",
};

const SIMPLE_FIELD_LABELS: Record<string, string> = {
  task_type: "Type",
  task_kind: "Kind",
  dcc_software: "DCC",
  usd_path: "USD Path",
  frame_start: "Start Frame",
  frame_end: "End Frame",
  fps: "FPS",
};

function renderFieldDiff(field: string, rawDiff: unknown): ReactNode | null {
  const diff = asRecord(rawDiff);
  if (!diff) {
    return null;
  }
  const fromVal = diff.from;
  const toVal = diff.to;

  if (field === "name") {
    const oldName = asString(fromVal) ?? "";
    const newName = asString(toVal) ?? "";
    return (
      <>
        changed name:{" "}
        {oldName && (
          <>
            <del style={{ color: "var(--text-4)" }}>{oldName}</del>{" "}
          </>
        )}
        <span style={{ color: "var(--text-1)" }}>{newName}</span>
      </>
    );
  }

  if (field === "priority") {
    const toPriority = asString(toVal) ?? "none";
    const flagColor =
      PRIORITY_FLAG_COLORS[toPriority] ??
      PRIORITY_FLAG_COLORS.none ??
      "#52525b";
    return (
      <>
        changed priority to{" "}
        {inlineChip(
          <>
            <PriorityFlagIcon size={12} color={flagColor} />
            <span style={{ color: "var(--text-1)" }}>
              {formatPriorityLabel(toPriority)}
            </span>
          </>,
        )}
      </>
    );
  }

  if (field === "context_id" || field === "parent_context_id") {
    const label = field === "parent_context_id" ? "Parent Context" : "Context";
    const fromName = asString(diff.from_name);
    const toName = asString(diff.to_name);
    if (fromName && toName) {
      return (
        <>
          changed {label} from{" "}
          {inlineChip(
            <>
              <KIND_ICONS.context size={12} />
              <span>{fromName}</span>
            </>,
          )}{" "}
          to{" "}
          {inlineChip(
            <>
              <KIND_ICONS.context size={12} />
              <span style={{ color: "var(--text-1)" }}>{toName}</span>
            </>,
          )}
        </>
      );
    }
    if (toName) {
      return (
        <>
          set {label} to{" "}
          {inlineChip(
            <>
              <KIND_ICONS.context size={12} />
              <span style={{ color: "var(--text-1)" }}>{toName}</span>
            </>,
          )}
        </>
      );
    }
    return <>cleared {label}</>;
  }

  if (field in DATE_FIELD_LABELS) {
    const label = DATE_FIELD_LABELS[field] ?? field;
    const formatted = formatDateLabel(toVal);
    if (formatted) {
      return (
        <>
          set {label} to{" "}
          <span style={{ color: "var(--text-1)" }}>{formatted}</span>
        </>
      );
    }
    return <>cleared {label}</>;
  }

  if (field === "estimated_hours") {
    if (
      toVal !== null &&
      toVal !== undefined &&
      Number.isFinite(Number(toVal))
    ) {
      return (
        <>
          set Estimate to{" "}
          <span style={{ color: "var(--text-1)" }}>
            {formatHoursAsDays(Number(toVal))}
          </span>
        </>
      );
    }
    return <>cleared Estimate</>;
  }

  if (field === "description") {
    const nextDesc = (asString(toVal) ?? "").trim();
    if (!nextDesc) {
      return <>cleared description</>;
    }
    const snippet =
      nextDesc.length > 60 ? `${nextDesc.slice(0, 60)}…` : nextDesc;
    return (
      <>
        updated description:{" "}
        <span style={{ color: "var(--text-2)" }}>&ldquo;{snippet}&rdquo;</span>
      </>
    );
  }

  const simpleLabel = SIMPLE_FIELD_LABELS[field] ?? field;
  if (toVal !== null && toVal !== undefined && String(toVal) !== "") {
    return (
      <>
        set {simpleLabel} to{" "}
        <span style={{ color: "var(--text-1)" }}>{String(toVal)}</span>
      </>
    );
  }
  return <>cleared {simpleLabel}</>;
}

function buildActivityEntries(act: ProvActivity): ActivityEntry[] {
  const actor = act.actorSub || "system";
  const payload = act.payload;
  const fromStatus =
    asString(payload.from_status) ?? asString(payload.fromStatus);
  const toStatus = asString(payload.to_status) ?? asString(payload.toStatus);

  switch (act.activityType) {
    case "create":
      return [
        {
          key: act.id,
          actor,
          startedAt: act.startedAt,
          content: "created this item",
        },
      ];
    case "status_transition":
      if (fromStatus && toStatus) {
        return [
          {
            key: act.id,
            actor,
            startedAt: act.startedAt,
            content: (
              <>
                changed status from{" "}
                {inlineChip(
                  <>
                    <StatusGlyph status={fromStatus} size={12} />
                    <span style={{ color: "var(--text-1)" }}>
                      {STATUS_LABELS[fromStatus] ?? fromStatus}
                    </span>
                  </>,
                )}{" "}
                to{" "}
                {inlineChip(
                  <>
                    <StatusGlyph status={toStatus} size={12} />
                    <span style={{ color: "var(--text-1)" }}>
                      {STATUS_LABELS[toStatus] ?? toStatus}
                    </span>
                  </>,
                )}
              </>
            ),
          },
        ];
      }
      if (toStatus) {
        return [
          {
            key: act.id,
            actor,
            startedAt: act.startedAt,
            content: (
              <>
                changed status to{" "}
                {inlineChip(
                  <>
                    <StatusGlyph status={toStatus} size={12} />
                    <span style={{ color: "var(--text-1)" }}>
                      {STATUS_LABELS[toStatus] ?? toStatus}
                    </span>
                  </>,
                )}
              </>
            ),
          },
        ];
      }
      return [
        {
          key: act.id,
          actor,
          startedAt: act.startedAt,
          content: "updated status",
        },
      ];
    case "archive":
      return [
        {
          key: act.id,
          actor,
          startedAt: act.startedAt,
          content:
            payload.action === "soft_delete"
              ? "deleted this item"
              : payload.archived === false
                ? "unarchived this item"
                : "archived this item",
        },
      ];
    case "update": {
      if (payload.archived === true) {
        return [
          {
            key: act.id,
            actor,
            startedAt: act.startedAt,
            content: "archived this item",
          },
        ];
      }
      if (payload.archived === false) {
        return [
          {
            key: act.id,
            actor,
            startedAt: act.startedAt,
            content: "unarchived this item",
          },
        ];
      }
      if (payload.action === "set_entity_notes") {
        return [
          {
            key: act.id,
            actor,
            startedAt: act.startedAt,
            content: "updated notes",
          },
        ];
      }
      if (payload.action === "move_context") {
        return [
          {
            key: act.id,
            actor,
            startedAt: act.startedAt,
            content: "reordered context",
          },
        ];
      }
      if (
        payload.action === "move_task" ||
        "parent_task_id" in payload ||
        "sort_order" in payload
      ) {
        return [
          {
            key: act.id,
            actor,
            startedAt: act.startedAt,
            content: "moved this task",
          },
        ];
      }
      if (
        payload.action === "external_links" ||
        Array.isArray(payload.added_urls) ||
        Array.isArray(payload.removed_urls)
      ) {
        const linkEntries: ActivityEntry[] = [];
        const added = Array.isArray(payload.added_urls)
          ? payload.added_urls
          : [];
        const removed = Array.isArray(payload.removed_urls)
          ? payload.removed_urls
          : [];
        added.forEach((url, idx) => {
          if (typeof url === "string") {
            linkEntries.push({
              key: `${act.id}-add-${idx}`,
              actor,
              startedAt: act.startedAt,
              content: (
                <>
                  added source{" "}
                  <span style={{ color: "var(--text-2)" }}>{url}</span>
                </>
              ),
            });
          }
        });
        removed.forEach((url, idx) => {
          if (typeof url === "string") {
            linkEntries.push({
              key: `${act.id}-rem-${idx}`,
              actor,
              startedAt: act.startedAt,
              content: (
                <>
                  removed source{" "}
                  <span style={{ color: "var(--text-4)" }}>{url}</span>
                </>
              ),
            });
          }
        });
        if (linkEntries.length > 0) {
          return linkEntries;
        }
      }

      const changes = asRecord(payload.changes);
      if (changes) {
        const entries: ActivityEntry[] = [];
        for (const [field, diff] of Object.entries(changes)) {
          const rendered = renderFieldDiff(field, diff);
          if (rendered) {
            entries.push({
              key: `${act.id}-${field}`,
              actor,
              startedAt: act.startedAt,
              content: rendered,
            });
          }
        }
        if (entries.length > 0) {
          return entries;
        }
      }

      return [
        {
          key: act.id,
          actor,
          startedAt: act.startedAt,
          content: "updated details",
        },
      ];
    }
    default:
      return [
        {
          key: act.id,
          actor,
          startedAt: act.startedAt,
          content: `performed ${act.activityType}`,
        },
      ];
  }
}

export interface EntityFloatingRailProps {
  rightCollapsed: boolean;
  rightTab: RightPanelTab;
  onToggleRightCollapsed: () => void;
  onSelectRightTab: (tab: RightPanelTab) => void;
}

export function EntityFloatingRail({
  rightCollapsed,
  rightTab,
  onToggleRightCollapsed,
  onSelectRightTab,
}: EntityFloatingRailProps) {
  return (
    <div
      style={{
        position: "sticky",
        top: 0,
        alignSelf: "flex-start",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: 4,
        gap: 4,
        borderRadius: 6,
        backgroundColor: "rgba(255, 255, 255, 0.04)",
        border: "1px solid rgba(255, 255, 255, 0.08)",
        flexShrink: 0,
      }}
    >
      <Tooltip title={rightCollapsed ? "Expand panel" : "Collapse panel"}>
        <button
          type="button"
          aria-label={rightCollapsed ? "Expand panel" : "Collapse panel"}
          className="realm-icon-btn"
          onClick={onToggleRightCollapsed}
        >
          {rightCollapsed ? (
            <CaretDoubleLeft size={15} weight="bold" />
          ) : (
            <CaretDoubleRight size={15} weight="bold" />
          )}
        </button>
      </Tooltip>

      <div
        aria-hidden="true"
        style={{
          width: 18,
          height: 1,
          backgroundColor: "rgba(255, 255, 255, 0.08)",
          margin: "2px 0",
        }}
      />

      <Tooltip title="Activity">
        <button
          type="button"
          aria-label="Show Activity"
          className="realm-icon-btn"
          onClick={() => {
            onSelectRightTab("activity");
            if (rightCollapsed) {
              onToggleRightCollapsed();
            }
          }}
          style={
            !rightCollapsed && rightTab === "activity"
              ? {
                  color: REALM_PALETTE.accent,
                  backgroundColor: REALM_PALETTE.accentSubtle,
                }
              : undefined
          }
        >
          <Pulse size={15} weight="bold" />
        </button>
      </Tooltip>

      <Tooltip title="Relationships">
        <button
          type="button"
          aria-label="Show Relationships"
          className="realm-icon-btn"
          onClick={() => {
            onSelectRightTab("relationships");
            if (rightCollapsed) {
              onToggleRightCollapsed();
            }
          }}
          style={
            !rightCollapsed && rightTab === "relationships"
              ? {
                  color: REALM_PALETTE.accent,
                  backgroundColor: REALM_PALETTE.accentSubtle,
                }
              : undefined
          }
        >
          <ArrowsLeftRight size={15} weight="bold" />
        </button>
      </Tooltip>
    </div>
  );
}

export interface EntityRightPanelContentProps {
  entity: RealmEntity;
  rightTab: RightPanelTab;
  provActivities: readonly ProvActivity[];
  entityRelationships: readonly Relationship[];
  taskById: ReadonlyMap<string, Task>;
  onSelectEntityId?: (id: string) => void;
}

export function EntityRightPanelContent({
  entity,
  rightTab,
  provActivities,
  entityRelationships,
  taskById,
  onSelectEntityId,
}: EntityRightPanelContentProps) {
  if (rightTab === "activity") {
    const entries = provActivities.slice(0, 50).flatMap(buildActivityEntries);
    return (
      <div
        data-testid="entity-activity-rail"
        style={{
          display: "flex",
          flexDirection: "column",
          maxHeight: "100%",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 14,
            flexShrink: 0,
          }}
        >
          <Typography.Text
            strong
            style={{
              fontSize: "var(--fs-section)",
              fontWeight: 600,
              color: "var(--text-1)",
            }}
          >
            Activity
          </Typography.Text>
          <Typography.Text
            style={{
              fontSize: "var(--fs-meta)",
              color: REALM_PALETTE.textTertiary,
            }}
          >
            Created {entity.createdAt.slice(0, 10)}
          </Typography.Text>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            overflowY: "auto",
            paddingRight: 2,
          }}
        >
          {entries.length === 0 ? (
            <Typography.Text
              type="secondary"
              style={{ fontSize: "var(--fs-pill)" }}
            >
              No activity yet
            </Typography.Text>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.key}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 10,
                  fontSize: "var(--fs-pill)",
                }}
              >
                <div
                  style={{
                    minWidth: 0,
                    flex: 1,
                    color: "var(--text-3)",
                    lineHeight: 1.45,
                    wordBreak: "break-word",
                  }}
                >
                  <span style={{ fontWeight: 600, color: "var(--text-1)" }}>
                    {entry.actor}
                  </span>{" "}
                  {entry.content}
                </div>
                <span
                  style={{
                    fontSize: "var(--fs-meta)",
                    color: "var(--text-5)",
                    flexShrink: 0,
                    whiteSpace: "nowrap",
                    marginTop: 2,
                  }}
                >
                  {dayjs(entry.startedAt).format("MMM D, h:mm a")}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div data-testid="entity-relationships-rail">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 14,
        }}
      >
        <Typography.Text
          strong
          style={{
            fontSize: "var(--fs-section)",
            fontWeight: 600,
            color: "var(--text-1)",
          }}
        >
          Relationships
        </Typography.Text>
        <Typography.Text
          style={{
            fontSize: "var(--fs-meta)",
            color: REALM_PALETTE.textTertiary,
          }}
        >
          {entityRelationships.length}
        </Typography.Text>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {entityRelationships.length === 0 ? (
          <Typography.Text
            type="secondary"
            style={{ fontSize: "var(--fs-pill)" }}
          >
            No relationships yet
          </Typography.Text>
        ) : (
          entityRelationships.map((rel) => {
            const isSource = rel.sourceId === entity.id;
            const otherId = isSource ? rel.targetId : rel.sourceId;
            const otherTask = taskById.get(otherId);
            const label = otherTask ? otherTask.name : otherId.slice(0, 8);
            return (
              <button
                key={rel.id}
                type="button"
                onClick={() => onSelectEntityId?.(otherId)}
                className="realm-cell-trigger"
                style={{
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "6px 8px",
                  border: `1px solid ${REALM_PALETTE.border}`,
                  textAlign: "left",
                }}
              >
                <span
                  style={{
                    color: REALM_PALETTE.textBody,
                    fontSize: "var(--fs-pill)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {isSource ? "→ " : "← "}
                  {label}
                </span>
                <Tag
                  style={{
                    margin: 0,
                    fontSize: "var(--fs-meta)",
                    borderRadius: 4,
                    fontFamily: "var(--font-mono)",
                    flexShrink: 0,
                  }}
                >
                  {rel.relationshipType}
                </Tag>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
