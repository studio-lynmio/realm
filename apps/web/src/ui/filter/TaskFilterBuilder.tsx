import { Button, DatePicker, Input, Segmented, Select, Space } from "antd";
import dayjs from "dayjs";
import { type CSSProperties, createContext, useContext, useMemo } from "react";
import {
  type ActionProps,
  type CombinatorSelectorProps,
  type ControlElementsProp,
  type Field,
  type FieldSelectorProps,
  type FullField,
  type OperatorSelectorProps,
  QueryBuilder,
  type RuleGroupType,
  type ValueEditorProps,
} from "react-querybuilder";
import "react-querybuilder/dist/query-builder-layout.css";
import { IconAdd, IconClose, IconTrash } from "../icons";
import { StatusGlyph } from "../status-glyph";
import { STATUS_LABELS } from "../theme";

export interface TaskFilterBuilderProps {
  query: RuleGroupType;
  onQueryChange: (q: RuleGroupType) => void;
  fields?: readonly Field[] | undefined;
  participants?: ReadonlyArray<{ id: string; name: string }> | undefined;
  contexts?: ReadonlyArray<{ id: string; name: string }> | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
}

export const DEFAULT_TASK_FILTER_FIELDS: readonly Field[] = [
  {
    name: "availability",
    label: "Availability",
    operators: [{ name: "=", label: "=" }],
  },
  {
    name: "dependency",
    label: "Dependency",
    operators: [
      { name: "=", label: "=" },
      { name: "!=", label: "!=" },
      { name: "in", label: "in" },
      { name: "notIn", label: "not in" },
    ],
  },
  {
    name: "lifecyclePhase",
    label: "Lifecycle Phase",
    operators: [
      { name: "=", label: "=" },
      { name: "!=", label: "!=" },
      { name: "in", label: "in" },
      { name: "notIn", label: "not in" },
    ],
  },
  {
    name: "status",
    label: "Status",
    operators: [
      { name: "=", label: "=" },
      { name: "!=", label: "!=" },
      { name: "in", label: "in" },
      { name: "notIn", label: "not in" },
    ],
  },
  {
    name: "actualOwner",
    label: "Actual Owner",
    operators: [
      { name: "=", label: "=" },
      { name: "!=", label: "!=" },
      { name: "null", label: "is empty" },
      { name: "notNull", label: "is not empty" },
    ],
  },
  {
    name: "priority",
    label: "Priority",
    operators: [
      { name: "=", label: "=" },
      { name: "!=", label: "!=" },
      { name: "in", label: "in" },
      { name: "notIn", label: "not in" },
    ],
  },
  {
    name: "hasTaskType",
    label: "Task Type",
    operators: [
      { name: "=", label: "=" },
      { name: "!=", label: "!=" },
      { name: "in", label: "in" },
    ],
  },
  {
    name: "hasTaskFunctionalClass",
    label: "Functional Class",
    operators: [
      { name: "=", label: "=" },
      { name: "!=", label: "!=" },
      { name: "in", label: "in" },
      { name: "notIn", label: "not in" },
    ],
  },
  {
    name: "hasServiceTaskImplementation",
    label: "Implementation",
    operators: [
      { name: "=", label: "=" },
      { name: "!=", label: "!=" },
      { name: "in", label: "in" },
      { name: "notIn", label: "not in" },
      { name: "null", label: "is empty" },
      { name: "notNull", label: "is not empty" },
    ],
  },
  {
    name: "contextId",
    label: "Context",
    operators: [
      { name: "=", label: "=" },
      { name: "!=", label: "!=" },
      { name: "in", label: "in" },
      { name: "null", label: "is empty" },
      { name: "notNull", label: "is not empty" },
    ],
  },
  {
    name: "deferUntil",
    label: "Defer Until",
    operators: [
      { name: "<", label: "< (before)" },
      { name: "<=", label: "<= (on or before)" },
      { name: ">", label: "> (after)" },
      { name: ">=", label: ">= (on or after)" },
      { name: "null", label: "is empty" },
      { name: "notNull", label: "is not empty" },
    ],
  },
  {
    name: "dueAt",
    label: "Due Date",
    operators: [
      { name: "<", label: "< (before)" },
      { name: "<=", label: "<= (on or before)" },
      { name: ">", label: "> (after)" },
      { name: ">=", label: ">= (on or after)" },
      { name: "null", label: "is empty" },
      { name: "notNull", label: "is not empty" },
    ],
  },
  {
    name: "suspendUntil",
    label: "Suspend Until",
    operators: [
      { name: "<", label: "< (before)" },
      { name: "<=", label: "<= (on or before)" },
      { name: ">", label: "> (after)" },
      { name: ">=", label: ">= (on or after)" },
      { name: "null", label: "is empty" },
      { name: "notNull", label: "is not empty" },
    ],
  },
  {
    name: "isSkipable",
    label: "Skipable",
    operators: [{ name: "=", label: "=" }],
  },
  {
    name: "archived",
    label: "Archived",
    operators: [{ name: "=", label: "=" }],
  },
  {
    name: "hasFault",
    label: "Has Fault",
    operators: [{ name: "=", label: "=" }],
  },
];

interface TaskFilterBuildContextValue {
  participants: ReadonlyArray<{ id: string; name: string }>;
  contexts: ReadonlyArray<{ id: string; name: string }>;
  disabled: boolean;
}

const TaskFilterBuildContext = createContext<TaskFilterBuildContextValue>({
  participants: [],
  contexts: [],
  disabled: false,
});

function FieldSelector({
  options,
  value,
  handleOnChange,
  disabled: fieldDisabled,
}: FieldSelectorProps) {
  const { disabled: rootDisabled } = useContext(TaskFilterBuildContext);
  const selectOptions = options.map((opt) => {
    if ("options" in opt && Array.isArray(opt.options)) {
      return {
        label: opt.label,
        options: opt.options.map((sub) => ({
          value: "name" in sub ? sub.name : String(sub.value),
          label: sub.label,
        })),
      };
    }
    const val =
      "name" in opt ? opt.name : "value" in opt ? String(opt.value) : "";
    return {
      value: val,
      label: opt.label,
    };
  });

  return (
    <Select
      size="small"
      disabled={Boolean(fieldDisabled || rootDisabled)}
      value={value ?? null}
      onChange={handleOnChange}
      options={selectOptions}
      style={{ minWidth: 120 }}
      popupMatchSelectWidth={false}
    />
  );
}

function OperatorSelector({
  options,
  value,
  handleOnChange,
  disabled: opDisabled,
}: OperatorSelectorProps) {
  const { disabled: rootDisabled } = useContext(TaskFilterBuildContext);
  const selectOptions = options.map((opt) => {
    if ("options" in opt && Array.isArray(opt.options)) {
      return {
        label: opt.label,
        options: opt.options.map((sub) => ({
          value: "name" in sub ? sub.name : String(sub.value),
          label: sub.label,
        })),
      };
    }
    const val =
      "name" in opt ? opt.name : "value" in opt ? String(opt.value) : "";
    return {
      value: val,
      label: opt.label,
    };
  });

  return (
    <Select
      size="small"
      disabled={Boolean(opDisabled || rootDisabled)}
      value={value ?? null}
      onChange={handleOnChange}
      options={selectOptions}
      style={{ minWidth: 80 }}
      popupMatchSelectWidth={false}
    />
  );
}

function CombinatorSelector({
  value,
  handleOnChange,
  disabled: combDisabled,
}: CombinatorSelectorProps) {
  const { disabled: rootDisabled } = useContext(TaskFilterBuildContext);
  return (
    <Segmented
      size="small"
      disabled={Boolean(combDisabled || rootDisabled)}
      value={value}
      onChange={handleOnChange}
      options={[
        { label: "AND", value: "and" },
        { label: "OR", value: "or" },
      ]}
      style={{
        background: "rgba(255, 255, 255, 0.06)",
        border: "1px solid rgba(255, 255, 255, 0.1)",
      }}
    />
  );
}

function AddRuleAction({
  handleOnClick,
  disabled: actionDisabled,
}: ActionProps) {
  const { disabled: rootDisabled } = useContext(TaskFilterBuildContext);
  return (
    <Button
      size="small"
      type="text"
      disabled={Boolean(actionDisabled || rootDisabled)}
      icon={<IconAdd size={12} />}
      onClick={(e) => handleOnClick(e)}
      style={{
        fontSize: 12,
        color: "var(--text-3, #bebebe)",
        height: 24,
        padding: "0 6px",
      }}
    >
      Rule
    </Button>
  );
}

function AddGroupAction({
  handleOnClick,
  disabled: actionDisabled,
}: ActionProps) {
  const { disabled: rootDisabled } = useContext(TaskFilterBuildContext);
  return (
    <Button
      size="small"
      type="text"
      disabled={Boolean(actionDisabled || rootDisabled)}
      icon={<IconAdd size={12} />}
      onClick={(e) => handleOnClick(e)}
      style={{
        fontSize: 12,
        color: "var(--text-3, #bebebe)",
        height: 24,
        padding: "0 6px",
      }}
    >
      Group
    </Button>
  );
}

function RemoveRuleAction({
  handleOnClick,
  disabled: actionDisabled,
}: ActionProps) {
  const { disabled: rootDisabled } = useContext(TaskFilterBuildContext);
  return (
    <Button
      size="small"
      type="text"
      danger
      disabled={Boolean(actionDisabled || rootDisabled)}
      icon={<IconClose size={12} />}
      onClick={(e) => handleOnClick(e)}
      aria-label="Remove rule"
      style={{
        width: 22,
        height: 22,
        padding: 0,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--text-4, #9f9f9f)",
      }}
    />
  );
}

function RemoveGroupAction({
  handleOnClick,
  disabled: actionDisabled,
}: ActionProps) {
  const { disabled: rootDisabled } = useContext(TaskFilterBuildContext);
  return (
    <Button
      size="small"
      type="text"
      danger
      disabled={Boolean(actionDisabled || rootDisabled)}
      icon={<IconTrash size={12} />}
      onClick={(e) => handleOnClick(e)}
      aria-label="Remove group"
      style={{
        width: 22,
        height: 22,
        padding: 0,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--text-4, #9f9f9f)",
      }}
    />
  );
}

function ValueEditor(props: ValueEditorProps) {
  const {
    field,
    operator,
    value,
    handleOnChange,
    disabled: editorDisabled,
  } = props;
  const {
    participants,
    contexts,
    disabled: rootDisabled,
  } = useContext(TaskFilterBuildContext);
  const isDisabled = Boolean(editorDisabled || rootDisabled);

  if (operator === "null" || operator === "notNull") {
    return null;
  }

  // 1. Status field: <Select mode="multiple" /> with <OptGroup> headings and status glyph badges
  if (field === "status") {
    const rawVal = Array.isArray(value)
      ? value
      : typeof value === "string" && value.length > 0
        ? value.split(",").map((s) => s.trim())
        : [];

    return (
      <Select
        size="small"
        mode="multiple"
        disabled={isDisabled}
        value={rawVal}
        onChange={(val) => handleOnChange(val)}
        placeholder="Select status..."
        style={{ minWidth: 180, maxWidth: 300 }}
        popupMatchSelectWidth={false}
      >
        <Select.OptGroup label="Initial">
          <Select.Option value="created">
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <StatusGlyph status="created" size={12} />
              <span>{STATUS_LABELS.created ?? "Created"}</span>
            </span>
          </Select.Option>
        </Select.OptGroup>
        <Select.OptGroup label="Active">
          {(["ready", "reserved", "in_progress"] as const).map((st) => (
            <Select.Option key={st} value={st}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <StatusGlyph status={st} size={12} />
                <span>{STATUS_LABELS[st] ?? st}</span>
              </span>
            </Select.Option>
          ))}
        </Select.OptGroup>
        <Select.OptGroup label="Suspended">
          {(
            [
              "suspended_ready",
              "suspended_reserved",
              "suspended_in_progress",
            ] as const
          ).map((st) => (
            <Select.Option key={st} value={st}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <StatusGlyph status={st} size={12} />
                <span>{STATUS_LABELS[st] ?? st}</span>
              </span>
            </Select.Option>
          ))}
        </Select.OptGroup>
        <Select.OptGroup label="Final">
          {(
            ["completed", "failed", "error", "exited", "obsolete"] as const
          ).map((st) => (
            <Select.Option key={st} value={st}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <StatusGlyph status={st} size={12} />
                <span>{STATUS_LABELS[st] ?? st}</span>
              </span>
            </Select.Option>
          ))}
        </Select.OptGroup>
      </Select>
    );
  }

  // 2. Actual Owner: "Me (Current Actor)" ($me) plus participants
  if (field === "actualOwner") {
    const ownerOptions = [
      { value: "$me", label: "Me (Current Actor)" },
      ...participants.map((p) => ({ value: p.id, label: p.name })),
    ];

    return (
      <Select
        size="small"
        disabled={isDisabled}
        value={value ?? null}
        onChange={handleOnChange}
        options={ownerOptions}
        placeholder="Select owner..."
        style={{ minWidth: 150 }}
        popupMatchSelectWidth={false}
      />
    );
  }

  // 3. Date fields (deferUntil, dueAt, suspendUntil): DatePicker or relative date select (today, overdue, next_48h, next_7d)
  if (field === "deferUntil" || field === "dueAt" || field === "suspendUntil") {
    const isRelative =
      value === "today" ||
      value === "overdue" ||
      value === "next_48h" ||
      value === "next_7d";
    const dateValue = !isRelative && value ? dayjs(value) : null;

    return (
      <Space size={4}>
        <Select
          size="small"
          disabled={isDisabled}
          value={isRelative ? value : dateValue?.isValid() ? "custom" : null}
          onChange={(val) => {
            if (val === "custom") {
              handleOnChange(dayjs().format("YYYY-MM-DD"));
            } else {
              handleOnChange(val);
            }
          }}
          placeholder="Date..."
          options={[
            { value: "today", label: "Today" },
            { value: "overdue", label: "Overdue" },
            { value: "next_48h", label: "Next 48h" },
            { value: "next_7d", label: "Next 7 days" },
            { value: "custom", label: "Specific date..." },
          ]}
          style={{ width: 120 }}
        />
        {!isRelative && (value || dateValue) && (
          <DatePicker
            size="small"
            disabled={isDisabled}
            value={dateValue?.isValid() ? dateValue : null}
            onChange={(d) => {
              handleOnChange(d ? d.toISOString() : "");
            }}
            style={{ width: 125 }}
          />
        )}
      </Space>
    );
  }

  // 4. Lifecycle Phase field (accept legacy stateGroup)
  if (field === "lifecyclePhase" || field === "stateGroup") {
    const isMulti = operator === "in" || operator === "notIn";
    const rawVal = isMulti
      ? Array.isArray(value)
        ? value
        : typeof value === "string" && value
          ? value.split(",")
          : []
      : (value ?? null);

    const options = [
      { value: "initial", label: "Initial" },
      { value: "active", label: "Active" },
      { value: "suspended", label: "Suspended" },
      { value: "final", label: "Final" },
    ];

    return (
      <Select
        size="small"
        {...(isMulti ? { mode: "multiple" as const } : {})}
        disabled={isDisabled}
        value={rawVal}
        onChange={handleOnChange}
        placeholder="Select state group..."
        options={options}
        style={{ minWidth: 130 }}
        popupMatchSelectWidth={false}
      />
    );
  }

  // Dependency field
  if (field === "dependency") {
    const isMulti = operator === "in" || operator === "notIn";
    const rawVal = isMulti
      ? Array.isArray(value)
        ? value
        : typeof value === "string" && value
          ? value.split(",")
          : []
      : (value ?? null);

    const options = [
      { value: "blocked", label: "Blocked" },
      { value: "blocking", label: "Blocking" },
      { value: "none", label: "None" },
    ];

    return (
      <Select
        size="small"
        {...(isMulti ? { mode: "multiple" as const } : {})}
        disabled={isDisabled}
        value={rawVal}
        onChange={handleOnChange}
        placeholder="Select dependency..."
        options={options}
        style={{ minWidth: 130 }}
        popupMatchSelectWidth={false}
      />
    );
  }

  // 5. Context field
  if (field === "contextId") {
    const isMulti = operator === "in" || operator === "notIn";
    const rawVal = isMulti
      ? Array.isArray(value)
        ? value
        : typeof value === "string" && value
          ? value.split(",")
          : []
      : (value ?? null);

    return (
      <Select
        size="small"
        {...(isMulti ? { mode: "multiple" as const } : {})}
        disabled={isDisabled}
        value={rawVal}
        onChange={handleOnChange}
        placeholder="Select context..."
        options={contexts.map((c) => ({ value: c.id, label: c.name }))}
        style={{ minWidth: 140 }}
        popupMatchSelectWidth={false}
      />
    );
  }

  // 6. Priority field
  if (field === "priority") {
    const isMulti = operator === "in" || operator === "notIn";
    const rawVal = isMulti
      ? Array.isArray(value)
        ? value
        : typeof value === "string" && value
          ? value.split(",")
          : []
      : (value ?? null);

    return (
      <Select
        size="small"
        {...(isMulti ? { mode: "multiple" as const } : {})}
        disabled={isDisabled}
        value={rawVal}
        onChange={handleOnChange}
        placeholder="Select priority..."
        options={[
          { value: "urgent", label: "Urgent" },
          { value: "high", label: "High" },
          { value: "medium", label: "Medium" },
          { value: "low", label: "Low" },
          { value: "none", label: "None" },
        ]}
        style={{ minWidth: 120 }}
        popupMatchSelectWidth={false}
      />
    );
  }

  // 7. Availability field
  if (field === "availability") {
    return (
      <Select
        size="small"
        disabled={isDisabled}
        value={value ?? null}
        onChange={handleOnChange}
        placeholder="Select availability..."
        options={[
          { value: "available", label: "Available" },
          { value: "remaining", label: "Remaining" },
        ]}
        style={{ minWidth: 120 }}
      />
    );
  }

  // 8. Boolean fields
  if (field === "isSkipable" || field === "archived" || field === "hasFault") {
    return (
      <Select
        size="small"
        disabled={isDisabled}
        value={value !== undefined ? String(value) : null}
        onChange={(v) => handleOnChange(v === "true")}
        options={[
          { value: "true", label: "true" },
          { value: "false", label: "false" },
        ]}
        style={{ minWidth: 90 }}
      />
    );
  }

  // Fallback text input
  return (
    <Input
      size="small"
      disabled={isDisabled}
      value={value ?? ""}
      onChange={(e) => handleOnChange(e.target.value)}
      placeholder="Value..."
      style={{ minWidth: 120 }}
    />
  );
}

const CONTROL_ELEMENTS: ControlElementsProp<FullField, string> = {
  fieldSelector: FieldSelector,
  operatorSelector: OperatorSelector,
  combinatorSelector: CombinatorSelector,
  valueEditor: ValueEditor,
  addRuleAction: AddRuleAction,
  addGroupAction: AddGroupAction,
  removeRuleAction: RemoveRuleAction,
  removeGroupAction: RemoveGroupAction,
};

export function TaskFilterBuilder({
  query,
  onQueryChange,
  fields = DEFAULT_TASK_FILTER_FIELDS,
  participants = [],
  contexts = [],
  disabled = false,
  className,
  style,
}: TaskFilterBuilderProps) {
  const contextValue = useMemo<TaskFilterBuildContextValue>(
    () => ({ participants, contexts, disabled }),
    [participants, contexts, disabled],
  );

  return (
    <TaskFilterBuildContext.Provider value={contextValue}>
      <div
        className={`realm-filter-builder ${className ?? ""}`}
        style={{
          background: "#181818",
          borderRadius: 6,
          padding: 8,
          color: "var(--text-1, #f5f5f5)",
          ...style,
        }}
      >
        <style>{`
          .realm-filter-builder .ruleGroup {
            background: rgba(255, 255, 255, 0.02);
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 6px;
            padding: 8px;
            display: flex;
            flex-direction: column;
            gap: 8px;
          }
          .realm-filter-builder .ruleGroup-header {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
          }
          .realm-filter-builder .ruleGroup-body {
            display: flex;
            flex-direction: column;
            gap: 6px;
          }
          .realm-filter-builder .rule {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
            background: rgba(255, 255, 255, 0.02);
            border: 1px solid rgba(255, 255, 255, 0.06);
            border-radius: 4px;
            padding: 4px 8px;
          }
        `}</style>
        <QueryBuilder
          fields={fields as Field[]}
          query={query}
          onQueryChange={onQueryChange}
          controlElements={CONTROL_ELEMENTS}
          showNotToggle={false}
          disabled={disabled}
        />
      </div>
    </TaskFilterBuildContext.Provider>
  );
}
