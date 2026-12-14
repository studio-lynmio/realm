import { describe, expect, it } from "vitest";
import {
  allocateWorkingSegments,
  computeWorkingHoursBetween,
  DEFAULT_WORK_CALENDAR_CONFIG,
  parseProjectedEventId,
  projectScheduleOverridesToEvents,
  projectTasksToCalendarEvents,
  projectTaskToCalendarEvents,
  type WorkCalendarConfig,
} from "../src/domain/calendarProjection";
import type { ProvActivity, Task } from "../src/domain/types";

const CONFIG_SH: WorkCalendarConfig = {
  ...DEFAULT_WORK_CALENDAR_CONFIG,
  timezone: "Asia/Shanghai",
};

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    entityKind: "task",
    code: "TSK-1",
    name: "Animate shot 010",
    description: "",
    status: "ready",
    hasTaskFunctionalClass: "https://lynmio.com/ontology/animation",
    hasTaskType: "https://lynmio.com/ontology/abstract_task",
    hasServiceTaskImplementation: null,
    priority: "medium",
    assigneeId: null,
    contextId: null,
    startAt: null,
    deferUntil: null,
    plannedAt: null,
    dueAt: null,
    completedAt: null,
    estimatedHours: 8,
    actualHours: null,
    frameRange: null,
    sortOrder: 1000,
    isSkipable: false,
    suspendUntil: null,
    outputData: null,
    faultName: null,
    faultData: null,
    customData: {},
    createdBy: "dev:director",
    createdAt: "2026-12-01T02:00:00.000Z", // 10:00 +08:00
    updatedAt: "2026-12-08T10:00:00.000Z",
    deletedAt: null,
    archivedAt: null,
    ...overrides,
  };
}

function makeTransition(
  id: string,
  entityId: string,
  toStatus: string,
  startedAt: string,
): ProvActivity {
  return {
    id,
    activityType: "status_transition",
    entityId,
    actorId: null,
    actorSub: "artist-1",
    usedEntityIds: [entityId],
    generatedEntityIds: [],
    payload: { to_status: toStatus },
    startedAt,
    endedAt: startedAt,
  };
}

describe("calendarProjection domain engine", () => {
  it("projects multi-segment actual_interval events for paused/resumed tasks", () => {
    const task = makeTask({ status: "completed", estimatedHours: 16 });
    const transitions = [
      makeTransition("p1", task.id, "in_progress", "2026-12-01T02:00:00Z"),
      makeTransition("p2", task.id, "paused", "2026-12-03T10:00:00Z"),
      makeTransition("p3", task.id, "in_progress", "2026-12-07T02:00:00Z"),
      makeTransition("p4", task.id, "completed", "2026-12-08T10:00:00Z"),
    ];

    const events = projectTaskToCalendarEvents(
      task,
      transitions,
      CONFIG_SH,
      new Date("2026-12-09T02:00:00Z"),
    );

    const actuals = events.filter((e) => e.kind === "actual_interval");
    expect(actuals).toHaveLength(2);
    expect(actuals[0]?.editable).toBe(false);
    expect(actuals[0]?.inferred).toBe(false);
    expect(actuals[0]?.allDay).toBe(true);
    expect(actuals[0]?.id).toBe(`${task.id}::actual_interval::0`);
    expect(actuals[1]?.id).toBe(`${task.id}::actual_interval::1`);
    expect(actuals[1]?.editable).toBe(false);
  });

  it("discards intervals shorter than minIntervalMinutes and merges same-day short pauses", () => {
    const task = makeTask({
      status: "suspended_in_progress",
      estimatedHours: 8,
    });
    const transitions = [
      // 2-minute accidental click -> discarded (< 15 min)
      makeTransition("t1", task.id, "in_progress", "2026-12-07T02:00:00Z"),
      makeTransition("t2", task.id, "todo", "2026-12-07T02:02:00Z"),
      // Valid 1h work: 11:00 - 12:00 (+08:00)
      makeTransition("t3", task.id, "in_progress", "2026-12-07T03:00:00Z"),
      makeTransition("t4", task.id, "paused", "2026-12-07T04:00:00Z"),
      // 10-minute pause -> resumed 12:10 - 13:10 (+08:00) -> merged (< 30 min)
      makeTransition("t5", task.id, "in_progress", "2026-12-07T04:10:00Z"),
      makeTransition("t6", task.id, "paused", "2026-12-07T05:10:00Z"),
    ];

    const events = projectTaskToCalendarEvents(
      task,
      transitions,
      CONFIG_SH,
      new Date("2026-12-07T06:00:00Z"),
    );

    const actuals = events.filter((e) => e.kind === "actual_interval");
    expect(actuals).toHaveLength(1);
    expect(actuals[0]?.start.toISOString()).toBe("2026-12-07T03:00:00.000Z");
    expect(actuals[0]?.end.toISOString()).toBe("2026-12-07T05:10:00.000Z");
  });

  it("excludes weekends and off overrides from working hours, and respects work overrides", () => {
    // Friday Dec 4 10:00 +08 (02:00Z) -> Monday Dec 7 19:00 +08 (11:00Z)
    // Work window per day: 10:00-19:00 = 9h/day -> Fri 9h + Mon 9h = 18h (Sat/Sun excluded)
    const hours = computeWorkingHoursBetween(
      new Date("2026-12-04T02:00:00Z"),
      new Date("2026-12-07T11:00:00Z"),
      CONFIG_SH,
    );
    expect(hours).toBe(18);

    // Forecast 12h starting Friday Dec 4 14:00 +08 (06:00Z)
    // With half-day off on Mon Dec 7 10:00-14:00 +08 (02:00Z-06:00Z),
    // and Saturday Dec 5 overtime work override 10:00-14:00 +08 (02:00Z-06:00Z):
    // Fri remaining: 14:00-19:00 = 5h
    // Sat work override: 10:00-14:00 = 4h (total 9h)
    // Sun: skipped
    // Mon morning off: skipped; Mon afternoon 14:00-17:00 = 3h (total 12h)
    const configWithOverrides: WorkCalendarConfig = {
      ...CONFIG_SH,
      overrides: [
        {
          id: "ov-work",
          start: "2026-12-05T02:00:00Z",
          end: "2026-12-05T06:00:00Z",
          kind: "work",
          label: "Saturday Crunch",
        },
        {
          id: "ov-off",
          start: "2026-12-07T02:00:00Z",
          end: "2026-12-07T06:00:00Z",
          kind: "off",
          label: "Monday Morning Off",
        },
      ],
    };

    const segments = allocateWorkingSegments(
      new Date("2026-12-04T06:00:00Z"),
      12,
      configWithOverrides,
    );

    expect(segments).toHaveLength(3);
    expect(segments[0]?.start.toISOString()).toBe("2026-12-04T06:00:00.000Z");
    expect(segments[0]?.end.toISOString()).toBe("2026-12-04T11:00:00.000Z");
    expect(segments[1]?.start.toISOString()).toBe("2026-12-05T02:00:00.000Z");
    expect(segments[1]?.end.toISOString()).toBe("2026-12-05T06:00:00.000Z");
    expect(segments[2]?.start.toISOString()).toBe("2026-12-07T06:00:00.000Z");
    expect(segments[2]?.end.toISOString()).toBe("2026-12-07T09:00:00.000Z");

    const timeOffEvents = projectScheduleOverridesToEvents(configWithOverrides);
    expect(timeOffEvents).toHaveLength(1);
    expect(timeOffEvents[0]?.kind).toBe("time_off");
    expect(timeOffEvents[0]?.title).toBe("Monday Morning Off");
    expect(timeOffEvents[0]?.allDay).toBe(false);

    const fullDayOffEvents = projectScheduleOverridesToEvents({
      ...CONFIG_SH,
      overrides: [
        {
          id: "ov-full-day",
          start: "2026-12-09T00:00:00Z",
          end: "2026-12-10T00:00:00Z",
          kind: "off",
          label: "Holiday",
        },
      ],
    });
    expect(fullDayOffEvents[0]?.allDay).toBe(true);
    expect(DEFAULT_WORK_CALENDAR_CONFIG.defaultEstimateHours).toBe(8);
  });

  it("falls back to inferred events when no status_transition history exists", () => {
    const activeTask = makeTask({
      id: "task-active",
      status: "in_progress",
      plannedAt: "2026-12-07T02:00:00Z",
    });
    const doneTask = makeTask({
      id: "task-done",
      status: "completed",
      plannedAt: "2026-12-04T02:00:00Z",
      updatedAt: "2026-12-04T08:00:00Z",
    });

    const events = projectTasksToCalendarEvents(
      [activeTask, doneTask],
      [],
      CONFIG_SH,
      new Date("2026-12-07T05:00:00Z"),
    );

    const activeEv = events.find((e) => e.taskId === "task-active");
    expect(activeEv?.kind).toBe("active_ongoing");
    expect(activeEv?.inferred).toBe(true);
    expect(activeEv?.editable).toBe(false);

    const doneEv = events.find((e) => e.taskId === "task-done");
    expect(doneEv?.kind).toBe("actual_interval");
    expect(doneEv?.inferred).toBe(true);
    expect(doneEv?.editable).toBe(false);
  });

  it("does not allocate multi-day blocks for milestones and supports composite ID parsing", () => {
    const milestone = makeTask({
      id: "task-ms",
      status: "ready",
      hasTaskType: "https://lynmio.com/ontology/milestone",
      plannedAt: "2026-12-10T02:00:00Z",
      dueAt: "2026-12-10T10:00:00Z",
      deferUntil: "2026-12-09T02:00:00Z",
      estimatedHours: 16,
    });

    const events = projectTaskToCalendarEvents(
      milestone,
      [],
      CONFIG_SH,
      new Date("2026-12-08T02:00:00Z"),
    );

    expect(events.some((e) => e.kind === "forecast_planned")).toBe(false);
    const dueEv = events.find((e) => e.kind === "due_marker");
    const deferEv = events.find((e) => e.kind === "defer_marker");
    expect(dueEv?.editable).toBe(true);
    expect(dueEv?.overdue).toBe(false);
    expect(dueEv?.allDay).toBe(true);
    expect(deferEv?.editable).toBe(true);
    expect(deferEv?.allDay).toBe(true);

    expect(parseProjectedEventId(dueEv?.id ?? "")).toEqual({
      taskId: "task-ms",
      kind: "due_marker",
      segmentIndex: 0,
    });
    expect(parseProjectedEventId("invalid-id")).toBeNull();
  });

  it("does not emit forecast_planned for inbox->paused tasks without plannedAt/deferUntil or working intervals", () => {
    const pausedTask = makeTask({
      id: "task-paused-no-plan",
      status: "suspended_in_progress",
      plannedAt: null,
      deferUntil: null,
    });
    const transitions = [
      makeTransition("b1", pausedTask.id, "paused", "2026-12-07T02:00:00Z"),
    ];

    const events = projectTaskToCalendarEvents(
      pausedTask,
      transitions,
      CONFIG_SH,
      new Date("2026-12-08T02:00:00Z"),
    );

    expect(events.some((e) => e.kind === "forecast_planned")).toBe(false);
  });
});
