import type {
  AssetStatus,
  ContextStatus,
  DistributionStatus,
  EntityKind,
  ParticipantStatus,
  RealmEntity,
  Relationship,
  RoleTier,
  Task,
  TaskOperationName,
  TaskStatus,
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
  EntityKind,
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
  distribution_channel: {
    planned: "not_started",
    submitted: "active",
    live: "done",
    deprecated: "closed",
    archived: "closed",
  },
  participant: {
    active: "active",
    inactive: "not_started",
    archived: "closed",
  },
  document: {
    draft: "not_started",
    active: "active",
    archived: "closed",
  },
};

export function getStatusCategory(
  kind: EntityKind,
  status: string,
): StatusCategory {
  return STATUS_CATEGORY_MAP[kind][status] ?? "active";
}

export const STATUS_OPTIONS_BY_KIND: Record<EntityKind, readonly string[]> = {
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
  actionScope: "status" | "owner" | "protocol";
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
  disabled?: boolean;
  disabledReason?: string;
  authorizedBy?: string | undefined;
}

export interface TaskOperationSpecMeta {
  iconName: TaskOperationDescriptor["iconName"];
  color: TaskOperationDescriptor["color"];
  actionScope: "status" | "owner" | "protocol";
  defaultTargetStatus?: TaskStatus;
  defaultTargetStatusLabel?: string;
  specSection: string;
  specDescription: string;
}

export const TASK_OPERATION_SPEC_META: Record<string, TaskOperationSpecMeta> = {
  activate: {
    iconName: "Lightning",
    color: "magenta",
    actionScope: "status",
    defaultTargetStatus: "ready",
    defaultTargetStatusLabel: "Ready",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription: "Activate the task, i.e. set the task to status Ready.",
  },
  nominate: {
    iconName: "UserPlus",
    color: "orange",
    actionScope: "owner",
    defaultTargetStatus: "reserved",
    defaultTargetStatusLabel: "Reserved / Ready",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription:
      "Nominate an organization entity to process the task. If it is nominated to one person then the new state of the task is Reserved. If it is nominated to several people then the new state of the task is Ready.",
  },
  claim: {
    iconName: "HandGrabbing",
    color: "orange",
    actionScope: "owner",
    defaultTargetStatus: "reserved",
    defaultTargetStatusLabel: "Reserved",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription:
      "Claim responsibility for a task, i.e. set the task to status Reserved.",
  },
  start: {
    iconName: "Play",
    color: "yellow",
    actionScope: "status",
    defaultTargetStatus: "in_progress",
    defaultTargetStatusLabel: "In Progress",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription:
      "Start the execution of the task, i.e. set the task to status InProgress.",
  },
  stop: {
    iconName: "Stop",
    color: "orange",
    actionScope: "status",
    defaultTargetStatus: "reserved",
    defaultTargetStatusLabel: "Reserved",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription:
      "Cancel/stop the processing of the task. The task returns to the Reserved state.",
  },
  release: {
    iconName: "UserMinus",
    color: "magenta",
    actionScope: "owner",
    defaultTargetStatus: "ready",
    defaultTargetStatusLabel: "Ready",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription:
      "Release the task, i.e. set the task back to status Ready.",
  },
  suspend: {
    iconName: "Pause",
    color: "brown",
    actionScope: "status",
    defaultTargetStatusLabel: "Suspended",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription: "Suspend the task.",
  },
  suspend_until: {
    iconName: "Clock",
    color: "brown",
    actionScope: "status",
    defaultTargetStatusLabel: "Suspended",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription:
      "Suspend the task for a given period of time or until a fixed point in time.",
  },
  resume: {
    iconName: "PlayCircle",
    color: "yellow",
    actionScope: "status",
    defaultTargetStatusLabel: "In Progress",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription: "Resume a suspended task.",
  },
  complete: {
    iconName: "CheckCircle",
    color: "green",
    actionScope: "status",
    defaultTargetStatus: "completed",
    defaultTargetStatusLabel: "Completed",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription: "Execution of the task finished successfully.",
  },
  complete_and_request_review: {
    iconName: "PaperPlaneTilt",
    color: "cyan",
    actionScope: "status",
    defaultTargetStatus: "completed",
    defaultTargetStatusLabel: "Completed + Review",
    specSection: "Realm Review Loop · §7.1.1 complete",
    specDescription:
      "Completes this task (WS-HumanTask complete) and spawns a linked Review task for sign-off.",
  },
  complete_review_approve: {
    iconName: "SealCheck",
    color: "blue",
    actionScope: "status",
    defaultTargetStatus: "completed",
    defaultTargetStatusLabel: "Completed",
    specSection: "Realm Review Loop · §7.1.1 complete",
    specDescription:
      "Approves the work and finishes this Review task in status Completed.",
  },
  complete_review_reject: {
    iconName: "ArrowCounterClockwise",
    color: "red",
    actionScope: "status",
    defaultTargetStatus: "completed",
    defaultTargetStatusLabel: "Completed + Rework",
    specSection: "Realm Review Loop · §7.1.1 complete",
    specDescription:
      "Records rejection feedback on this Review task and spawns a linked Rework task.",
  },
  delegate: {
    iconName: "UserSwitch",
    color: "orange",
    actionScope: "owner",
    defaultTargetStatus: "reserved",
    defaultTargetStatusLabel: "Reserved",
    specSection: "WS-HumanTask 1.1 · §4.10.2 / §7.1.1",
    specDescription:
      "Task's potential owners, actual owner or business administrator can delegate a task to another user, making that user the actual owner of the task, and also adding her to the list of potential owners in case she is not, yet. A task can be delegated when it is in an active state (Ready, Reserved, InProgress), and transitions the task into the Reserved state.",
  },
  forward: {
    iconName: "ShareFat",
    color: "magenta",
    actionScope: "owner",
    defaultTargetStatus: "ready",
    defaultTargetStatusLabel: "Ready",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription:
      "Forward the task to another organization entity. The WS-HumanTask Client MUST specify the receiving organizational entity.",
  },
  fail: {
    iconName: "WarningCircle",
    color: "red",
    actionScope: "status",
    defaultTargetStatus: "failed",
    defaultTargetStatusLabel: "Failed",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription: "Execution of the task fails and a fault is returned.",
  },
  skip: {
    iconName: "SkipForward",
    color: "default",
    actionScope: "status",
    defaultTargetStatus: "obsolete",
    defaultTargetStatusLabel: "Obsolete",
    specSection: "WS-HumanTask 1.1 · §7.1.1",
    specDescription:
      "Skip the task. If the task is not skipable then the fault hta:illegalOperationFault MUST be returned.",
  },
  protocol_exit: {
    iconName: "Prohibit",
    color: "red",
    actionScope: "protocol",
    defaultTargetStatus: "exited",
    defaultTargetStatusLabel: "Exited",
    specSection: "WS-HumanTask 1.1 · §8",
    specDescription:
      "If the WS-HumanTask Parent needs to end prematurely before the invoked human task has been completed, it MUST send an exit coordination protocol message to the WS-HumanTask Processor causing the WS-HumanTask Processor to end its processing.",
  },
  protocol_error: {
    iconName: "WarningOctagon",
    color: "red",
    actionScope: "protocol",
    defaultTargetStatus: "error",
    defaultTargetStatusLabel: "Error",
    specSection: "WS-HumanTask 1.1 · §8",
    specDescription:
      "If the task experiences a non-recoverable error protocol message fault MUST be sent and the task moved to state Error.",
  },
};

export function getAvailableTaskOperations(
  ctx: TaskOperationContext,
): TaskOperationDescriptor[] {
  if (!hasRoleAtLeast(ctx.role, "studio_artist")) {
    return [];
  }

  const { task, role, actorId, relationships } = ctx;
  const status = task.status;

  if (isTerminalTaskStatus(status)) {
    return [];
  }

  const isAdmin = hasRoleAtLeast(role, "studio_director");
  const isActualOwner = actorId !== null && task.assigneeId === actorId;
  const isInitiator =
    (ctx.sub !== null && task.createdBy === ctx.sub) ||
    (actorId !== null && task.createdBy === actorId);

  const isExcludedOwner =
    actorId !== null &&
    relationships.some(
      (r) =>
        r.relationshipType === "EXCLUDED_OWNER" &&
        ((r.sourceId === task.id && r.targetId === actorId) ||
          (r.targetId === task.id && r.sourceId === actorId)),
    );

  const potentialOwnerEdges = relationships.filter(
    (r) =>
      r.relationshipType === "POTENTIAL_OWNER" &&
      (r.sourceId === task.id || r.targetId === task.id),
  );

  let isPotentialOwner = false;
  if (!isExcludedOwner) {
    if (potentialOwnerEdges.length === 0) {
      isPotentialOwner = true;
    } else if (actorId !== null) {
      isPotentialOwner = potentialOwnerEdges.some(
        (r) => r.sourceId === actorId || r.targetId === actorId,
      );
    }
  }

  const adminRoleLabel =
    role === "studio_admin"
      ? "Business Administrator (studio_admin)"
      : "Business Administrator (studio_director)";
  const potentialOwnerLabel =
    potentialOwnerEdges.length === 0
      ? "Potential Owner (Open Pool)"
      : "Potential Owner";

  const getReadyCoordRoles = () => {
    const matched: string[] = [];
    if (isPotentialOwner) matched.push(potentialOwnerLabel);
    if (isAdmin) matched.push(adminRoleLabel);
    return matched.join(" · ");
  };

  const getOwnerAdminRoles = () => {
    const matched: string[] = [];
    if (isActualOwner) matched.push("Actual Owner");
    if (isAdmin) matched.push(adminRoleLabel);
    return matched.join(" · ");
  };

  const getSkipRoles = () => {
    const matched: string[] = [];
    if (isInitiator) matched.push("Task Initiator");
    if (isActualOwner) matched.push("Actual Owner");
    if (isAdmin) matched.push(adminRoleLabel);
    return matched.join(" · ");
  };

  const ops: TaskOperationDescriptor[] = [];
  const addOp = (
    op: Omit<
      TaskOperationDescriptor,
      | "key"
      | "specSection"
      | "specDescription"
      | "iconName"
      | "color"
      | "actionScope"
    > & {
      key?: string;
      actionScope?: TaskOperationDescriptor["actionScope"];
      targetStatus?: TaskStatus;
      color?: TaskOperationDescriptor["color"];
      iconName?: TaskOperationDescriptor["iconName"];
      targetStatusLabel?: string;
      specSection?: string;
      specDescription?: string;
    },
  ) => {
    const key = op.key ?? op.operation;
    const meta = TASK_OPERATION_SPEC_META[key];
    let targetStatus: TaskStatus | undefined =
      op.targetStatus ?? meta?.defaultTargetStatus;
    let targetStatusLabel =
      op.targetStatusLabel ?? meta?.defaultTargetStatusLabel;

    if (op.operation === "suspend") {
      if (status === "ready") {
        targetStatus = "suspended_ready";
        targetStatusLabel = "Suspended";
      } else if (status === "reserved") {
        targetStatus = "suspended_reserved";
        targetStatusLabel = "Suspended";
      } else if (status === "in_progress") {
        targetStatus = "suspended_in_progress";
        targetStatusLabel = "Suspended";
      }
    } else if (op.operation === "resume") {
      if (status === "suspended_ready") {
        targetStatus = "ready";
        targetStatusLabel = "Ready";
      } else if (status === "suspended_reserved") {
        targetStatus = "reserved";
        targetStatusLabel = "Reserved";
      } else if (status === "suspended_in_progress") {
        targetStatus = "in_progress";
        targetStatusLabel = "In Progress";
      }
    }

    const actionScope = op.actionScope ?? meta?.actionScope ?? "status";

    ops.push({
      ...op,
      key,
      actionScope,
      ...(targetStatus !== undefined ? { targetStatus } : {}),
      color: op.color ?? meta?.color ?? "default",
      iconName: op.iconName ?? meta?.iconName ?? "Play",
      ...(targetStatusLabel ? { targetStatusLabel } : {}),
      specSection: op.specSection ?? meta?.specSection ?? "WS-HumanTask 1.1",
      specDescription: op.specDescription ?? meta?.specDescription ?? "",
      ...(op.authorizedBy ? { authorizedBy: op.authorizedBy } : {}),
    });
  };

  switch (status) {
    case "created": {
      if (isAdmin) {
        addOp({
          operation: "activate",
          label: "Activate",
          group: "coordination",
          color: "magenta",
          iconName: "Lightning",
          requiresInput: false,
          authorizedBy: adminRoleLabel,
        });
        addOp({
          operation: "nominate",
          label: "Nominate",
          group: "coordination",
          color: "orange",
          iconName: "UserPlus",
          requiresInput: true,
          authorizedBy: adminRoleLabel,
        });
      }
      if (task.isSkipable && (isInitiator || isAdmin)) {
        addOp({
          operation: "skip",
          label: "Skip",
          group: "exception",
          color: "default",
          iconName: "SkipForward",
          requiresInput: true,
          authorizedBy: getSkipRoles(),
        });
      }
      break;
    }

    case "ready": {
      if (isPotentialOwner) {
        addOp({
          operation: "claim",
          label: "Claim",
          group: "lifecycle",
          color: "orange",
          iconName: "HandGrabbing",
          requiresInput: false,
          authorizedBy: potentialOwnerLabel,
        });
        addOp({
          operation: "start",
          label: "Start",
          group: "lifecycle",
          color: "yellow",
          iconName: "Play",
          requiresInput: false,
          authorizedBy: potentialOwnerLabel,
        });
      }
      if (isPotentialOwner || isAdmin) {
        addOp({
          operation: "suspend",
          label: "Suspend",
          group: "lifecycle",
          color: "brown",
          iconName: "Pause",
          targetStatus: "suspended_ready",
          targetStatusLabel: "Suspended",
          specDescription: "Suspend the task.",
          requiresInput: false,
          authorizedBy: getReadyCoordRoles(),
        });
        addOp({
          key: "suspend_until",
          operation: "suspend",
          label: "Until",
          group: "lifecycle",
          actionScope: "status",
          color: "brown",
          iconName: "Clock",
          targetStatus: "suspended_ready",
          targetStatusLabel: "Suspended",
          requiresInput: true,
          authorizedBy: getReadyCoordRoles(),
        });
        addOp({
          operation: "delegate",
          label: "Delegate",
          group: "coordination",
          color: "orange",
          iconName: "UserSwitch",
          requiresInput: true,
          authorizedBy: getReadyCoordRoles(),
        });
        addOp({
          operation: "forward",
          label: "Forward",
          group: "coordination",
          color: "magenta",
          iconName: "ShareFat",
          requiresInput: true,
          authorizedBy: getReadyCoordRoles(),
        });
      }
      if (task.isSkipable && (isInitiator || isAdmin)) {
        addOp({
          operation: "skip",
          label: "Skip",
          group: "exception",
          color: "default",
          iconName: "SkipForward",
          requiresInput: true,
          authorizedBy: getSkipRoles(),
        });
      }
      break;
    }

    case "reserved": {
      if (isActualOwner) {
        addOp({
          operation: "start",
          label: "Start",
          group: "lifecycle",
          color: "yellow",
          iconName: "Play",
          requiresInput: false,
          authorizedBy: "Actual Owner",
        });
      }
      if (isActualOwner || isAdmin) {
        addOp({
          operation: "release",
          label: "Release",
          group: "lifecycle",
          color: "magenta",
          iconName: "UserMinus",
          requiresInput: false,
          authorizedBy: getOwnerAdminRoles(),
        });
        addOp({
          operation: "suspend",
          label: "Suspend",
          group: "lifecycle",
          color: "brown",
          iconName: "Pause",
          targetStatus: "suspended_reserved",
          targetStatusLabel: "Suspended",
          specDescription: "Suspend the task.",
          requiresInput: false,
          authorizedBy: getOwnerAdminRoles(),
        });
        addOp({
          key: "suspend_until",
          operation: "suspend",
          label: "Until",
          group: "lifecycle",
          actionScope: "status",
          color: "brown",
          iconName: "Clock",
          targetStatus: "suspended_reserved",
          targetStatusLabel: "Suspended",
          requiresInput: true,
          authorizedBy: getOwnerAdminRoles(),
        });
        addOp({
          operation: "delegate",
          label: "Delegate",
          group: "coordination",
          color: "orange",
          iconName: "UserSwitch",
          requiresInput: true,
          authorizedBy: getOwnerAdminRoles(),
        });
        addOp({
          operation: "forward",
          label: "Forward",
          group: "coordination",
          color: "magenta",
          iconName: "ShareFat",
          requiresInput: true,
          authorizedBy: getOwnerAdminRoles(),
        });
      }
      if (task.isSkipable && (isInitiator || isActualOwner || isAdmin)) {
        addOp({
          operation: "skip",
          label: "Skip",
          group: "exception",
          color: "default",
          iconName: "SkipForward",
          requiresInput: true,
          authorizedBy: getSkipRoles(),
        });
      }
      break;
    }

    case "in_progress": {
      if (task.taskFunctionalClass === "review") {
        if (isActualOwner) {
          addOp({
            key: "complete_review_approve",
            operation: "complete_review",
            label: "Approve",
            group: "review",
            color: "blue",
            iconName: "SealCheck",
            requiresInput: false,
            authorizedBy: "Actual Owner",
          });
          addOp({
            key: "complete_review_reject",
            operation: "complete_review",
            label: "Reject & Rework",
            group: "review",
            color: "red",
            iconName: "ArrowCounterClockwise",
            requiresInput: true,
            authorizedBy: "Actual Owner",
          });
        }
      } else {
        if (isActualOwner) {
          addOp({
            operation: "complete",
            label: "Complete",
            group: "lifecycle",
            color: "green",
            iconName: "CheckCircle",
            requiresInput: false,
            authorizedBy: "Actual Owner",
          });
          addOp({
            operation: "complete_and_request_review",
            label: "Complete & Request Review",
            group: "review",
            color: "cyan",
            iconName: "PaperPlaneTilt",
            requiresInput: true,
            authorizedBy: "Actual Owner",
          });
        }
      }

      if (isActualOwner) {
        addOp({
          operation: "stop",
          label: "Stop",
          group: "lifecycle",
          color: "orange",
          iconName: "Stop",
          requiresInput: false,
          authorizedBy: "Actual Owner",
        });
      }

      if (isActualOwner || isAdmin) {
        addOp({
          operation: "release",
          label: "Release",
          group: "lifecycle",
          color: "magenta",
          iconName: "UserMinus",
          requiresInput: false,
          authorizedBy: getOwnerAdminRoles(),
        });
        addOp({
          operation: "suspend",
          label: "Suspend",
          group: "lifecycle",
          color: "brown",
          iconName: "Pause",
          targetStatus: "suspended_in_progress",
          targetStatusLabel: "Suspended",
          specDescription: "Suspend the task.",
          requiresInput: false,
          authorizedBy: getOwnerAdminRoles(),
        });
        addOp({
          key: "suspend_until",
          operation: "suspend",
          label: "Until",
          group: "lifecycle",
          actionScope: "status",
          color: "brown",
          iconName: "Clock",
          targetStatus: "suspended_in_progress",
          targetStatusLabel: "Suspended",
          requiresInput: true,
          authorizedBy: getOwnerAdminRoles(),
        });
      }

      if (isActualOwner) {
        addOp({
          operation: "fail",
          label: "Fail",
          group: "exception",
          color: "red",
          iconName: "WarningCircle",
          requiresInput: true,
          authorizedBy: "Actual Owner",
        });
      }

      if (isActualOwner || isAdmin) {
        addOp({
          operation: "delegate",
          label: "Delegate",
          group: "coordination",
          color: "orange",
          iconName: "UserSwitch",
          requiresInput: true,
          authorizedBy: getOwnerAdminRoles(),
        });
        addOp({
          operation: "forward",
          label: "Forward",
          group: "coordination",
          color: "magenta",
          iconName: "ShareFat",
          requiresInput: true,
          authorizedBy: getOwnerAdminRoles(),
        });
      }

      if (task.isSkipable && (isInitiator || isActualOwner || isAdmin)) {
        addOp({
          operation: "skip",
          label: "Skip",
          group: "exception",
          color: "default",
          iconName: "SkipForward",
          requiresInput: true,
          authorizedBy: getSkipRoles(),
        });
      }
      break;
    }

    case "suspended_ready": {
      if (isPotentialOwner || isAdmin) {
        addOp({
          operation: "resume",
          label: "Resume",
          group: "lifecycle",
          color: "yellow",
          iconName: "PlayCircle",
          requiresInput: false,
          authorizedBy: getReadyCoordRoles(),
        });
      }
      break;
    }

    case "suspended_reserved": {
      if (isActualOwner || isAdmin) {
        addOp({
          operation: "resume",
          label: "Resume",
          group: "lifecycle",
          color: "yellow",
          iconName: "PlayCircle",
          requiresInput: false,
          authorizedBy: getOwnerAdminRoles(),
        });
      }
      break;
    }

    case "suspended_in_progress": {
      if (isActualOwner || isAdmin) {
        addOp({
          operation: "resume",
          label: "Resume",
          group: "lifecycle",
          color: "yellow",
          iconName: "PlayCircle",
          requiresInput: false,
          authorizedBy: getOwnerAdminRoles(),
        });
      }
      break;
    }
  }

  if (isAdmin) {
    addOp({
      operation: "protocol_exit",
      label: "Exit",
      group: "coordination",
      color: "red",
      iconName: "Prohibit",
      requiresInput: true,
      authorizedBy: adminRoleLabel,
    });
    addOp({
      operation: "protocol_error",
      label: "Protocol Error",
      group: "coordination",
      color: "red",
      iconName: "WarningOctagon",
      requiresInput: true,
      authorizedBy: adminRoleLabel,
    });
  }

  return ops;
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
