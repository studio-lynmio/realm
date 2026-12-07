import {
  Button,
  Checkbox,
  DatePicker,
  Dropdown,
  Input,
  InputNumber,
  type InputRef,
  Popover,
  Tooltip,
} from "antd";
import dayjs from "dayjs";
import { useRef, useState } from "react";
import { FIELD_ICONS, IconGear, KIND_ICONS, PriorityFlagIcon } from "./icons";
import { StatusGlyph } from "./status-glyph";
import {
  ESTIMATE_DAY_PRESETS,
  formatHoursAsDays,
  formatPriorityLabel,
  HOURS_PER_WORKDAY,
  hoursToDays,
  PRIORITY_FLAG_COLORS,
} from "./theme";

export type InlineTaskKind = "task" | "milestone" | "service_task";

export interface InlineTaskDraft {
  title: string;
  priority: string;
  deferUntil: string | null;
  plannedAt: string | null;
  dueAt: string | null;
  estimatedHours: number | null;
  taskType: string;
  taskKind: InlineTaskKind;
}

export interface InlineTaskComposerProps {
  defaultStatus?: string;
  visibleFields: readonly string[];
  fieldOptions: ReadonlyArray<{ key: string; label: string }>;
  onChangeVisibleFields?: ((keys: string[]) => void) | undefined;
  taskTypeOptions?: readonly string[];
  defaultTaskType?: string;
  defaultPriority?: string;
  placeholder?: string;
  keepOpenOnSubmit?: boolean;
  onSubmit: (draft: InlineTaskDraft) => Promise<void> | void;
  onCancel: () => void;
}

const PRIORITY_VALUES = ["urgent", "high", "medium", "low", "none"] as const;

const TASK_KIND_OPTIONS: ReadonlyArray<{
  value: InlineTaskKind;
  label: string;
}> = [
  { value: "task", label: "Task" },
  { value: "milestone", label: "Milestone" },
  { value: "service_task", label: "Service Task" },
];

function formatShortDate(iso: string): string {
  const d = dayjs(iso);
  return d.isValid() ? d.format("MMM D") : iso.slice(0, 10);
}

function formatSlotLabel(raw: string): string {
  return raw
    .split("_")
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(" ");
}

const slotBtnBase: React.CSSProperties = {
  height: 26,
  padding: "0 8px",
  borderRadius: 4,
  border: "1px solid rgba(255, 255, 255, 0.12)",
  backgroundColor: "rgba(255, 255, 255, 0.03)",
  color: "var(--text-3)",
  fontSize: "var(--fs-meta)",
  fontWeight: 500,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  whiteSpace: "nowrap",
  transition: "background-color 0.12s ease, color 0.12s ease",
};

export function InlineTaskComposer({
  defaultStatus = "todo",
  visibleFields,
  fieldOptions,
  onChangeVisibleFields,
  taskTypeOptions = ["animation", "modeling", "rigging", "fx", "lighting"],
  defaultTaskType = "animation",
  defaultPriority = "none",
  placeholder = "Task name... (Enter to save, Esc to cancel)",
  keepOpenOnSubmit = false,
  onSubmit,
  onCancel,
}: InlineTaskComposerProps) {
  const inputRef = useRef<InputRef>(null);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState(defaultPriority);
  const [deferUntil, setDeferUntil] = useState<string | null>(null);
  const [plannedAt, setPlannedAt] = useState<string | null>(null);
  const [dueAt, setDueAt] = useState<string | null>(null);
  const [estimatedHours, setEstimatedHours] = useState<number | null>(null);
  const [taskType, setTaskType] = useState(defaultTaskType);
  const [taskKind, setTaskKind] = useState<InlineTaskKind>("task");
  const [submitting, setSubmitting] = useState(false);

  const handleSave = async () => {
    const trimmed = title.trim();
    if (!trimmed || submitting) {
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        title: trimmed,
        priority,
        deferUntil,
        plannedAt,
        dueAt,
        estimatedHours,
        taskType,
        taskKind,
      });
      if (keepOpenOnSubmit) {
        setTitle("");
        setDeferUntil(null);
        setPlannedAt(null);
        setDueAt(null);
        setEstimatedHours(null);
        setTimeout(() => {
          inputRef.current?.focus();
        }, 0);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const hasAnyDate = Boolean(deferUntil || plannedAt || dueAt);
  const dateSummary = plannedAt
    ? `Plan · ${formatShortDate(plannedAt)}`
    : dueAt
      ? `Due · ${formatShortDate(dueAt)}`
      : deferUntil
        ? `Defer · ${formatShortDate(deferUntil)}`
        : "Dates";

  const datesPopoverContent = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        minWidth: 280,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            width: 74,
            fontSize: "var(--fs-meta)",
            color: "var(--text-3)",
          }}
        >
          Defer until
        </span>
        <DatePicker
          size="small"
          showTime={{ format: "HH:mm" }}
          needConfirm={false}
          allowClear={false}
          value={deferUntil ? dayjs(deferUntil) : null}
          onChange={(d) => setDeferUntil(d ? d.toISOString() : null)}
          style={{ flex: 1 }}
        />
        {deferUntil && (
          <Button size="small" type="text" onClick={() => setDeferUntil(null)}>
            Clear
          </Button>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            width: 74,
            fontSize: "var(--fs-meta)",
            color: "var(--text-3)",
          }}
        >
          Planned
        </span>
        <DatePicker
          size="small"
          showTime={{ format: "HH:mm" }}
          needConfirm={false}
          allowClear={false}
          value={plannedAt ? dayjs(plannedAt) : null}
          onChange={(d) => setPlannedAt(d ? d.toISOString() : null)}
          style={{ flex: 1 }}
        />
        {plannedAt && (
          <Button size="small" type="text" onClick={() => setPlannedAt(null)}>
            Clear
          </Button>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            width: 74,
            fontSize: "var(--fs-meta)",
            color: "var(--text-3)",
          }}
        >
          Due
        </span>
        <DatePicker
          size="small"
          showTime={{ format: "HH:mm" }}
          needConfirm={false}
          allowClear={false}
          value={dueAt ? dayjs(dueAt) : null}
          onChange={(d) => setDueAt(d ? d.toISOString() : null)}
          style={{ flex: 1 }}
        />
        {dueAt && (
          <Button size="small" type="text" onClick={() => setDueAt(null)}>
            Clear
          </Button>
        )}
      </div>
    </div>
  );

  const estimatePopoverContent = (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        {ESTIMATE_DAY_PRESETS.map((days) => {
          const isActive =
            estimatedHours !== null && hoursToDays(estimatedHours) === days;
          return (
            <Button
              key={days}
              size="small"
              type={isActive ? "primary" : "default"}
              onClick={() => setEstimatedHours(days * HOURS_PER_WORKDAY)}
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
          value={estimatedHours !== null ? hoursToDays(estimatedHours) : null}
          onChange={(val) =>
            setEstimatedHours(
              typeof val === "number" ? val * HOURS_PER_WORKDAY : null,
            )
          }
          style={{ width: 92 }}
        />
        <span style={{ fontSize: "var(--fs-meta)", color: "var(--text-3)" }}>
          days
        </span>
        {estimatedHours !== null && (
          <Button
            size="small"
            type="text"
            onClick={() => setEstimatedHours(null)}
          >
            Clear
          </Button>
        )}
      </div>
    </div>
  );

  const fieldsPopoverContent = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        minWidth: 150,
      }}
    >
      {fieldOptions.map((opt) => {
        const checked = visibleFields.includes(opt.key);
        return (
          <Checkbox
            key={opt.key}
            checked={checked}
            onChange={(e) => {
              if (!onChangeVisibleFields) return;
              const next = e.target.checked
                ? [...visibleFields, opt.key]
                : visibleFields.filter((k) => k !== opt.key);
              onChangeVisibleFields(next);
            }}
          >
            {opt.label}
          </Checkbox>
        );
      })}
    </div>
  );

  return (
    <div
      data-testid="inline-task-composer"
      style={{
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 8,
        padding: "6px 10px",
        borderRadius: 6,
        backgroundColor: "#141414",
        border: "1px solid rgba(255, 255, 255, 0.12)",
      }}
    >
      <StatusGlyph status={defaultStatus} size={16} />

      <Input
        ref={inputRef}
        size="small"
        variant="borderless"
        autoFocus
        disabled={submitting}
        placeholder={placeholder}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void handleSave();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
        style={{
          flex: 1,
          minWidth: 180,
          fontSize: "var(--fs-control)",
          color: "var(--text-1)",
          padding: "2px 0",
        }}
      />

      {visibleFields.map((fieldKey) => {
        if (fieldKey === "dates") {
          return (
            <Popover
              key="dates"
              trigger="click"
              placement="bottomRight"
              content={datesPopoverContent}
            >
              <button
                type="button"
                style={{
                  ...slotBtnBase,
                  ...(hasAnyDate
                    ? {
                        borderColor: "rgba(255, 239, 117, 0.35)",
                        color: "var(--accent-yellow)",
                      }
                    : {}),
                }}
              >
                <FIELD_ICONS.dates size={13} />
                <span>{dateSummary}</span>
              </button>
            </Popover>
          );
        }

        if (fieldKey === "priority") {
          return (
            <Dropdown
              key="priority"
              trigger={["click"]}
              menu={{
                items: PRIORITY_VALUES.map((p) => ({
                  key: p,
                  label: (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      {p === "none" ? (
                        <FIELD_ICONS.priority size={13} color="var(--text-5)" />
                      ) : (
                        <PriorityFlagIcon
                          size={13}
                          color={PRIORITY_FLAG_COLORS[p] ?? "#71717a"}
                        />
                      )}
                      <span>{formatPriorityLabel(p)}</span>
                    </span>
                  ),
                })),
                onClick: ({ key }) => setPriority(key),
              }}
            >
              <button type="button" style={slotBtnBase}>
                {priority === "none" ? (
                  <FIELD_ICONS.priority size={13} color="var(--text-5)" />
                ) : (
                  <PriorityFlagIcon
                    size={13}
                    color={PRIORITY_FLAG_COLORS[priority] ?? "#71717a"}
                  />
                )}
                <span>{formatPriorityLabel(priority)}</span>
              </button>
            </Dropdown>
          );
        }

        if (fieldKey === "estimate") {
          return (
            <Popover
              key="estimate"
              trigger="click"
              placement="bottomRight"
              content={estimatePopoverContent}
            >
              <button
                type="button"
                style={{
                  ...slotBtnBase,
                  ...(estimatedHours !== null
                    ? {
                        borderColor: "rgba(255, 239, 117, 0.35)",
                        color: "var(--accent-yellow)",
                      }
                    : {}),
                }}
              >
                <FIELD_ICONS.estimate size={13} />
                <span>
                  {estimatedHours !== null
                    ? formatHoursAsDays(estimatedHours)
                    : "Estimate"}
                </span>
              </button>
            </Popover>
          );
        }

        if (fieldKey === "taskType") {
          return (
            <Dropdown
              key="taskType"
              trigger={["click"]}
              menu={{
                items: taskTypeOptions.map((tt) => ({
                  key: tt,
                  label: formatSlotLabel(tt),
                })),
                onClick: ({ key }) => setTaskType(key),
              }}
            >
              <button type="button" style={slotBtnBase}>
                <FIELD_ICONS.subtype size={13} />
                <span>{formatSlotLabel(taskType)}</span>
              </button>
            </Dropdown>
          );
        }

        if (fieldKey === "taskKind") {
          const kindLabel =
            TASK_KIND_OPTIONS.find((k) => k.value === taskKind)?.label ??
            "Task";
          return (
            <Dropdown
              key="taskKind"
              trigger={["click"]}
              menu={{
                items: TASK_KIND_OPTIONS.map((k) => ({
                  key: k.value,
                  label: k.label,
                })),
                onClick: ({ key }) => setTaskKind(key as InlineTaskKind),
              }}
            >
              <button type="button" style={slotBtnBase}>
                <KIND_ICONS.task size={13} />
                <span>{kindLabel}</span>
              </button>
            </Dropdown>
          );
        }

        return null;
      })}

      {onChangeVisibleFields && (
        <Popover
          trigger="click"
          placement="bottomRight"
          content={fieldsPopoverContent}
        >
          <Tooltip title="Fields" placement="top">
            <button
              type="button"
              aria-label="Configure inline fields"
              className="realm-icon-btn"
              style={{ width: 26, height: 26 }}
            >
              <IconGear size={14} />
            </button>
          </Tooltip>
        </Popover>
      )}

      <Button size="small" onClick={onCancel} disabled={submitting}>
        Cancel
      </Button>
      <Button
        size="small"
        type="primary"
        loading={submitting}
        disabled={!title.trim()}
        onClick={() => void handleSave()}
      >
        Save ↵
      </Button>
    </div>
  );
}
