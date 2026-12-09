import {
  Button,
  Checkbox,
  Dropdown,
  Input,
  type InputRef,
  Popover,
  Tooltip,
} from "antd";
import { useMemo, useRef, useState } from "react";
import { FIELD_ICONS, IconGear, KIND_ICONS, PriorityFlagIcon } from "./icons";
import { type SchedulePatch, SchedulePopover } from "./SchedulePopover";
import { StatusGlyph } from "./status-glyph";
import { getTaskStructuralIcon } from "./TaskStructuralMarker";
import {
  formatHoursAsDays,
  formatPriorityLabel,
  PRIORITY_FLAG_COLORS,
} from "./theme";

export type InlineTaskKind =
  | "abstract_task"
  | "task"
  | "user_task"
  | "manual_task"
  | "service_task"
  | "script_task"
  | "business_rule_task"
  | "send_task"
  | "receive_task"
  | "milestone";

export interface InlineTaskDraft {
  title: string;
  priority: string;
  deferUntil: string | null;
  plannedAt: string | null;
  dueAt: string | null;
  estimatedHours: number | null;
  taskType: string;
  taskKind: InlineTaskKind;
  taskStructuralClass?: InlineTaskKind;
  contextId?: string | null | undefined;
}

export interface InlineTaskComposerProps {
  defaultStatus?: string | undefined;
  visibleFields: readonly string[];
  fieldOptions: ReadonlyArray<{ key: string; label: string }>;
  onChangeVisibleFields?: ((keys: string[]) => void) | undefined;
  taskTypeOptions?: readonly string[] | undefined;
  defaultTaskType?: string | undefined;
  defaultPriority?: string | undefined;
  defaultContextId?: string | null | undefined;
  contextOptions?: ReadonlyArray<{ id: string; label: string }> | undefined;
  placeholder?: string | undefined;
  keepOpenOnSubmit?: boolean | undefined;
  monochrome?: boolean | undefined;
  onSubmit: (draft: InlineTaskDraft) => Promise<void> | void;
  onCancel: () => void;
}

const PRIORITY_VALUES = ["urgent", "high", "medium", "low", "none"] as const;

export const TASK_STRUCTURAL_OPTIONS: ReadonlyArray<{
  value: InlineTaskKind;
  label: string;
}> = [
  { value: "abstract_task", label: "Abstract Task" },
  { value: "user_task", label: "User Task" },
  { value: "manual_task", label: "Manual Task" },
  { value: "service_task", label: "Service Task" },
  { value: "script_task", label: "Script Task" },
  { value: "business_rule_task", label: "Business Rule Task" },
  { value: "send_task", label: "Send Task" },
  { value: "receive_task", label: "Receive Task" },
  { value: "milestone", label: "Milestone" },
];

export const TASK_KIND_OPTIONS = TASK_STRUCTURAL_OPTIONS;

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
  defaultStatus = "created",
  visibleFields,
  fieldOptions,
  onChangeVisibleFields,
  taskTypeOptions = ["animation", "modeling", "rigging", "fx", "lighting"],
  defaultTaskType = "animation",
  defaultPriority = "none",
  defaultContextId = null,
  contextOptions,
  placeholder = "Task name... (Enter to save, Esc to cancel)",
  keepOpenOnSubmit = false,
  monochrome = false,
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
  const [contextId, setContextId] = useState<string | null>(
    defaultContextId ?? null,
  );
  const [taskType, setTaskType] = useState(defaultTaskType);
  const [taskKind, setTaskKind] = useState<InlineTaskKind>("abstract_task");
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
        taskStructuralClass: taskKind,
        contextId,
      });
      if (keepOpenOnSubmit) {
        setTitle("");
        setDeferUntil(null);
        setPlannedAt(null);
        setDueAt(null);
        setEstimatedHours(null);
        setContextId(defaultContextId ?? null);
        setTimeout(() => {
          inputRef.current?.focus();
        }, 0);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const hasAnyDate = Boolean(deferUntil || plannedAt || dueAt);
  const hasEstimate = estimatedHours !== null;
  const estimateStr = hasEstimate ? formatHoursAsDays(estimatedHours) : null;
  const baseDateStr = plannedAt
    ? `Plan · ${plannedAt.slice(5, 10)}`
    : dueAt
      ? `Due · ${dueAt.slice(5, 10)}`
      : deferUntil
        ? `Defer · ${deferUntil.slice(5, 10)}`
        : null;

  const dateSummary =
    baseDateStr && estimateStr
      ? `${baseDateStr} · ${estimateStr}`
      : (baseDateStr ?? estimateStr ?? "Dates");

  const scheduleValue = useMemo(
    () => ({
      deferUntil,
      plannedAt,
      dueAt,
      estimatedHours,
    }),
    [deferUntil, plannedAt, dueAt, estimatedHours],
  );

  const handleScheduleChange = (patch: SchedulePatch) => {
    if ("deferUntil" in patch) setDeferUntil(patch.deferUntil ?? null);
    if ("plannedAt" in patch) setPlannedAt(patch.plannedAt ?? null);
    if ("dueAt" in patch) setDueAt(patch.dueAt ?? null);
    if ("estimatedHours" in patch)
      setEstimatedHours(patch.estimatedHours ?? null);
  };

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
      <StatusGlyph status={defaultStatus} size={16} monochrome={monochrome} />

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
            <SchedulePopover
              key="dates"
              placement="bottomRight"
              value={scheduleValue}
              onChange={handleScheduleChange}
            >
              <button
                type="button"
                style={{
                  ...slotBtnBase,
                  ...(hasAnyDate || hasEstimate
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
            </SchedulePopover>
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

        if (fieldKey === "context") {
          const selectedContextLabel =
            contextOptions?.find((c) => c.id === contextId)?.label ?? null;
          return (
            <Dropdown
              key="context"
              trigger={["click"]}
              menu={{
                selectedKeys: contextId ? [contextId] : ["__no_context__"],
                items: [
                  {
                    key: "__no_context__",
                    label: "No Context",
                  },
                  { type: "divider" as const },
                  ...(contextOptions ?? []).map((c) => ({
                    key: c.id,
                    label: c.label,
                  })),
                ],
                onClick: ({ key }) => {
                  setContextId(key === "__no_context__" ? null : key);
                },
              }}
            >
              <button
                type="button"
                style={{
                  ...slotBtnBase,
                  ...(contextId
                    ? {
                        borderColor: "rgba(255, 239, 117, 0.35)",
                        color: "var(--accent-yellow)",
                      }
                    : {}),
                }}
              >
                <FIELD_ICONS.context size={13} />
                <span>{selectedContextLabel ?? "Context"}</span>
              </button>
            </Dropdown>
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

        if (fieldKey === "taskKind" || fieldKey === "taskStructuralClass") {
          const defaultOpt = TASK_STRUCTURAL_OPTIONS[0] ?? {
            value: "abstract_task" as InlineTaskKind,
            label: "Abstract Task",
          };
          const kindOpt =
            TASK_STRUCTURAL_OPTIONS.find(
              (k) =>
                k.value === taskKind ||
                (taskKind === "task" && k.value === "abstract_task"),
            ) ?? defaultOpt;
          const kindLabel = kindOpt.label;
          const icon = getTaskStructuralIcon(kindOpt.value, 13) ?? (
            <KIND_ICONS.task size={13} />
          );
          return (
            <Dropdown
              key={fieldKey}
              trigger={["click"]}
              menu={{
                items: TASK_STRUCTURAL_OPTIONS.map((k) => ({
                  key: k.value,
                  label: k.label,
                  icon: getTaskStructuralIcon(k.value, 13) ?? (
                    <KIND_ICONS.task size={13} />
                  ),
                })),
                onClick: ({ key }) => setTaskKind(key as InlineTaskKind),
              }}
            >
              <button type="button" style={slotBtnBase}>
                {icon}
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
