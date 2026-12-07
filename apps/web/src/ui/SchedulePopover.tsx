import { Button, DatePicker, InputNumber, Popover } from "antd";
import type { TooltipPlacement } from "antd/es/tooltip";
import dayjs from "dayjs";
import type { ReactNode } from "react";
import {
  ESTIMATE_DAY_PRESETS,
  formatHoursAsDays,
  HOURS_PER_WORKDAY,
  hoursToDays,
} from "./theme";

export interface ScheduleValue {
  deferUntil: string | null;
  plannedAt: string | null;
  dueAt: string | null;
  estimatedHours: number | null;
}

export type SchedulePatch = Partial<ScheduleValue>;

export interface SchedulePopoverProps {
  value: ScheduleValue;
  onChange: (patch: SchedulePatch) => Promise<void> | void;
  placement?: TooltipPlacement;
  disabled?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}

export function formatScheduleSummary(
  value: ScheduleValue,
  nowMs: number = Date.now(),
): { text: string | null; overdue: boolean } {
  const overdue = Boolean(
    value.dueAt && new Date(value.dueAt).getTime() < nowMs,
  );
  const parts: string[] = [];
  if (value.plannedAt) {
    const d = dayjs(value.plannedAt);
    parts.push(
      `Plan · ${d.isValid() ? d.format("MMM D") : value.plannedAt.slice(0, 10)}`,
    );
  } else if (value.dueAt) {
    const d = dayjs(value.dueAt);
    parts.push(
      `Due · ${d.isValid() ? d.format("MMM D") : value.dueAt.slice(0, 10)}`,
    );
  } else if (value.deferUntil) {
    const d = dayjs(value.deferUntil);
    parts.push(
      `Defer · ${d.isValid() ? d.format("MMM D") : value.deferUntil.slice(0, 10)}`,
    );
  }
  if (value.estimatedHours !== null) {
    parts.push(formatHoursAsDays(value.estimatedHours));
  }
  return {
    text: parts.length > 0 ? parts.join(" · ") : null,
    overdue,
  };
}

export function SchedulePopover({
  value,
  onChange,
  placement = "bottomLeft",
  disabled = false,
  open,
  onOpenChange,
  children,
}: SchedulePopoverProps) {
  if (disabled) {
    return <>{children}</>;
  }

  const content = (
    <fieldset
      aria-label="Schedule and estimate"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      style={{
        border: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        minWidth: 268,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span style={{ fontSize: "var(--fs-meta)", color: "var(--text-3)" }}>
            Defer until
          </span>
          {value.deferUntil && (
            <Button
              size="small"
              type="text"
              onClick={() => void onChange({ deferUntil: null })}
            >
              Clear
            </Button>
          )}
        </div>
        <DatePicker
          showTime
          size="small"
          allowClear
          getPopupContainer={(trigger) =>
            trigger.parentElement ?? document.body
          }
          value={value.deferUntil ? dayjs(value.deferUntil) : null}
          onChange={(d) =>
            void onChange({ deferUntil: d ? d.toISOString() : null })
          }
          style={{ width: "100%" }}
        />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span style={{ fontSize: "var(--fs-meta)", color: "var(--text-3)" }}>
            Planned
          </span>
          {value.plannedAt && (
            <Button
              size="small"
              type="text"
              onClick={() => void onChange({ plannedAt: null })}
            >
              Clear
            </Button>
          )}
        </div>
        <DatePicker
          showTime
          size="small"
          allowClear
          getPopupContainer={(trigger) =>
            trigger.parentElement ?? document.body
          }
          value={value.plannedAt ? dayjs(value.plannedAt) : null}
          onChange={(d) =>
            void onChange({ plannedAt: d ? d.toISOString() : null })
          }
          style={{ width: "100%" }}
        />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span style={{ fontSize: "var(--fs-meta)", color: "var(--text-3)" }}>
            Due
          </span>
          {value.dueAt && (
            <Button
              size="small"
              type="text"
              onClick={() => void onChange({ dueAt: null })}
            >
              Clear
            </Button>
          )}
        </div>
        <DatePicker
          showTime
          size="small"
          allowClear
          getPopupContainer={(trigger) =>
            trigger.parentElement ?? document.body
          }
          value={value.dueAt ? dayjs(value.dueAt) : null}
          onChange={(d) => void onChange({ dueAt: d ? d.toISOString() : null })}
          style={{ width: "100%" }}
        />
      </div>

      <div
        style={{
          borderTop: "1px solid rgba(255, 255, 255, 0.08)",
          paddingTop: 8,
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span style={{ fontSize: "var(--fs-meta)", color: "var(--text-3)" }}>
            Estimate
          </span>
          {value.estimatedHours !== null && (
            <Button
              size="small"
              type="text"
              onClick={() => void onChange({ estimatedHours: null })}
            >
              Clear
            </Button>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          {ESTIMATE_DAY_PRESETS.map((days) => {
            const isActive =
              value.estimatedHours !== null &&
              hoursToDays(value.estimatedHours) === days;
            return (
              <Button
                key={days}
                size="small"
                type={isActive ? "primary" : "default"}
                onClick={() =>
                  void onChange({ estimatedHours: days * HOURS_PER_WORKDAY })
                }
              >
                {`${days}d`}
              </Button>
            );
          })}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <InputNumber
            size="small"
            min={0.5}
            max={100}
            step={0.5}
            placeholder="Days"
            value={
              value.estimatedHours !== null
                ? hoursToDays(value.estimatedHours)
                : null
            }
            onChange={(val) =>
              void onChange({
                estimatedHours:
                  typeof val === "number" ? val * HOURS_PER_WORKDAY : null,
              })
            }
            style={{ width: 92 }}
          />
          <span style={{ fontSize: "var(--fs-meta)", color: "var(--text-3)" }}>
            days
          </span>
        </div>
      </div>
    </fieldset>
  );

  return (
    <Popover
      trigger="click"
      placement={placement}
      content={content}
      {...(open !== undefined ? { open } : {})}
      {...(onOpenChange ? { onOpenChange } : {})}
    >
      {children}
    </Popover>
  );
}
