import {
  Calendar,
  type CalendarEvent,
  type CalendarInstanceApi,
} from "@svar-ui/react-calendar";
import "@svar-ui/react-calendar/style.css";
import { useCallback, useMemo, useRef } from "react";
import { SvarThemeBridge } from "./SvarThemeBridge";

export interface CalendarScheduleItem {
  id: string;
  text: string;
  start: Date;
  end: Date;
  type?: string;
}

export interface CalendarViewProps {
  items: readonly CalendarScheduleItem[];
  initialDate?: Date;
  onSelectItem?: (id: string) => void;
  onRescheduleItem?: (id: string, start: Date, end: Date) => void;
}

export function CalendarView({
  items,
  initialDate,
  onSelectItem,
  onRescheduleItem,
}: CalendarViewProps) {
  const onSelectItemRef = useRef(onSelectItem);
  onSelectItemRef.current = onSelectItem;

  const onRescheduleItemRef = useRef(onRescheduleItem);
  onRescheduleItemRef.current = onRescheduleItem;

  const events = useMemo<CalendarEvent[]>(
    () =>
      items.map((item) => ({
        id: item.id,
        text: item.text,
        start: item.start,
        end: item.end,
        type: item.type ?? "work",
      })),
    [items],
  );

  const anchorDate = useMemo(() => {
    if (initialDate) {
      return initialDate;
    }
    return items[0]?.start ?? new Date();
  }, [initialDate, items]);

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
        typeof rawEv !== "object" ||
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

  return (
    <SvarThemeBridge data-testid="svar-calendar-view">
      <div
        style={{ width: "100%", height: "calc(100vh - 240px)", minHeight: 560 }}
      >
        <Calendar
          events={events}
          view="month"
          views={["month", "week", "day"]}
          date={anchorDate}
          init={handleInit}
        />
      </div>
    </SvarThemeBridge>
  );
}
