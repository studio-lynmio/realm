import {
  Calendar,
  type CalendarEvent,
  type CalendarInstanceApi,
} from "@svar-ui/react-calendar";
import "@svar-ui/react-calendar/style.css";
import { Button, DatePicker, Input, Popover, Select, Tag } from "antd";
import dayjs from "dayjs";
import { useCallback, useMemo, useRef, useState } from "react";
import { FIELD_ICONS, IconClose } from "./icons";
import { SvarThemeBridge } from "./SvarThemeBridge";

export interface CalendarScheduleItem {
  id: string;
  text: string;
  start: Date;
  end: Date;
  type?: string;
  allDay?: boolean;
  overdue?: boolean;
}

export interface CalendarScheduleOverrideItem {
  id: string;
  start: string;
  end: string;
  kind: "off" | "work";
  label?: string;
}

export interface CalendarViewProps {
  items: readonly CalendarScheduleItem[];
  initialDate?: Date;
  resetKey?: string | number;
  overrides?: readonly CalendarScheduleOverrideItem[];
  onAddOverride?: (override: Omit<CalendarScheduleOverrideItem, "id">) => void;
  onRemoveOverride?: (id: string) => void;
  onSelectItem?: (id: string) => void;
  onRescheduleItem?: (id: string, start: Date, end: Date) => void;
}

const LEGEND_ITEMS: ReadonlyArray<{ label: string; color: string }> = [
  { label: "Actual", color: "#2563eb" },
  { label: "Ongoing", color: "#3b82f6" },
  { label: "Forecast", color: "#ffef75" },
  { label: "Due", color: "#ef4444" },
  { label: "Defer", color: "#6366f1" },
  { label: "Time Off", color: "#52525b" },
];

export function CalendarView({
  items,
  initialDate,
  resetKey,
  overrides = [],
  onAddOverride,
  onRemoveOverride,
  onSelectItem,
  onRescheduleItem,
}: CalendarViewProps) {
  const [ovKind, setOvKind] = useState<"off" | "work">("off");
  const [ovStart, setOvStart] = useState<string | null>(null);
  const [ovEnd, setOvEnd] = useState<string | null>(null);
  const [ovLabel, setOvLabel] = useState("");

  const onSelectItemRef = useRef(onSelectItem);
  onSelectItemRef.current = onSelectItem;

  const onRescheduleItemRef = useRef(onRescheduleItem);
  onRescheduleItemRef.current = onRescheduleItem;

  const overdueMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const item of items) {
      if (item.overdue) {
        map.set(item.id, true);
      }
    }
    return map;
  }, [items]);

  const events = useMemo<CalendarEvent[]>(
    () =>
      items.map((item) => ({
        id: item.id,
        text: item.text,
        start: item.start,
        end: item.end,
        type: item.type ?? "forecast_planned",
        ...(item.allDay ? { allDay: true } : {}),
      })),
    [items],
  );

  const anchorDate = useMemo(() => {
    if (initialDate) {
      return initialDate;
    }
    return items[0]?.start ?? new Date();
  }, [initialDate, items]);

  const eventCss = useCallback(
    (ctx: { event: CalendarEvent }): string => {
      const ev = ctx.event;
      const kind = ev.type ?? "";
      switch (kind) {
        case "actual_interval":
          return "realm-cal-actual";
        case "active_ongoing":
          return "realm-cal-ongoing";
        case "forecast_planned":
          return "realm-cal-forecast";
        case "due_marker":
          return overdueMap.get(String(ev.id))
            ? "realm-cal-due-overdue"
            : "realm-cal-due";
        case "defer_marker":
          return "realm-cal-defer";
        case "time_off":
          return "realm-cal-timeoff";
        default:
          return "";
      }
    },
    [overdueMap],
  );

  const handleInit = useCallback((api: CalendarInstanceApi) => {
    api.on("select-event", (rawEv: unknown) => {
      if (
        onSelectItemRef.current &&
        rawEv !== null &&
        typeof rawEv === "object" &&
        "id" in rawEv &&
        rawEv.id != null
      ) {
        onSelectItemRef.current(String(rawEv.id));
      }
    });

    const handleDateChange = (rawEv: unknown) => {
      if (
        !onRescheduleItemRef.current ||
        rawEv === null ||
        (typeof rawEv === "object") === false ||
        !("id" in rawEv) ||
        rawEv.id == null
      ) {
        return;
      }
      const ev = rawEv as {
        id: string | number;
        event?: Partial<CalendarEvent>;
      };
      const current = api.getEvent(ev.id);
      const nextStart = ev.event?.start ?? current?.start;
      const nextEnd = ev.event?.end ?? current?.end;
      if (nextStart instanceof Date && nextEnd instanceof Date) {
        onRescheduleItemRef.current(String(ev.id), nextStart, nextEnd);
      }
    };

    api.on("move-event", handleDateChange);
    api.on("update-event", handleDateChange);
  }, []);

  const overridesPopoverContent = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        minWidth: 320,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Select<"off" | "work">
          size="small"
          value={ovKind}
          onChange={setOvKind}
          options={[
            { label: "Time Off (off)", value: "off" },
            { label: "Extra Work (work)", value: "work" },
          ]}
          style={{ width: 145 }}
        />
        <Input
          size="small"
          placeholder="Label (e.g. Holiday)"
          value={ovLabel}
          onChange={(e) => setOvLabel(e.target.value)}
          style={{ flex: 1 }}
        />
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <DatePicker
          size="small"
          showTime={{ format: "HH:mm" }}
          needConfirm={false}
          placeholder="Start"
          value={ovStart ? dayjs(ovStart) : null}
          onChange={(d) => setOvStart(d ? d.toISOString() : null)}
          style={{ flex: 1 }}
        />
        <DatePicker
          size="small"
          showTime={{ format: "HH:mm" }}
          needConfirm={false}
          placeholder="End"
          value={ovEnd ? dayjs(ovEnd) : null}
          onChange={(d) => setOvEnd(d ? d.toISOString() : null)}
          style={{ flex: 1 }}
        />
      </div>

      <Button
        size="small"
        type="primary"
        disabled={!ovStart || !ovEnd || !onAddOverride}
        onClick={() => {
          if (!ovStart || !ovEnd || !onAddOverride) return;
          const trimmedLabel = ovLabel.trim();
          onAddOverride({
            start: ovStart,
            end: ovEnd,
            kind: ovKind,
            ...(trimmedLabel ? { label: trimmedLabel } : {}),
          });
          setOvStart(null);
          setOvEnd(null);
          setOvLabel("");
        }}
      >
        Add Override
      </Button>

      {overrides.length > 0 && (
        <div
          style={{
            borderTop: "1px solid rgba(255, 255, 255, 0.08)",
            paddingTop: 8,
            display: "flex",
            flexDirection: "column",
            gap: 6,
            maxHeight: 180,
            overflowY: "auto",
          }}
        >
          {overrides.map((ov) => (
            <div
              key={ov.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                fontSize: "var(--fs-meta)",
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <Tag
                  color={ov.kind === "off" ? "default" : "gold"}
                  style={{ marginRight: 6 }}
                >
                  {ov.kind}
                </Tag>
                <span style={{ color: "var(--text-2)" }}>
                  {ov.label ||
                    `${dayjs(ov.start).format("MMM D HH:mm")} → ${dayjs(ov.end).format("MMM D HH:mm")}`}
                </span>
              </div>
              {onRemoveOverride && (
                <button
                  type="button"
                  aria-label={`Remove ${ov.label || ov.id}`}
                  className="realm-icon-btn"
                  style={{ width: 22, height: 22 }}
                  onClick={() => onRemoveOverride(ov.id)}
                >
                  <IconClose size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <SvarThemeBridge data-testid="svar-calendar-view">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          {LEGEND_ITEMS.map((item) => (
            <span
              key={item.label}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: "var(--fs-meta)",
                color: "var(--text-3)",
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  backgroundColor: item.color,
                  display: "inline-block",
                }}
              />
              <span>{item.label}</span>
            </span>
          ))}
        </div>

        {onAddOverride && (
          <Popover
            trigger="click"
            placement="bottomRight"
            content={overridesPopoverContent}
          >
            <Button size="small" icon={<FIELD_ICONS.dates size={13} />}>
              Schedule & Time Off
              {overrides.length > 0 ? ` (${overrides.length})` : ""}
            </Button>
          </Popover>
        )}
      </div>

      <div
        style={{ width: "100%", height: "calc(100vh - 280px)", minHeight: 540 }}
      >
        <Calendar
          key={resetKey}
          events={events}
          eventCss={eventCss}
          view="month"
          views={["month", "week", "day"]}
          date={anchorDate}
          init={handleInit}
        />
      </div>
    </SvarThemeBridge>
  );
}
