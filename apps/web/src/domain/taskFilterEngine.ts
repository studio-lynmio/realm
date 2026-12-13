import { getTaskLifecyclePhase, isTerminalTaskStatus } from "./stateMachine";
import { fromSkosConceptIri } from "./taskTaxonomy";
import type { Relationship, Task } from "./types";

export interface RuleType {
  id?: string;
  field: string;
  operator: string;
  value?: unknown;
  disabled?: boolean;
}

export interface RuleGroupType<R extends RuleType = RuleType> {
  id?: string;
  combinator: string;
  rules: (R | RuleGroupType<R>)[];
  not?: boolean;
  disabled?: boolean;
}

export interface TaskFilterEvalContext {
  allTasks: readonly Task[];
  relationships: readonly Relationship[];
  now: Date;
  currentActorId?: string | null;
}

export function isRuleGroup(
  ruleOrGroup: RuleType | RuleGroupType,
): ruleOrGroup is RuleGroupType {
  return (
    typeof ruleOrGroup === "object" &&
    ruleOrGroup !== null &&
    "rules" in ruleOrGroup &&
    Array.isArray((ruleOrGroup as RuleGroupType).rules)
  );
}

/**
 * Pure OmniFocus availability predicate matching WS-HumanTask 1.1 §4.10 and Spec 008 §1/§3.2.
 * A task is unavailable (excluded from "available") if:
 * 1. isTerminalTaskStatus(task.status) (stateGroup === "final")
 * 2. In any suspended_* state (suspended_ready, suspended_reserved, suspended_in_progress)
 * 3. Future suspendUntil > now
 * 4. Future deferUntil > now (direct or inherited from PART_OF ancestor)
 * 5. Blocked by upstream DEPENDS_ON relationship whose target status is neither completed nor obsolete
 */
export function isTaskAvailable(
  task: Task,
  allTasks: readonly Task[],
  relationships: readonly Relationship[],
  now: Date,
): boolean {
  if (isTerminalTaskStatus(task.status)) {
    return false;
  }

  if (
    task.status === "suspended_ready" ||
    task.status === "suspended_reserved" ||
    task.status === "suspended_in_progress"
  ) {
    return false;
  }

  const nowMs = now.getTime();

  if (task.suspendUntil) {
    const suspendMs = new Date(task.suspendUntil).getTime();
    if (Number.isFinite(suspendMs) && suspendMs > nowMs) {
      return false;
    }
  }

  if (task.deferUntil) {
    const deferMs = new Date(task.deferUntil).getTime();
    if (Number.isFinite(deferMs) && deferMs > nowMs) {
      return false;
    }
  }

  const taskById = new Map<string, Task>();
  for (const t of allTasks) {
    taskById.set(t.id, t);
  }

  for (const rel of relationships) {
    if (rel.sourceId === task.id && rel.relationshipType === "DEPENDS_ON") {
      const target = taskById.get(rel.targetId);
      if (
        target &&
        target.status !== "completed" &&
        target.status !== "obsolete"
      ) {
        return false;
      }
    }
  }

  // Inherit deferUntil from any PART_OF ancestor (with cycle protection)
  const parentByChild = new Map<string, string>();
  for (const rel of relationships) {
    if (
      rel.relationshipType === "PART_OF" &&
      !parentByChild.has(rel.sourceId)
    ) {
      parentByChild.set(rel.sourceId, rel.targetId);
    }
  }

  const visited = new Set<string>([task.id]);
  let cursor = parentByChild.get(task.id);
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const ancestor = taskById.get(cursor);
    if (ancestor?.deferUntil) {
      const ancDeferMs = new Date(ancestor.deferUntil).getTime();
      if (Number.isFinite(ancDeferMs) && ancDeferMs > nowMs) {
        return false;
      }
    }
    cursor = parentByChild.get(cursor);
  }

  return true;
}

function parseTargetTime(
  rawVal: unknown,
  ctxNow: Date,
  operator: string,
): number | null {
  if (rawVal instanceof Date) {
    return rawVal.getTime();
  }
  if (typeof rawVal === "number") {
    return rawVal;
  }
  if (typeof rawVal !== "string") {
    return null;
  }

  const str = rawVal.trim().toLowerCase();
  if (str === "today") {
    const startOfToday = new Date(
      ctxNow.getFullYear(),
      ctxNow.getMonth(),
      ctxNow.getDate(),
    ).getTime();
    const endOfToday = startOfToday + 86400000 - 1;
    if (operator === "<" || operator === ">=") {
      return startOfToday;
    }
    return endOfToday;
  }
  if (str === "overdue") {
    return ctxNow.getTime();
  }
  if (str === "next_48h") {
    return ctxNow.getTime() + 48 * 3600000;
  }
  if (str === "next_7d") {
    return ctxNow.getTime() + 7 * 86400000;
  }

  const parsed = new Date(rawVal).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function evaluateDateComparison(
  dateStr: string | null | undefined,
  operator: string,
  rawVal: unknown,
  ctxNow: Date,
): boolean {
  if (operator === "null") {
    return !dateStr;
  }
  if (operator === "notNull") {
    return Boolean(dateStr);
  }
  if (!dateStr) {
    return false;
  }

  const taskTime = new Date(dateStr).getTime();
  if (!Number.isFinite(taskTime)) {
    return false;
  }

  const targetTime = parseTargetTime(rawVal, ctxNow, operator);
  if (targetTime === null) {
    return false;
  }

  switch (operator) {
    case "<":
      return taskTime < targetTime;
    case "<=":
      return taskTime <= targetTime;
    case ">":
      return taskTime > targetTime;
    case ">=":
      return taskTime >= targetTime;
    case "=":
      return taskTime === targetTime;
    case "!=":
      return taskTime !== targetTime;
    default:
      return false;
  }
}

function compareValuesIn(
  actual: unknown,
  expectedArray: unknown,
  negate = false,
): boolean {
  const arr = Array.isArray(expectedArray) ? expectedArray : [expectedArray];
  const stringified = arr.map((item) => String(item));
  const found = stringified.includes(String(actual));
  return negate ? !found : found;
}

export function evaluateTaskFilterRule(
  task: Task,
  rule: RuleType,
  ctx: TaskFilterEvalContext,
): boolean {
  if (rule.disabled) {
    return true;
  }

  const { field, operator, value } = rule;

  switch (field) {
    case "availability": {
      const isAvailable = isTaskAvailable(
        task,
        ctx.allTasks,
        ctx.relationships,
        ctx.now,
      );
      if (value === "available") {
        return operator === "!=" ? !isAvailable : isAvailable;
      }
      if (value === "remaining") {
        const isRemaining = !isTerminalTaskStatus(task.status);
        return operator === "!=" ? !isRemaining : isRemaining;
      }
      return true;
    }

    case "dependency": {
      const depTags = new Set<"blocked" | "blocking" | "none">();
      const taskById = new Map<string, Task>();
      for (const t of ctx.allTasks) {
        taskById.set(t.id, t);
      }

      let isBlocked = false;
      let isBlocking = false;

      for (const rel of ctx.relationships) {
        if (rel.relationshipType !== "DEPENDS_ON") {
          continue;
        }
        if (rel.sourceId === task.id) {
          const upstream = taskById.get(rel.targetId);
          if (
            upstream &&
            upstream.status !== "completed" &&
            upstream.status !== "obsolete"
          ) {
            isBlocked = true;
          }
        }
        if (!isTerminalTaskStatus(task.status) && rel.targetId === task.id) {
          const downstream = taskById.get(rel.sourceId);
          if (downstream && !isTerminalTaskStatus(downstream.status)) {
            isBlocking = true;
          }
        }
      }

      if (isBlocked) depTags.add("blocked");
      if (isBlocking) depTags.add("blocking");
      if (!isBlocked && !isBlocking) depTags.add("none");

      switch (operator) {
        case "=":
          return depTags.has(String(value) as "blocked" | "blocking" | "none");
        case "!=":
          return !depTags.has(String(value) as "blocked" | "blocking" | "none");
        case "in": {
          const arr = Array.isArray(value) ? value : [value];
          return arr.some((v) =>
            depTags.has(String(v) as "blocked" | "blocking" | "none"),
          );
        }
        case "notIn": {
          const arr = Array.isArray(value) ? value : [value];
          return !arr.some((v) =>
            depTags.has(String(v) as "blocked" | "blocking" | "none"),
          );
        }
        default:
          return true;
      }
    }

    case "lifecyclePhase":
    case "stateGroup": {
      const phase = getTaskLifecyclePhase(task.status);
      switch (operator) {
        case "=":
          return phase === value;
        case "!=":
          return phase !== value;
        case "in":
          return compareValuesIn(phase, value, false);
        case "notIn":
          return compareValuesIn(phase, value, true);
        default:
          return true;
      }
    }

    case "status": {
      switch (operator) {
        case "=":
          return task.status === value;
        case "!=":
          return task.status !== value;
        case "in":
          return compareValuesIn(task.status, value, false);
        case "notIn":
          return compareValuesIn(task.status, value, true);
        default:
          return true;
      }
    }

    case "actualOwner": {
      if (operator === "null") {
        return task.assigneeId === null || task.assigneeId === "";
      }
      if (operator === "notNull") {
        return task.assigneeId !== null && task.assigneeId !== "";
      }

      if (value === "$me") {
        if (!ctx.currentActorId) {
          return operator === "!=";
        }
        return operator === "!="
          ? task.assigneeId !== ctx.currentActorId
          : task.assigneeId === ctx.currentActorId;
      }

      if (value === null || value === "" || value === "null") {
        const isUnassigned = task.assigneeId === null || task.assigneeId === "";
        return operator === "!=" ? !isUnassigned : isUnassigned;
      }

      switch (operator) {
        case "=":
          return task.assigneeId === value;
        case "!=":
          return task.assigneeId !== value;
        case "in": {
          const arr = Array.isArray(value) ? value : [value];
          const resolvedArr = arr.map((item) =>
            item === "$me" ? ctx.currentActorId : item,
          );
          return resolvedArr.includes(task.assigneeId);
        }
        case "notIn": {
          const arr = Array.isArray(value) ? value : [value];
          const resolvedArr = arr.map((item) =>
            item === "$me" ? ctx.currentActorId : item,
          );
          return !resolvedArr.includes(task.assigneeId);
        }
        default:
          return true;
      }
    }

    case "priority": {
      switch (operator) {
        case "=":
          return task.priority === value;
        case "!=":
          return task.priority !== value;
        case "in":
          return compareValuesIn(task.priority, value, false);
        case "notIn":
          return compareValuesIn(task.priority, value, true);
        default:
          return true;
      }
    }

    case "hasTaskType":
    case "taskStructuralClass":
    case "taskKind": {
      const rawActual = fromSkosConceptIri(
        task.hasTaskType ?? task.taskStructuralClass,
      );
      const actual = rawActual === "task" ? "abstract_task" : rawActual;
      const normalizeVal = (v: unknown) => {
        if (typeof v !== "string") return v;
        const n = fromSkosConceptIri(v);
        return n === "task" ? "abstract_task" : n;
      };
      const normalizedValue = Array.isArray(value)
        ? value.map(normalizeVal)
        : normalizeVal(value);
      switch (operator) {
        case "=":
          return actual === normalizedValue;
        case "!=":
          return actual !== normalizedValue;
        case "in":
          return compareValuesIn(actual, normalizedValue, false);
        case "notIn":
          return compareValuesIn(actual, normalizedValue, true);
        default:
          return true;
      }
    }

    case "hasTaskFunctionalClass":
    case "taskFunctionalClass":
    case "taskType": {
      const actual = fromSkosConceptIri(
        task.hasTaskFunctionalClass ?? task.taskFunctionalClass,
      );
      const normalizeVal = (v: unknown) =>
        typeof v === "string" ? fromSkosConceptIri(v) : v;
      const normalizedValue = Array.isArray(value)
        ? value.map(normalizeVal)
        : normalizeVal(value);
      switch (operator) {
        case "=":
          return actual === normalizedValue;
        case "!=":
          return actual !== normalizedValue;
        case "in":
          return compareValuesIn(actual, normalizedValue, false);
        case "notIn":
          return compareValuesIn(actual, normalizedValue, true);
        default:
          return true;
      }
    }

    case "hasServiceTaskImplementation":
    case "serviceConnectorType": {
      const rawActual =
        task.hasServiceTaskImplementation ?? task.serviceConnectorType ?? null;
      const actual = rawActual ? fromSkosConceptIri(rawActual) : null;
      const normalizeVal = (v: unknown) =>
        typeof v === "string" ? fromSkosConceptIri(v) : v;
      const normalizedValue = Array.isArray(value)
        ? value.map(normalizeVal)
        : normalizeVal(value);
      switch (operator) {
        case "=":
          return actual === normalizedValue;
        case "!=":
          return actual !== normalizedValue;
        case "in":
          return compareValuesIn(actual, normalizedValue, false);
        case "notIn":
          return compareValuesIn(actual, normalizedValue, true);
        case "null":
          return actual === null;
        case "notNull":
          return actual !== null;
        default:
          return true;
      }
    }

    case "contextId": {
      const contextIds = new Set<string>();
      if (task.contextId) {
        contextIds.add(task.contextId);
      }
      for (const rel of ctx.relationships) {
        if (rel.sourceId === task.id && rel.relationshipType === "IN_CONTEXT") {
          contextIds.add(rel.targetId);
        }
      }

      if (operator === "null") {
        return contextIds.size === 0;
      }
      if (operator === "notNull") {
        return contextIds.size > 0;
      }

      if (value === null || value === "" || value === "null") {
        return operator === "!=" ? contextIds.size > 0 : contextIds.size === 0;
      }

      const valStr = String(value);
      switch (operator) {
        case "=":
          return contextIds.has(valStr);
        case "!=":
          return !contextIds.has(valStr);
        case "in": {
          const arr = Array.isArray(value) ? value : [value];
          return arr.some((item) => contextIds.has(String(item)));
        }
        case "notIn": {
          const arr = Array.isArray(value) ? value : [value];
          return !arr.some((item) => contextIds.has(String(item)));
        }
        default:
          return true;
      }
    }

    case "deferUntil": {
      return evaluateDateComparison(task.deferUntil, operator, value, ctx.now);
    }

    case "dueAt": {
      return evaluateDateComparison(task.dueAt, operator, value, ctx.now);
    }

    case "suspendUntil": {
      return evaluateDateComparison(
        task.suspendUntil,
        operator,
        value,
        ctx.now,
      );
    }

    case "isSkipable": {
      const expected = value === true || value === "true";
      const actual = Boolean(task.isSkipable);
      return operator === "!=" ? actual !== expected : actual === expected;
    }

    case "archived": {
      const expected = value === true || value === "true";
      const actual = Boolean(task.archivedAt);
      return operator === "!=" ? actual !== expected : actual === expected;
    }

    case "hasFault": {
      const expected = value === true || value === "true";
      const actual = Boolean(task.faultName);
      return operator === "!=" ? actual !== expected : actual === expected;
    }

    default:
      return true;
  }
}

export function evaluateTaskFilterGroup(
  task: Task,
  group: RuleGroupType,
  ctx: TaskFilterEvalContext,
): boolean {
  if (group.disabled) {
    return true;
  }

  const enabledRules = (group.rules || []).filter((r) => !r.disabled);

  if (enabledRules.length === 0) {
    return !group.not;
  }

  const combinator = (group.combinator || "and").toLowerCase();
  let matches: boolean;

  if (combinator === "or") {
    matches = enabledRules.some((item) =>
      isRuleGroup(item)
        ? evaluateTaskFilterGroup(task, item, ctx)
        : evaluateTaskFilterRule(task, item, ctx),
    );
  } else {
    // default to 'and'
    matches = enabledRules.every((item) =>
      isRuleGroup(item)
        ? evaluateTaskFilterGroup(task, item, ctx)
        : evaluateTaskFilterRule(task, item, ctx),
    );
  }

  return group.not ? !matches : matches;
}

export function filterTasksByQuery(
  tasks: readonly Task[],
  query: RuleGroupType,
  ctx: Omit<TaskFilterEvalContext, "allTasks">,
): Task[] {
  const nonDeleted = tasks.filter((t) => !t.deletedAt);
  const evalCtx: TaskFilterEvalContext = {
    ...ctx,
    allTasks: nonDeleted,
  };
  return nonDeleted.filter((task) =>
    evaluateTaskFilterGroup(task, query, evalCtx),
  );
}

function areRuleValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (!areRuleValuesEqual(a[i], b[i])) {
        return false;
      }
    }
    return true;
  }
  if (
    typeof a === "object" &&
    a !== null &&
    typeof b === "object" &&
    b !== null
  ) {
    const keysA = Object.keys(a as Record<string, unknown>).sort();
    const keysB = Object.keys(b as Record<string, unknown>).sort();
    if (keysA.length !== keysB.length) {
      return false;
    }
    const recA = a as Record<string, unknown>;
    const recB = b as Record<string, unknown>;
    for (let i = 0; i < keysA.length; i++) {
      const keyA = keysA[i];
      const keyB = keysB[i];
      if (
        !keyA ||
        !keyB ||
        keyA !== keyB ||
        !areRuleValuesEqual(recA[keyA], recB[keyB])
      ) {
        return false;
      }
    }
    return true;
  }
  return false;
}

/**
 * Deterministic structural equality of two RuleGroupTypes, recursively ignoring rule and group id UUIDs.
 */
export function normalizeRuleGroup(group: RuleGroupType): RuleGroupType {
  const nextRules = (group.rules || []).map((r) => {
    if (isRuleGroup(r)) {
      return normalizeRuleGroup(r);
    }
    let field = r.field;
    let value = r.value;
    if (field === "stateGroup") {
      field = "lifecyclePhase";
    } else if (field === "taskType" || field === "taskFunctionalClass") {
      field = "hasTaskFunctionalClass";
    } else if (field === "taskKind" || field === "taskStructuralClass") {
      field = "hasTaskType";
    } else if (field === "serviceConnectorType") {
      field = "hasServiceTaskImplementation";
    }
    if (field === "hasTaskType") {
      if (value === "task") {
        value = "abstract_task";
      } else if (Array.isArray(value)) {
        value = value.map((v) => (v === "task" ? "abstract_task" : v));
      } else if (typeof value === "string" && value.includes(",")) {
        value = value
          .split(",")
          .map((s) => (s.trim() === "task" ? "abstract_task" : s.trim()))
          .join(",");
      }
    }
    if (field !== r.field || value !== r.value) {
      return { ...r, field, value };
    }
    return r;
  });
  return {
    ...group,
    rules: nextRules,
  };
}

export function areRuleGroupsEqual(
  a: RuleGroupType,
  b: RuleGroupType,
): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }

  const normA = normalizeRuleGroup(a);
  const normB = normalizeRuleGroup(b);

  const combA = (normA.combinator || "and").toLowerCase();
  const combB = (normB.combinator || "and").toLowerCase();
  if (combA !== combB) {
    return false;
  }

  if (Boolean(normA.not) !== Boolean(normB.not)) {
    return false;
  }

  if (Boolean(normA.disabled) !== Boolean(normB.disabled)) {
    return false;
  }

  const rulesA = normA.rules || [];
  const rulesB = normB.rules || [];
  if (rulesA.length !== rulesB.length) {
    return false;
  }

  for (let i = 0; i < rulesA.length; i++) {
    const rA = rulesA[i];
    const rB = rulesB[i];
    if (!rA || !rB) {
      return false;
    }

    const isGroupA = isRuleGroup(rA);
    const isGroupB = isRuleGroup(rB);

    if (isGroupA !== isGroupB) {
      return false;
    }

    if (isGroupA && isGroupB) {
      if (!areRuleGroupsEqual(rA, rB)) {
        return false;
      }
    } else if (!isGroupA && !isGroupB) {
      const leafA = rA as RuleType;
      const leafB = rB as RuleType;

      if (leafA.field !== leafB.field) {
        return false;
      }
      if (leafA.operator !== leafB.operator) {
        return false;
      }
      if (Boolean(leafA.disabled) !== Boolean(leafB.disabled)) {
        return false;
      }
      if (!areRuleValuesEqual(leafA.value, leafB.value)) {
        return false;
      }
    }
  }

  return true;
}

export function legacyVisibilityToRuleGroup(
  visibility: string,
  showClosed = false,
): RuleGroupType {
  if (visibility === "available") {
    return {
      combinator: "and",
      rules: [{ field: "availability", operator: "=", value: "available" }],
    };
  }
  if (visibility === "remaining") {
    return {
      combinator: "and",
      rules: [{ field: "availability", operator: "=", value: "remaining" }],
    };
  }
  if (visibility === "completed") {
    return {
      combinator: "and",
      rules: [
        showClosed
          ? { field: "lifecyclePhase", operator: "=", value: "final" }
          : { field: "status", operator: "=", value: "completed" },
      ],
    };
  }
  return {
    combinator: "and",
    rules: [],
  };
}
