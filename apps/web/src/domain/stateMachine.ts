import snapshotRules from "./taskTransitionRulesSnapshot.json";
import type {
  AnyEntityKind,
  AssetStatus,
  ContextStatus,
  DistributionStatus,
  ParticipantStatus,
  RealmEntity,
  Relationship,
  RoleTier,
  Task,
  TaskOperationName,
  TaskStatus,
  TaskTransitionRule,
} from "./types";

export type StatusCategory = "not_started" | "active" | "done" | "closed";

export const STATUS_CATEGORY_ORDER: readonly StatusCategory[] = [
  "not_started",
  "active",
  "done",
  "closed",
] as const;

export const STATUS_CATEGORY_LABELS: Record<StatusCategory, string> = {
  not_started: "Not Started",
  active: "Active",
  done: "Done",
  closed: "Closed",
};

export type TaskLifecyclePhase = "initial" | "active" | "suspended" | "final";

export const TASK_LIFECYCLE_PHASE_ORDER_ASC: readonly TaskLifecyclePhase[] = [
  "initial",
  "active",
  "suspended",
  "final",
] as const;

export const TASK_LIFECYCLE_PHASE_ORDER_DESC: readonly TaskLifecyclePhase[] = [
  "final",
  "active",
  "suspended",
  "initial",
] as const;

export const TASK_LIFECYCLE_PHASE_LABELS: Record<TaskLifecyclePhase, string> = {
  initial: "Initial",
  active: "Active",
  suspended: "Suspended",
  final: "Final",
};

export const TASK_STATUSES_BY_PHASE: Record<
  TaskLifecyclePhase,
  readonly TaskStatus[]
> = {
  initial: ["created"],
  active: ["ready", "reserved", "in_progress"],
  suspended: ["suspended_ready", "suspended_reserved", "suspended_in_progress"],
  final: ["completed", "failed", "error", "exited", "obsolete"],
};

export function getTaskLifecyclePhase(status: TaskStatus): TaskLifecyclePhase {
  switch (status) {
    case "created":
      return "initial";
    case "ready":
    case "reserved":
    case "in_progress":
      return "active";
    case "suspended_ready":
    case "suspended_reserved":
    case "suspended_in_progress":
      return "suspended";
    case "completed":
    case "failed":
    case "error":
    case "exited":
    case "obsolete":
      return "final";
  }
}

const STATUS_CATEGORY_MAP: Record<
  AnyEntityKind,
  Record<string, StatusCategory>
> = {
  task: {
    created: "not_started",
    ready: "not_started",
    reserved: "active",
    in_progress: "active",
    suspended_ready: "active",
    suspended_reserved: "active",
    suspended_in_progress: "active",
    completed: "done",
    failed: "closed",
    error: "closed",
    exited: "closed",
    obsolete: "closed",
  },
  asset: {
    draft: "not_started",
    in_progress: "active",
    in_review: "active",
    approved: "done",
    published: "done",
    archived: "closed",
  },
  context: {
    planned: "not_started",
    active: "active",
    locked: "active",
    completed: "done",
    archived: "closed",
  },
  participant: {
    active: "active",
    inactive: "not_started",
    archived: "closed",
  },
  creative_work: {
    draft: "not_started",
    active: "active",
    archived: "closed",
  },
  omc_entity: {
    draft: "not_started",
    active: "active",
    archived: "closed",
  },
  distribution_channel: {
    planned: "not_started",
    submitted: "active",
    live: "done",
    deprecated: "closed",
    archived: "closed",
  },
  document: {
    draft: "not_started",
    active: "active",
    archived: "closed",
  },
};

export function getStatusCategory(
  kind: AnyEntityKind,
  status: string,
): StatusCategory {
  return STATUS_CATEGORY_MAP[kind][status] ?? "active";
}

export const STATUS_OPTIONS_BY_KIND: Record<AnyEntityKind, readonly string[]> =
  {
    asset: [
      "draft",
      "in_progress",
      "in_review",
      "approved",
      "published",
      "archived",
    ],
    task: [
      "created",
      "ready",
      "reserved",
      "in_progress",
      "suspended_ready",
      "suspended_reserved",
      "suspended_in_progress",
      "completed",
      "failed",
      "error",
      "exited",
      "obsolete",
    ],
    context: ["planned", "active", "locked", "completed", "archived"],
    participant: ["active", "inactive", "archived"],
    creative_work: ["draft", "active", "archived"],
    omc_entity: ["draft", "active", "archived"],
    distribution_channel: [
      "planned",
      "submitted",
      "live",
      "deprecated",
      "archived",
    ],
    document: ["draft", "active", "archived"],
  };

const ROLE_RANK: Record<RoleTier, number> = {
  studio_anon: 0,
  studio_artist: 1,
  studio_director: 2,
  studio_admin: 3,
};

export function hasRoleAtLeast(role: RoleTier, required: RoleTier): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[required];
}

export interface TransitionContext {
  role: RoleTier;
  sub: string | null;
  actorId: string | null;
  entity: RealmEntity;
}

function isArtistOwnerOrAssignee(ctx: TransitionContext): boolean {
  if (ctx.sub && ctx.entity.createdBy === ctx.sub) {
    return true;
  }
  if (
    ctx.entity.entityKind === "task" &&
    ctx.actorId &&
    ctx.entity.assigneeId === ctx.actorId
  ) {
    return true;
  }
  return false;
}

export function canTransitionStatus(
  ctx: TransitionContext,
  toStatus: string,
): { allowed: boolean; reason?: string } {
  const fromStatus = ctx.entity.status;
  if (fromStatus === toStatus) {
    return { allowed: true };
  }

  if (ctx.role === "studio_anon") {
    return { allowed: false, reason: "访客角色无权变更状态" };
  }

  const kind = ctx.entity.entityKind;

  if (kind === "asset") {
    const validTargets = getAssetTargets(fromStatus as AssetStatus);
    if (!validTargets.includes(toStatus as AssetStatus)) {
      return {
        allowed: false,
        reason: `Asset 不允许从 ${fromStatus} 转换到 ${toStatus}`,
      };
    }
    if (fromStatus === "archived" && toStatus === "draft") {
      return ctx.role === "studio_admin"
        ? { allowed: true }
        : {
            allowed: false,
            reason: "仅 studio_admin 可将 archived 资产恢复为 draft",
          };
    }
    if (
      (fromStatus === "draft" && toStatus === "in_progress") ||
      (fromStatus === "in_progress" && toStatus === "in_review")
    ) {
      if (
        hasRoleAtLeast(ctx.role, "studio_director") ||
        isArtistOwnerOrAssignee(ctx)
      ) {
        return { allowed: true };
      }
      return { allowed: false, reason: "studio_artist 仅可推进自己创建的资产" };
    }
    if (hasRoleAtLeast(ctx.role, "studio_director")) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: "需要 studio_director 或 studio_admin 权限",
    };
  }

  if (kind === "task") {
    return {
      allowed: false,
      reason: "Task 状态仅可通过 WS-HumanTask 合法操作变更",
    };
  }

  if (kind === "context") {
    const allowedStatuses =
      STATUS_OPTIONS_BY_KIND.context as readonly ContextStatus[];
    if (!allowedStatuses.includes(toStatus as ContextStatus)) {
      return { allowed: false, reason: `无效 Context 状态: ${toStatus}` };
    }
    return hasRoleAtLeast(ctx.role, "studio_director")
      ? { allowed: true }
      : {
          allowed: false,
          reason: "Context 状态变更需要 studio_director 或 studio_admin",
        };
  }

  if (kind === "distribution_channel") {
    const allowedStatuses =
      STATUS_OPTIONS_BY_KIND.distribution_channel as readonly DistributionStatus[];
    if (!allowedStatuses.includes(toStatus as DistributionStatus)) {
      return { allowed: false, reason: `无效 Distribution 状态: ${toStatus}` };
    }
    return hasRoleAtLeast(ctx.role, "studio_director")
      ? { allowed: true }
      : {
          allowed: false,
          reason: "分发渠道状态变更需要 studio_director 或 studio_admin",
        };
  }

  if (kind === "document") {
    const allowedStatuses =
      STATUS_OPTIONS_BY_KIND.document as readonly string[];
    if (!allowedStatuses.includes(toStatus)) {
      return { allowed: false, reason: `无效 Document 状态: ${toStatus}` };
    }
    if (
      hasRoleAtLeast(ctx.role, "studio_director") ||
      isArtistOwnerOrAssignee(ctx)
    ) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: "studio_artist 仅可变更自己创建的文档状态",
    };
  }

  const participantStatuses =
    STATUS_OPTIONS_BY_KIND.participant as readonly ParticipantStatus[];
  if (!participantStatuses.includes(toStatus as ParticipantStatus)) {
    return { allowed: false, reason: `无效 Participant 状态: ${toStatus}` };
  }
  return ctx.role === "studio_admin"
    ? { allowed: true }
    : { allowed: false, reason: "Participant 状态变更仅限 studio_admin" };
}

function getAssetTargets(from: AssetStatus): AssetStatus[] {
  switch (from) {
    case "draft":
      return ["in_progress", "archived"];
    case "in_progress":
      return ["in_review", "archived"];
    case "in_review":
      return ["approved", "in_progress", "archived"];
    case "approved":
      return ["published", "in_progress", "archived"];
    case "published":
      return ["archived"];
    case "archived":
      return ["draft"];
  }
}

export function isTerminalTaskStatus(status: TaskStatus): boolean {
  return (
    status === "completed" ||
    status === "failed" ||
    status === "error" ||
    status === "exited" ||
    status === "obsolete"
  );
}

export interface TaskOperationContext {
  role: RoleTier;
  sub: string | null;
  actorId: string | null;
  task: Task;
  relationships: readonly Relationship[];
}

export interface TaskOperationDescriptor {
  key: string;
  operation: TaskOperationName;
  label: string;
  group: "lifecycle" | "coordination" | "exception" | "review";
  actionScope: "status" | "owner";
  targetStatus?: TaskStatus | undefined;
  color:
    | "magenta"
    | "orange"
    | "yellow"
    | "brown"
    | "cyan"
    | "green"
    | "blue"
    | "red"
    | "default";
  iconName:
    | "Lightning"
    | "UserPlus"
    | "HandGrabbing"
    | "Play"
    | "Stop"
    | "UserMinus"
    | "Pause"
    | "Clock"
    | "PlayCircle"
    | "CheckCircle"
    | "PaperPlaneTilt"
    | "SealCheck"
    | "ArrowCounterClockwise"
    | "UserSwitch"
    | "ShareFat"
    | "WarningCircle"
    | "SkipForward"
    | "Prohibit"
    | "WarningOctagon";
  targetStatusLabel?: string | undefined;
  specSection: string;
  specDescription: string;
  requiresInput: boolean;
  isForwardAction: boolean;
  uiSortOrder: number;
  disabled?: boolean;
  disabledReason?: string;
  authorizedBy?: string | undefined;
}

export interface TaskOperationUiMeta {
  label: string;
  group: TaskOperationDescriptor["group"];
  iconName: TaskOperationDescriptor["iconName"];
  color: TaskOperationDescriptor["color"];
  actionScope: "status" | "owner";
  isForwardAction: boolean;
  uiSortOrder: number;
  requiresInput: boolean;
  defaultTargetStatus?: TaskStatus;
  defaultTargetStatusLabel?: string;
  specSection: string;
  specDescription: string;
}

export type TaskOperationSpecMeta = TaskOperationUiMeta;

export const OPERATION_UI_META: Record<TaskOperationName, TaskOperationUiMeta> =
  {
    activate: {
      label: "Activate",
      group: "lifecycle",
      iconName: "Lightning",
      color: "magenta",
      actionScope: "status",
      isForwardAction: true,
      uiSortOrder: 10,
      requiresInput: false,
      defaultTargetStatus: "ready",
      defaultTargetStatusLabel: "Ready",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription: "Activate the task, i.e. set the task to status Ready.",
    },
    resume: {
      label: "Resume",
      group: "lifecycle",
      iconName: "PlayCircle",
      color: "yellow",
      actionScope: "status",
      isForwardAction: true,
      uiSortOrder: 12,
      requiresInput: false,
      defaultTargetStatusLabel: "Active",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription: "Resume a suspended task.",
    },
    start: {
      label: "Start",
      group: "lifecycle",
      iconName: "Play",
      color: "yellow",
      actionScope: "status",
      isForwardAction: true,
      uiSortOrder: 15,
      requiresInput: false,
      defaultTargetStatus: "in_progress",
      defaultTargetStatusLabel: "In Progress",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription:
        "Start the execution of the task, i.e. set the task to status InProgress.",
    },
    approve_review: {
      label: "Approve Review",
      group: "review",
      iconName: "SealCheck",
      color: "blue",
      actionScope: "status",
      isForwardAction: true,
      uiSortOrder: 16,
      requiresInput: false,
      defaultTargetStatus: "completed",
      defaultTargetStatusLabel: "Completed",
      specSection: "Realm Review Loop · §7.1.1 complete",
      specDescription:
        "Approves the work and finishes this Review task in status Completed.",
    },
    complete: {
      label: "Complete",
      group: "lifecycle",
      iconName: "CheckCircle",
      color: "green",
      actionScope: "status",
      isForwardAction: true,
      uiSortOrder: 18,
      requiresInput: false,
      defaultTargetStatus: "completed",
      defaultTargetStatusLabel: "Completed",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription: "Execution of the task finished successfully.",
    },
    nominate: {
      label: "Nominate",
      group: "coordination",
      iconName: "UserPlus",
      color: "orange",
      actionScope: "owner",
      isForwardAction: false,
      uiSortOrder: 20,
      requiresInput: true,
      defaultTargetStatus: "reserved",
      defaultTargetStatusLabel: "Reserved / Ready",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription:
        "Nominate an organization entity to process the task. If nominated to one person the state is Reserved; if several people, Ready.",
    },
    complete_and_request_review: {
      label: "Complete & Review",
      group: "review",
      iconName: "PaperPlaneTilt",
      color: "cyan",
      actionScope: "status",
      isForwardAction: false,
      uiSortOrder: 22,
      requiresInput: true,
      defaultTargetStatus: "completed",
      defaultTargetStatusLabel: "Completed + Review",
      specSection: "Realm Review Loop · §7.1.1 complete",
      specDescription:
        "Completes this task (WS-HumanTask complete) and spawns a linked Review task for sign-off.",
    },
    reject_review: {
      label: "Reject & Rework",
      group: "review",
      iconName: "ArrowCounterClockwise",
      color: "red",
      actionScope: "status",
      isForwardAction: false,
      uiSortOrder: 24,
      requiresInput: true,
      defaultTargetStatus: "completed",
      defaultTargetStatusLabel: "Completed + Rework",
      specSection: "Realm Review Loop · §7.1.1 complete",
      specDescription:
        "Records rejection feedback on this Review task and spawns a linked Rework task.",
    },
    claim: {
      label: "Claim",
      group: "coordination",
      iconName: "HandGrabbing",
      color: "orange",
      actionScope: "owner",
      isForwardAction: false,
      uiSortOrder: 25,
      requiresInput: false,
      defaultTargetStatus: "reserved",
      defaultTargetStatusLabel: "Reserved",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription:
        "Claim responsibility for a task, i.e. set the task to status Reserved.",
    },
    stop: {
      label: "Stop",
      group: "lifecycle",
      iconName: "Stop",
      color: "orange",
      actionScope: "status",
      isForwardAction: false,
      uiSortOrder: 30,
      requiresInput: false,
      defaultTargetStatus: "reserved",
      defaultTargetStatusLabel: "Reserved",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription:
        "Cancel/stop the processing of the task. The task returns to the Reserved state.",
    },
    release: {
      label: "Release",
      group: "coordination",
      iconName: "UserMinus",
      color: "magenta",
      actionScope: "owner",
      isForwardAction: false,
      uiSortOrder: 35,
      requiresInput: false,
      defaultTargetStatus: "ready",
      defaultTargetStatusLabel: "Ready",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription:
        "Release the task, i.e. set the task back to status Ready.",
    },
    suspend: {
      label: "Suspend",
      group: "lifecycle",
      iconName: "Pause",
      color: "brown",
      actionScope: "status",
      isForwardAction: false,
      uiSortOrder: 40,
      requiresInput: false,
      defaultTargetStatusLabel: "Suspended",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription: "Suspend the task.",
    },
    suspend_until: {
      label: "Suspend Until...",
      group: "lifecycle",
      iconName: "Clock",
      color: "brown",
      actionScope: "status",
      isForwardAction: false,
      uiSortOrder: 45,
      requiresInput: true,
      defaultTargetStatusLabel: "Suspended",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription:
        "Suspend the task for a given period of time or until a fixed point in time.",
    },
    delegate: {
      label: "Delegate",
      group: "coordination",
      iconName: "UserSwitch",
      color: "orange",
      actionScope: "owner",
      isForwardAction: false,
      uiSortOrder: 50,
      requiresInput: true,
      defaultTargetStatus: "reserved",
      defaultTargetStatusLabel: "Reserved",
      specSection: "WS-HumanTask 1.1 · §4.10.2 / §7.1.1",
      specDescription:
        "Delegate a task to another user, making that user the actual owner and transitioning the task to Reserved.",
    },
    forward: {
      label: "Forward",
      group: "coordination",
      iconName: "ShareFat",
      color: "magenta",
      actionScope: "owner",
      isForwardAction: false,
      uiSortOrder: 55,
      requiresInput: true,
      defaultTargetStatus: "ready",
      defaultTargetStatusLabel: "Ready",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription:
        "Forward the task to another organization entity. The task returns to Ready.",
    },
    fail: {
      label: "Fail",
      group: "exception",
      iconName: "WarningCircle",
      color: "red",
      actionScope: "status",
      isForwardAction: false,
      uiSortOrder: 60,
      requiresInput: true,
      defaultTargetStatus: "failed",
      defaultTargetStatusLabel: "Failed",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription: "Execution of the task fails and a fault is returned.",
    },
    skip: {
      label: "Skip",
      group: "exception",
      iconName: "SkipForward",
      color: "default",
      actionScope: "status",
      isForwardAction: false,
      uiSortOrder: 65,
      requiresInput: true,
      defaultTargetStatus: "obsolete",
      defaultTargetStatusLabel: "Obsolete",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription:
        "Skip the task. If the task is not skipable then illegalOperationFault is returned.",
    },
    exit: {
      label: "Exit",
      group: "exception",
      iconName: "Prohibit",
      color: "red",
      actionScope: "status",
      isForwardAction: false,
      uiSortOrder: 70,
      requiresInput: true,
      defaultTargetStatus: "exited",
      defaultTargetStatusLabel: "Exited",
      specSection: "WS-HumanTask 1.1 · §8",
      specDescription:
        "End the human task prematurely by transitioning it to terminal Exited status.",
    },
  };

export const TASK_OPERATION_SPEC_META: Record<string, TaskOperationUiMeta> =
  OPERATION_UI_META;

export const DEFAULT_HUMAN_TRANSITION_RULES =
  snapshotRules as readonly TaskTransitionRule[];

const STATUS_LABEL_MAP: Record<string, string> = {
  created: "Created",
  ready: "Ready",
  reserved: "Reserved",
  in_progress: "In Progress",
  suspended_ready: "Suspended (Ready)",
  suspended_reserved: "Suspended (Reserved)",
  suspended_in_progress: "Suspended (In Progress)",
  completed: "Completed",
  failed: "Failed",
  error: "Error",
  exited: "Exited",
  obsolete: "Obsolete",
};

function resolveCallerRoles(ctx: TaskOperationContext): Set<string> {
  const roles = new Set<string>();
  const { role, sub, actorId, task, relationships } = ctx;

  if (hasRoleAtLeast(role, "studio_director")) {
    roles.add("business_admin");
  }

  const isExcluded =
    actorId != null &&
    relationships.some(
      (r) =>
        r.relationshipType === "EXCLUDED_OWNER" &&
        r.sourceId === task.id &&
        r.targetId === actorId,
    );

  if (actorId != null && task.assigneeId === actorId) {
    roles.add("actual_owner");
  }

  if (!isExcluded && actorId != null) {
    const explicitPool = relationships.filter(
      (r) => r.relationshipType === "POTENTIAL_OWNER" && r.sourceId === task.id,
    );
    const isPotential =
      explicitPool.length > 0
        ? explicitPool.some((r) => r.targetId === actorId)
        : true;
    if (isPotential) {
      roles.add("potential_owner");
    }
  }

  if (
    (sub != null && task.createdBy === sub) ||
    (actorId != null &&
      relationships.some(
        (r) =>
          (r.relationshipType as string) === "INITIATOR" &&
          r.sourceId === task.id &&
          r.targetId === actorId,
      ))
  ) {
    roles.add("initiator");
  }

  if (
    actorId != null &&
    relationships.some(
      (r) =>
        (r.relationshipType as string) === "STAKEHOLDER" &&
        r.sourceId === task.id &&
        r.targetId === actorId,
    )
  ) {
    roles.add("stakeholder");
  }

  return roles;
}

export function evaluateAvailableTaskOperations(
  rules: readonly TaskTransitionRule[],
  ctx: TaskOperationContext,
): TaskOperationDescriptor[] {
  if (
    !hasRoleAtLeast(ctx.role, "studio_artist") ||
    isTerminalTaskStatus(ctx.task.status)
  ) {
    return [];
  }

  const callerRoles = resolveCallerRoles(ctx);
  const isReviewTask =
    ctx.task.hasTaskFunctionalClass === "https://lynmio.com/ontology/review" ||
    Boolean(ctx.task.customData?.is_review);

  return rules
    .filter((rule) => {
      if (rule.actorKind !== "human") return false;
      if (rule.fromStatus !== ctx.task.status) return false;
      if (rule.requiresSkipable && !ctx.task.isSkipable) return false;
      if (!rule.allowedRoles.some((r) => callerRoles.has(r))) return false;
      if (
        isReviewTask &&
        (rule.operationCode === "complete" ||
          rule.operationCode === "complete_and_request_review")
      ) {
        return false;
      }
      if (
        !isReviewTask &&
        (rule.operationCode === "approve_review" ||
          rule.operationCode === "reject_review")
      ) {
        return false;
      }
      return rule.operationCode in OPERATION_UI_META;
    })
    .map((rule): TaskOperationDescriptor => {
      const op = rule.operationCode as TaskOperationName;
      const meta = OPERATION_UI_META[op];
      const targetStatus =
        (rule.toStatus as TaskStatus | null) ?? meta.defaultTargetStatus;
      const matchedRoles = rule.allowedRoles.filter((r) => callerRoles.has(r));
      return {
        key: op,
        operation: op,
        label: meta.label,
        group: meta.group,
        actionScope: meta.actionScope,
        targetStatus,
        color: meta.color,
        iconName: meta.iconName,
        targetStatusLabel:
          (targetStatus ? STATUS_LABEL_MAP[targetStatus] : undefined) ??
          meta.defaultTargetStatusLabel,
        specSection: meta.specSection,
        specDescription: meta.specDescription,
        requiresInput: meta.requiresInput,
        isForwardAction: meta.isForwardAction,
        uiSortOrder: meta.uiSortOrder,
        authorizedBy: matchedRoles.join(", ") || undefined,
      };
    })
    .sort((a, b) => a.uiSortOrder - b.uiSortOrder);
}

export function getAvailableTaskOperations(
  ctx: TaskOperationContext,
  rules: readonly TaskTransitionRule[] = DEFAULT_HUMAN_TRANSITION_RULES,
): TaskOperationDescriptor[] {
  return evaluateAvailableTaskOperations(rules, ctx);
}

export function getAllowedNextStatuses(ctx: TransitionContext): string[] {
  const candidates = STATUS_OPTIONS_BY_KIND[ctx.entity.entityKind];
  return candidates.filter(
    (candidate) =>
      candidate !== ctx.entity.status &&
      canTransitionStatus(ctx, candidate).allowed,
  );
}

export function canEditEntity(ctx: TransitionContext): boolean {
  if (ctx.role === "studio_anon") {
    return false;
  }
  if (ctx.role === "studio_admin") {
    return true;
  }
  if (ctx.entity.entityKind === "participant") {
    return false;
  }
  if (hasRoleAtLeast(ctx.role, "studio_director")) {
    return true;
  }
  if (
    ctx.entity.entityKind === "context" ||
    ctx.entity.entityKind === "distribution_channel"
  ) {
    return false;
  }
  return isArtistOwnerOrAssignee(ctx);
}
