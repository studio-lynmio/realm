import { useQueryClient } from "@tanstack/react-query";
import { App as AntdApp } from "antd";
import { useCallback, useMemo, useState } from "react";
import {
  loadWorkCalendarConfig,
  parseProjectedEventId,
  projectScheduleOverridesToEvents,
  projectTasksToCalendarEvents,
  saveWorkCalendarConfig,
  type WorkCalendarConfig,
} from "../../domain/calendarProjection";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type { ProvActivity, RealmEntity, Task } from "../../domain/types";
import type { CalendarScheduleItem } from "../../ui/CalendarView";
import type { CoreKind } from "../CreateEntityModal";
import type { ViewMode } from "./useWorkbenchUrlState";

export function useWorkbenchCalendar(params: {
  activeKind: CoreKind;
  viewMode: ViewMode;
  taskEntities: readonly Task[];
  statusTransitions: readonly ProvActivity[];
  entityById: ReadonlyMap<string, RealmEntity>;
  client: RealmDataClient;
  auth: AuthSessionContext;
  setSelectedEntityId: (id: string | null) => void;
  setErrorMsg: (msg: string | null) => void;
}) {
  const {
    activeKind,
    viewMode,
    taskEntities,
    statusTransitions,
    entityById,
    client,
    auth,
    setSelectedEntityId,
    setErrorMsg,
  } = params;

  const { message } = AntdApp.useApp();
  const queryClient = useQueryClient();
  const [calendarRevision, setCalendarRevision] = useState(0);
  const [workCalendarConfig, setWorkCalendarConfig] =
    useState<WorkCalendarConfig>(() => loadWorkCalendarConfig());

  const calendarItems = useMemo<CalendarScheduleItem[]>(() => {
    if (activeKind !== "task" || viewMode !== "calendar") {
      return [];
    }
    const projected = [
      ...projectTasksToCalendarEvents(
        taskEntities,
        statusTransitions,
        workCalendarConfig,
      ),
      ...projectScheduleOverridesToEvents(workCalendarConfig),
    ];
    return projected.map((ev) => {
      const end =
        (ev.kind === "due_marker" || ev.kind === "defer_marker") &&
        ev.end.getTime() <= ev.start.getTime()
          ? new Date(ev.start.getTime() + 3_600_000)
          : ev.end;
      return {
        id: ev.id,
        text: ev.title,
        start: ev.start,
        end,
        type: ev.kind,
        ...(ev.allDay !== undefined ? { allDay: ev.allDay } : {}),
        ...(ev.overdue ? { overdue: ev.overdue } : {}),
      };
    });
  }, [
    activeKind,
    viewMode,
    taskEntities,
    statusTransitions,
    workCalendarConfig,
  ]);

  const handleSelectCalendarItem = useCallback(
    (eventId: string) => {
      const parsed = parseProjectedEventId(eventId);
      if (parsed && parsed.taskId !== "schedule") {
        setSelectedEntityId(parsed.taskId);
      }
    },
    [setSelectedEntityId],
  );

  const handleRescheduleCalendarItem = useCallback(
    async (eventId: string, nextStart: Date, nextEnd: Date) => {
      const parsed = parseProjectedEventId(eventId);
      if (!parsed) {
        return;
      }
      if (
        parsed.kind === "actual_interval" ||
        parsed.kind === "active_ongoing" ||
        parsed.kind === "time_off"
      ) {
        void message.info("Actual execution history is read-only");
        setCalendarRevision((r) => r + 1);
        return;
      }

      const target = entityById.get(parsed.taskId);
      if (!target || target.entityKind !== "task") {
        setCalendarRevision((r) => r + 1);
        return;
      }

      setErrorMsg(null);
      try {
        if (parsed.kind === "forecast_planned") {
          const origItem = calendarItems.find((it) => it.id === eventId);
          let nextHoursUpdate: number | undefined;
          if (origItem?.allDay) {
            const origSpanMs = Math.max(
              0,
              origItem.end.getTime() - origItem.start.getTime(),
            );
            const nextSpanMs = Math.max(
              0,
              nextEnd.getTime() - nextStart.getTime(),
            );
            if (Math.abs(nextSpanMs - origSpanMs) >= 60_000) {
              const rawDays = nextSpanMs / 86_400_000;
              const snappedDays = Math.max(0.5, Math.round(rawDays * 2) / 2);
              const computedHours =
                snappedDays * workCalendarConfig.dailyCapacityHours;
              if (target.estimatedHours !== computedHours) {
                nextHoursUpdate = computedHours;
              }
            }
          } else {
            const computedHours = Math.max(
              0.5,
              Math.round(
                ((nextEnd.getTime() - nextStart.getTime()) / 3_600_000) * 2,
              ) / 2,
            );
            if (target.estimatedHours !== computedHours) {
              nextHoursUpdate = computedHours;
            }
          }
          await client.updateEntity(
            {
              id: target.id,
              entityKind: "task",
              plannedAt: nextStart.toISOString(),
              ...(nextHoursUpdate !== undefined
                ? { estimatedHours: nextHoursUpdate }
                : {}),
            },
            auth,
          );
        } else if (parsed.kind === "due_marker") {
          await client.updateEntity(
            {
              id: target.id,
              entityKind: "task",
              dueAt: nextStart.toISOString(),
            },
            auth,
          );
        } else if (parsed.kind === "defer_marker") {
          await client.updateEntity(
            {
              id: target.id,
              entityKind: "task",
              deferUntil: nextStart.toISOString(),
            },
            auth,
          );
        }
        await queryClient.invalidateQueries({ queryKey: ["entities"] });
      } catch (err) {
        setErrorMsg(
          `Reschedule failed: ${err instanceof Error ? err.message : String(err)}`,
        );
        setCalendarRevision((r) => r + 1);
      }
    },
    [
      auth,
      calendarItems,
      client,
      entityById,
      message,
      queryClient,
      setErrorMsg,
      workCalendarConfig.dailyCapacityHours,
    ],
  );

  const handleAddOverride = useCallback(
    (ov: Omit<WorkCalendarConfig["overrides"][number], "id">) => {
      const nextConfig: WorkCalendarConfig = {
        ...workCalendarConfig,
        overrides: [
          ...workCalendarConfig.overrides,
          { id: `ov-${Date.now()}`, ...ov },
        ],
      };
      setWorkCalendarConfig(nextConfig);
      saveWorkCalendarConfig(nextConfig);
    },
    [workCalendarConfig],
  );

  const handleRemoveOverride = useCallback(
    (id: string) => {
      const nextConfig: WorkCalendarConfig = {
        ...workCalendarConfig,
        overrides: workCalendarConfig.overrides.filter((o) => o.id !== id),
      };
      setWorkCalendarConfig(nextConfig);
      saveWorkCalendarConfig(nextConfig);
    },
    [workCalendarConfig],
  );

  return {
    workCalendarConfig,
    calendarRevision,
    calendarItems,
    handleSelectCalendarItem,
    handleRescheduleCalendarItem,
    handleAddOverride,
    handleRemoveOverride,
  };
}
