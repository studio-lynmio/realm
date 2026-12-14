import { isTerminalTaskStatus } from "./stateMachine";
import type { ProvActivity, Task } from "./types";

export interface ScheduleOverride {
  id: string;
  start: string;
  end: string;
  kind: "off" | "work";
  label?: string;
}

export interface WorkCalendarConfig {
  timezone: string;
  workDays: number[]; // 1=Mon .. 7=Sun
  workStartHour: number;
  workEndHour: number;
  dailyCapacityHours: number;
  overrides: ScheduleOverride[];
  workingStates: string[];
  minIntervalMinutes: number;
  mergeGapMinutes: number;
  defaultEstimateHours: number;
}

export const WORK_CALENDAR_STORAGE_KEY = "realm.workCalendarConfig";

export const DEFAULT_WORK_CALENDAR_CONFIG: WorkCalendarConfig = {
  timezone: "Asia/Shanghai",
  workDays: [1, 2, 3, 4, 5],
  workStartHour: 10,
  workEndHour: 19,
  dailyCapacityHours: 8,
  overrides: [],
  workingStates: ["in_progress"],
  minIntervalMinutes: 15,
  mergeGapMinutes: 30,
  defaultEstimateHours: 8,
};

export function loadWorkCalendarConfig(): WorkCalendarConfig {
  if (typeof window === "undefined") {
    return DEFAULT_WORK_CALENDAR_CONFIG;
  }
  try {
    const raw = window.localStorage.getItem(WORK_CALENDAR_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_WORK_CALENDAR_CONFIG;
    }
    const parsed = JSON.parse(raw) as Partial<WorkCalendarConfig>;
    return {
      ...DEFAULT_WORK_CALENDAR_CONFIG,
      ...parsed,
      workDays: Array.isArray(parsed.workDays)
        ? parsed.workDays
        : DEFAULT_WORK_CALENDAR_CONFIG.workDays,
      overrides: Array.isArray(parsed.overrides)
        ? parsed.overrides
        : DEFAULT_WORK_CALENDAR_CONFIG.overrides,
      workingStates: Array.isArray(parsed.workingStates)
        ? parsed.workingStates
        : DEFAULT_WORK_CALENDAR_CONFIG.workingStates,
    };
  } catch {
    return DEFAULT_WORK_CALENDAR_CONFIG;
  }
}

export function saveWorkCalendarConfig(config: WorkCalendarConfig): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      WORK_CALENDAR_STORAGE_KEY,
      JSON.stringify(config),
    );
  } catch {
    // ignore storage quota errors
  }
}

export type ProjectedEventKind =
  | "actual_interval"
  | "active_ongoing"
  | "forecast_planned"
  | "defer_marker"
  | "due_marker"
  | "time_off";

export interface ProjectedCalendarEvent {
  id: string;
  taskId: string;
  kind: ProjectedEventKind;
  title: string;
  start: Date;
  end: Date;
  editable: boolean;
  inferred: boolean;
  allDay?: boolean;
  overdue?: boolean;
}

const VALID_EVENT_KINDS = new Set<ProjectedEventKind>([
  "actual_interval",
  "active_ongoing",
  "forecast_planned",
  "defer_marker",
  "due_marker",
  "time_off",
]);

export function parseProjectedEventId(id: string): {
  taskId: string;
  kind: ProjectedEventKind;
  segmentIndex: number;
} | null {
  const parts = id.split("::");
  if (parts.length !== 3) {
    return null;
  }
  const [taskId, kind, indexStr] = parts;
  if (!taskId || !kind || !indexStr) {
    return null;
  }
  if (!VALID_EVENT_KINDS.has(kind as ProjectedEventKind)) {
    return null;
  }
  const segmentIndex = Number(indexStr);
  if (!Number.isInteger(segmentIndex) || segmentIndex < 0) {
    return null;
  }
  return {
    taskId,
    kind: kind as ProjectedEventKind,
    segmentIndex,
  };
}

interface TimeRange {
  startMs: number;
  endMs: number;
}

interface LocalDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekdayIso: number; // 1=Mon .. 7=Sun
}

const dtfCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timezone: string): Intl.DateTimeFormat {
  let fmt = dtfCache.get(timezone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      weekday: "short",
    });
    dtfCache.set(timezone, fmt);
  }
  return fmt;
}

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

function getLocalDateParts(date: Date, timezone: string): LocalDateParts {
  const parts = getFormatter(timezone).formatToParts(date);
  let year = 1970;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let weekdayIso = 1;

  for (const p of parts) {
    if (p.type === "year") year = Number(p.value);
    else if (p.type === "month") month = Number(p.value);
    else if (p.type === "day") day = Number(p.value);
    else if (p.type === "hour") {
      const h = Number(p.value);
      hour = h === 24 ? 0 : h;
    } else if (p.type === "minute") minute = Number(p.value);
    else if (p.type === "second") second = Number(p.value);
    else if (p.type === "weekday") weekdayIso = WEEKDAY_MAP[p.value] ?? 1;
  }

  return { year, month, day, hour, minute, second, weekdayIso };
}

function zonedTimeToMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timezone: string,
): number {
  const targetUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  let guess = targetUtc;
  for (let i = 0; i < 2; i++) {
    const p = getLocalDateParts(new Date(guess), timezone);
    const actualUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0);
    const diff = targetUtc - actualUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}

function localDayKey(date: Date, timezone: string): string {
  const p = getLocalDateParts(date, timezone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

function mergeRanges(ranges: readonly TimeRange[]): TimeRange[] {
  if (ranges.length === 0) return [];
  const sorted = [...ranges]
    .filter((r) => r.endMs > r.startMs)
    .sort((a, b) => a.startMs - b.startMs);
  if (sorted.length === 0) return [];

  const first = sorted[0];
  if (!first) return [];
  const merged: TimeRange[] = [{ ...first }];
  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    const last = merged[merged.length - 1];
    if (!curr || !last) continue;
    if (curr.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, curr.endMs);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function subtractRanges(
  base: readonly TimeRange[],
  subtracts: readonly TimeRange[],
): TimeRange[] {
  const sortedSubs = mergeRanges(subtracts);
  if (sortedSubs.length === 0) return mergeRanges(base);

  let current = mergeRanges(base);
  for (const sub of sortedSubs) {
    const next: TimeRange[] = [];
    for (const r of current) {
      if (sub.endMs <= r.startMs || sub.startMs >= r.endMs) {
        next.push(r);
      } else {
        if (sub.startMs > r.startMs) {
          next.push({ startMs: r.startMs, endMs: sub.startMs });
        }
        if (sub.endMs < r.endMs) {
          next.push({ startMs: sub.endMs, endMs: r.endMs });
        }
      }
    }
    current = next;
  }
  return current;
}

function getEffectiveWorkingWindowsForDay(
  year: number,
  month: number,
  day: number,
  config: WorkCalendarConfig,
): TimeRange[] {
  const dayStartMs = zonedTimeToMs(year, month, day, 0, 0, config.timezone);
  const nextDayUtc = new Date(Date.UTC(year, month - 1, day + 1));
  const dayEndMs = zonedTimeToMs(
    nextDayUtc.getUTCFullYear(),
    nextDayUtc.getUTCMonth() + 1,
    nextDayUtc.getUTCDate(),
    0,
    0,
    config.timezone,
  );

  const weekdayIso = getLocalDateParts(
    new Date(dayStartMs + 12 * 3_600_000),
    config.timezone,
  ).weekdayIso;

  const baseWindows: TimeRange[] = [];
  if (
    config.workDays.includes(weekdayIso) &&
    config.workEndHour > config.workStartHour
  ) {
    const startH = Math.floor(config.workStartHour);
    const startM = Math.round((config.workStartHour - startH) * 60);
    const endH = Math.floor(config.workEndHour);
    const endM = Math.round((config.workEndHour - endH) * 60);
    const ws = zonedTimeToMs(year, month, day, startH, startM, config.timezone);
    const we = zonedTimeToMs(year, month, day, endH, endM, config.timezone);
    if (we > ws) {
      baseWindows.push({ startMs: ws, endMs: we });
    }
  }

  const workOverrides: TimeRange[] = [];
  const offOverrides: TimeRange[] = [];

  for (const ov of config.overrides) {
    const ovStart = new Date(ov.start).getTime();
    const ovEnd = new Date(ov.end).getTime();
    if (
      !Number.isFinite(ovStart) ||
      !Number.isFinite(ovEnd) ||
      ovEnd <= ovStart
    ) {
      continue;
    }
    if (ovEnd <= dayStartMs || ovStart >= dayEndMs) {
      continue;
    }
    const clipped: TimeRange = {
      startMs: Math.max(ovStart, dayStartMs),
      endMs: Math.min(ovEnd, dayEndMs),
    };
    if (ov.kind === "work") {
      workOverrides.push(clipped);
    } else {
      offOverrides.push(clipped);
    }
  }

  const combined = mergeRanges([...baseWindows, ...workOverrides]);
  return subtractRanges(combined, offOverrides);
}

export function computeWorkingHoursBetween(
  start: Date,
  end: Date,
  config: WorkCalendarConfig,
): number {
  const startMs = start.getTime();
  const endMs = end.getTime();
  if (
    !Number.isFinite(startMs) ||
    !Number.isFinite(endMs) ||
    endMs <= startMs
  ) {
    return 0;
  }

  const startLocal = getLocalDateParts(start, config.timezone);
  const endLocal = getLocalDateParts(end, config.timezone);

  const startDayUtc = Date.UTC(
    startLocal.year,
    startLocal.month - 1,
    startLocal.day,
  );
  const endDayUtc = Date.UTC(endLocal.year, endLocal.month - 1, endLocal.day);
  const totalDays = Math.min(
    3650,
    Math.max(0, Math.round((endDayUtc - startDayUtc) / 86_400_000)),
  );

  let totalMs = 0;
  for (let offset = 0; offset <= totalDays; offset++) {
    const d = new Date(startDayUtc + offset * 86_400_000);
    const windows = getEffectiveWorkingWindowsForDay(
      d.getUTCFullYear(),
      d.getUTCMonth() + 1,
      d.getUTCDate(),
      config,
    );
    for (const w of windows) {
      const s = Math.max(w.startMs, startMs);
      const e = Math.min(w.endMs, endMs);
      if (e > s) {
        totalMs += e - s;
      }
    }
  }

  return totalMs / 3_600_000;
}

const MAX_ALLOCATE_SCAN_DAYS = 365;

export function allocateWorkingSegments(
  anchor: Date,
  hours: number,
  config: WorkCalendarConfig,
): Array<{ start: Date; end: Date }> {
  const anchorMs = anchor.getTime();
  if (!Number.isFinite(anchorMs) || hours <= 0) {
    return [];
  }

  let remainingMs = Math.round(hours * 3_600_000);
  if (remainingMs <= 0) {
    return [];
  }

  const startLocal = getLocalDateParts(anchor, config.timezone);
  const startDayUtc = Date.UTC(
    startLocal.year,
    startLocal.month - 1,
    startLocal.day,
  );
  const segments: Array<{ start: Date; end: Date }> = [];

  for (
    let offset = 0;
    offset < MAX_ALLOCATE_SCAN_DAYS && remainingMs > 0;
    offset++
  ) {
    const d = new Date(startDayUtc + offset * 86_400_000);
    const windows = getEffectiveWorkingWindowsForDay(
      d.getUTCFullYear(),
      d.getUTCMonth() + 1,
      d.getUTCDate(),
      config,
    );
    for (const w of windows) {
      if (remainingMs <= 0) break;
      const winStart = Math.max(w.startMs, anchorMs);
      if (w.endMs <= winStart) continue;
      const avail = w.endMs - winStart;
      if (avail >= remainingMs) {
        segments.push({
          start: new Date(winStart),
          end: new Date(winStart + remainingMs),
        });
        remainingMs = 0;
      } else {
        segments.push({
          start: new Date(winStart),
          end: new Date(w.endMs),
        });
        remainingMs -= avail;
      }
    }
  }

  return segments;
}

function extractTransitionToStatus(act: ProvActivity): string | null {
  const p = act.payload;
  if (typeof p.to_status === "string") return p.to_status;
  if (typeof p.toStatus === "string") return p.toStatus;
  return null;
}

export function projectTaskToCalendarEvents(
  task: Task,
  taskTransitions: readonly ProvActivity[],
  config: WorkCalendarConfig,
  now: Date = new Date(),
): ProjectedCalendarEvent[] {
  const events: ProjectedCalendarEvent[] = [];
  const counters = new Map<ProjectedEventKind, number>();
  const pushEvent = (
    kind: ProjectedEventKind,
    start: Date,
    end: Date,
    editable: boolean,
    inferred: boolean,
    overdue?: boolean,
  ) => {
    const idx = counters.get(kind) ?? 0;
    counters.set(kind, idx + 1);
    const ev: ProjectedCalendarEvent = {
      id: `${task.id}::${kind}::${idx}`,
      taskId: task.id,
      kind,
      title: task.name,
      start,
      end,
      editable,
      inferred,
      allDay: true,
    };
    if (overdue !== undefined) {
      ev.overdue = overdue;
    }
    events.push(ev);
  };

  const nowMs = now.getTime();
  const isClosed = isTerminalTaskStatus(task.status);
  const workingSet = new Set(config.workingStates);
  const sortedTransitions = taskTransitions
    .filter(
      (a) => a.activityType === "status_transition" && a.entityId === task.id,
    )
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  if (sortedTransitions.length > 0) {
    // Path A: PROV-O status_transition event sourcing
    const rawClosed: TimeRange[] = [];
    let activeStartMs: number | null = null;

    for (const act of sortedTransitions) {
      const toStatus = extractTransitionToStatus(act);
      if (!toStatus) continue;
      const tMs = new Date(act.startedAt).getTime();
      if (!Number.isFinite(tMs)) continue;

      if (workingSet.has(toStatus)) {
        if (activeStartMs === null) {
          activeStartMs = tMs;
        }
      } else if (activeStartMs !== null) {
        if (tMs > activeStartMs) {
          rawClosed.push({ startMs: activeStartMs, endMs: tMs });
        }
        activeStartMs = null;
      }
    }

    const minMs = config.minIntervalMinutes * 60_000;
    const mergeGapMs = config.mergeGapMinutes * 60_000;
    const debounced = rawClosed.filter((r) => r.endMs - r.startMs >= minMs);

    const mergedClosed: TimeRange[] = [];
    for (const seg of debounced) {
      const prev = mergedClosed[mergedClosed.length - 1];
      if (
        prev &&
        seg.startMs - prev.endMs < mergeGapMs &&
        localDayKey(new Date(prev.endMs), config.timezone) ===
          localDayKey(new Date(seg.startMs), config.timezone)
      ) {
        prev.endMs = Math.max(prev.endMs, seg.endMs);
      } else {
        mergedClosed.push({ ...seg });
      }
    }

    let elapsedWorkingHours = 0;
    for (const seg of mergedClosed) {
      const s = new Date(seg.startMs);
      const e = new Date(seg.endMs);
      elapsedWorkingHours += computeWorkingHoursBetween(s, e, config);
      pushEvent("actual_interval", s, e, false, false);
    }

    if (activeStartMs !== null && nowMs > activeStartMs) {
      const s = new Date(activeStartMs);
      elapsedWorkingHours += computeWorkingHoursBetween(s, now, config);
      pushEvent("active_ongoing", s, now, false, false);
    }

    if (!isClosed) {
      const totalEstimate = task.estimatedHours ?? config.defaultEstimateHours;
      const remaining = totalEstimate - elapsedWorkingHours;
      if (
        remaining > 0 &&
        task.hasTaskType !== "https://lynmio.com/ontology/milestone" &&
        (activeStartMs !== null ||
          mergedClosed.length > 0 ||
          Boolean(task.plannedAt) ||
          Boolean(task.deferUntil))
      ) {
        const candidates = [nowMs];
        if (activeStartMs === null) {
          if (task.plannedAt)
            candidates.push(new Date(task.plannedAt).getTime());
          if (task.deferUntil)
            candidates.push(new Date(task.deferUntil).getTime());
        }
        const anchorMs = Math.max(...candidates.filter(Number.isFinite));
        const segments = allocateWorkingSegments(
          new Date(anchorMs),
          remaining,
          config,
        );
        for (const seg of segments) {
          pushEvent("forecast_planned", seg.start, seg.end, true, false);
        }
      }
    }
  } else if (workingSet.has(task.status)) {
    // Path B (inferred): active task without transitions
    const s = new Date(task.plannedAt ?? task.createdAt);
    if (nowMs > s.getTime()) {
      pushEvent("active_ongoing", s, now, false, true);
    }
  } else if (task.status === "completed") {
    // Path B (inferred): completed task without transitions
    const s = new Date(task.plannedAt ?? task.createdAt);
    const e = new Date(task.updatedAt);
    if (e.getTime() > s.getTime()) {
      pushEvent("actual_interval", s, e, false, true);
    }
  } else if (!isClosed) {
    // Path C: unstarted forecast
    if (task.hasTaskType === "https://lynmio.com/ontology/milestone") {
      if (!task.dueAt && task.plannedAt) {
        const s = new Date(task.plannedAt);
        pushEvent(
          "forecast_planned",
          s,
          new Date(s.getTime() + 3_600_000),
          true,
          false,
        );
      }
    } else {
      const anchors: number[] = [];
      if (task.plannedAt) anchors.push(new Date(task.plannedAt).getTime());
      if (task.deferUntil) anchors.push(new Date(task.deferUntil).getTime());
      const validAnchors = anchors.filter(Number.isFinite);
      if (validAnchors.length > 0) {
        const t0 = new Date(Math.max(...validAnchors));
        const hours = task.estimatedHours ?? config.defaultEstimateHours;
        const segments = allocateWorkingSegments(t0, hours, config);
        for (const seg of segments) {
          pushEvent("forecast_planned", seg.start, seg.end, true, false);
        }
      }
    }
  }

  // Due marker
  if (task.dueAt) {
    const dueDate = new Date(task.dueAt);
    const dueMs = dueDate.getTime();
    if (Number.isFinite(dueMs)) {
      pushEvent(
        "due_marker",
        dueDate,
        dueDate,
        true,
        false,
        !isClosed && nowMs > dueMs,
      );
    }
  }

  // Defer marker (future deferUntil on unstarted/non-working, non-closed task)
  if (task.deferUntil && !isClosed && !workingSet.has(task.status)) {
    const deferDate = new Date(task.deferUntil);
    const deferMs = deferDate.getTime();
    if (Number.isFinite(deferMs) && deferMs > nowMs) {
      pushEvent("defer_marker", deferDate, deferDate, true, false);
    }
  }

  return events;
}

export function projectTasksToCalendarEvents(
  tasks: readonly Task[],
  transitions: readonly ProvActivity[],
  config: WorkCalendarConfig,
  now: Date = new Date(),
): ProjectedCalendarEvent[] {
  const byEntityId = new Map<string, ProvActivity[]>();
  for (const act of transitions) {
    if (act.activityType !== "status_transition" || !act.entityId) {
      continue;
    }
    const list = byEntityId.get(act.entityId) ?? [];
    list.push(act);
    byEntityId.set(act.entityId, list);
  }

  const allEvents: ProjectedCalendarEvent[] = [];
  for (const task of tasks) {
    if (task.deletedAt || task.archivedAt) {
      continue;
    }
    const taskTransitions = byEntityId.get(task.id) ?? [];
    allEvents.push(
      ...projectTaskToCalendarEvents(task, taskTransitions, config, now),
    );
  }
  return allEvents;
}

export function projectScheduleOverridesToEvents(
  config: WorkCalendarConfig,
): ProjectedCalendarEvent[] {
  const events: ProjectedCalendarEvent[] = [];
  let idx = 0;
  for (const ov of config.overrides) {
    if (ov.kind !== "off") continue;
    const start = new Date(ov.start);
    const end = new Date(ov.end);
    if (
      !Number.isFinite(start.getTime()) ||
      !Number.isFinite(end.getTime()) ||
      end.getTime() <= start.getTime()
    ) {
      continue;
    }
    const durationHours = (end.getTime() - start.getTime()) / 3_600_000;
    events.push({
      id: `schedule::time_off::${idx}`,
      taskId: "schedule",
      kind: "time_off",
      title: ov.label ?? "Time Off",
      start,
      end,
      editable: false,
      inferred: false,
      allDay: durationHours >= 20,
    });
    idx += 1;
  }
  return events;
}
