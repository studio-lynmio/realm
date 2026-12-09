import { Button, Popover, Space } from "antd";
import { type CSSProperties, useMemo, useState } from "react";
import type {
  Field,
  RuleGroupType,
  RuleGroupTypeAny,
} from "react-querybuilder";
import { IconFilter } from "../icons";
import { TaskFilterBuilder } from "./TaskFilterBuilder";

export interface TaskFilterPopoverProps {
  query: RuleGroupType;
  onQueryChange: (q: RuleGroupType) => void;
  fields?: readonly Field[] | undefined;
  participants?: ReadonlyArray<{ id: string; name: string }> | undefined;
  contexts?: ReadonlyArray<{ id: string; name: string }> | undefined;
  isModified?: boolean | undefined;
  onResetToPreset?: (() => void) | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
  triggerClassName?: string | undefined;
  style?: CSSProperties | undefined;
}

function countRulesInGroup(group: RuleGroupTypeAny): number {
  if (!group || !Array.isArray(group.rules)) {
    return 0;
  }
  let count = 0;
  for (const r of group.rules) {
    if (typeof r === "object" && r !== null && "rules" in r) {
      count += countRulesInGroup(r);
    } else if (typeof r === "object" && r !== null) {
      count += 1;
    }
  }
  return count;
}

export function TaskFilterPopover({
  query,
  onQueryChange,
  fields,
  participants,
  contexts,
  isModified = false,
  onResetToPreset,
  disabled = false,
  className,
  triggerClassName,
  style,
}: TaskFilterPopoverProps) {
  const [open, setOpen] = useState(false);

  const ruleCount = useMemo(() => countRulesInGroup(query), [query]);

  const pillLabel = useMemo(() => {
    return ruleCount > 0 ? `Filter · ${ruleCount}` : "Filter";
  }, [ruleCount]);

  const isHighlighted = isModified || ruleCount > 0;

  const content = (
    <div
      className={className}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: 580,
        minWidth: 320,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
          paddingBottom: 6,
        }}
      >
        <span
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: "var(--text-1, #f5f5f5)",
          }}
        >
          Task Filters {ruleCount > 0 && `(${ruleCount})`}
        </span>
        <Space size={6}>
          {ruleCount > 0 && (
            <Button
              size="small"
              type="text"
              onClick={() => onQueryChange({ combinator: "and", rules: [] })}
              style={{
                fontSize: 11,
                color: "var(--text-4, #9f9f9f)",
                height: 22,
                padding: "0 6px",
              }}
            >
              Clear all
            </Button>
          )}
          {onResetToPreset && (
            <Button
              size="small"
              type="text"
              onClick={() => {
                onResetToPreset();
              }}
              style={{
                fontSize: 11,
                color: "var(--text-3, #bebebe)",
                height: 22,
                padding: "0 6px",
              }}
            >
              Reset to Preset
            </Button>
          )}
        </Space>
      </div>

      <TaskFilterBuilder
        query={query}
        onQueryChange={onQueryChange}
        {...(fields !== undefined ? { fields } : {})}
        {...(participants !== undefined ? { participants } : {})}
        {...(contexts !== undefined ? { contexts } : {})}
        disabled={disabled}
      />
    </div>
  );

  return (
    <Popover
      trigger="click"
      open={open}
      onOpenChange={setOpen}
      content={content}
      placement="bottomLeft"
      arrow={false}
      overlayInnerStyle={{
        background: "#181818",
        border: "1px solid rgba(255, 255, 255, 0.12)",
        borderRadius: 8,
        boxShadow: "0 8px 24px rgba(0, 0, 0, 0.5)",
        padding: "10px 12px",
      }}
    >
      <button
        type="button"
        disabled={disabled}
        aria-label="Filter"
        className={`realm-control-pill${
          isHighlighted ? " realm-control-pill--active" : ""
        }${triggerClassName ? ` ${triggerClassName}` : ""}`}
        style={style}
      >
        <IconFilter size={14} />
        <span>{pillLabel}</span>
      </button>
    </Popover>
  );
}
