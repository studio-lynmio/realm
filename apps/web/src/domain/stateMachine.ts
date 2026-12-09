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
    | "Play"
    | "Check"
    | "Pause"
    | "UserCheck"
    | "ArrowBendUpRight"
    | "X"
    | "Warning"
    | "ArrowUUpLeft";
  requiresInput: boolean;
  disabled?: boolean;
  disabledReason?: string;
}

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

  const ops: TaskOperationDescriptor[] = [];
  const addOp = (
    op: Omit<TaskOperationDescriptor, "key"> & { key?: string },
  ) => {
    ops.push({
      ...op,
      key: op.key ?? op.operation,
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
          iconName: "Play",
          requiresInput: false,
        });
        addOp({
          operation: "nominate",
          label: "Nominate",
          group: "coordination",
          color: "orange",
          iconName: "UserCheck",
          requiresInput: true,
        });
      }
      if (task.isSkipable && (isInitiator || isAdmin)) {
        addOp({
          operation: "skip",
          label: "Skip",
          group: "exception",
          color: "default",
          iconName: "ArrowBendUpRight",
          requiresInput: true,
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
          iconName: "UserCheck",
          requiresInput: false,
        });
        addOp({
          operation: "start",
          label: "Start",
          group: "lifecycle",
          color: "yellow",
          iconName: "Play",
          requiresInput: false,
        });
      }
      if (isPotentialOwner || isAdmin) {
        addOp({
          operation: "suspend",
          label: "Suspend",
          group: "lifecycle",
          color: "brown",
          iconName: "Pause",
          requiresInput: true,
        });
        addOp({
          operation: "delegate",
          label: "Delegate",
          group: "coordination",
          color: "orange",
          iconName: "ArrowBendUpRight",
          requiresInput: true,
        });
        addOp({
          operation: "forward",
          label: "Forward",
          group: "coordination",
          color: "magenta",
          iconName: "ArrowBendUpRight",
          requiresInput: true,
        });
      }
      if (task.isSkipable && (isInitiator || isAdmin)) {
        addOp({
          operation: "skip",
          label: "Skip",
          group: "exception",
          color: "default",
          iconName: "ArrowBendUpRight",
          requiresInput: true,
        });
      }
      break;
    }

    case "reserved": {
      if (isActualOwner || isAdmin) {
        addOp({
          operation: "start",
          label: "Start",
          group: "lifecycle",
          color: "yellow",
          iconName: "Play",
          requiresInput: false,
        });
      }
      if (isActualOwner || isAdmin) {
        addOp({
          operation: "release",
          label: "Release",
          group: "lifecycle",
          color: "magenta",
          iconName: "UserCheck",
          requiresInput: false,
        });
        addOp({
          operation: "suspend",
          label: "Suspend",
          group: "lifecycle",
          color: "brown",
          iconName: "Pause",
          requiresInput: true,
        });
        addOp({
          operation: "delegate",
          label: "Delegate",
          group: "coordination",
          color: "orange",
          iconName: "ArrowBendUpRight",
          requiresInput: true,
        });
        addOp({
          operation: "forward",
          label: "Forward",
          group: "coordination",
          color: "magenta",
          iconName: "ArrowBendUpRight",
          requiresInput: true,
        });
      }
      if (task.isSkipable && (isInitiator || isActualOwner || isAdmin)) {
        addOp({
          operation: "skip",
          label: "Skip",
          group: "exception",
          color: "default",
          iconName: "ArrowBendUpRight",
          requiresInput: true,
        });
      }
      break;
    }

    case "in_progress": {
      if (task.taskType === "review") {
        if (isActualOwner || isAdmin) {
          addOp({
            key: "complete_review_approve",
            operation: "complete_review",
            label: "Approve",
            group: "review",
            color: "blue",
            iconName: "Check",
            requiresInput: false,
          });
          addOp({
            key: "complete_review_reject",
            operation: "complete_review",
            label: "Reject & Rework",
            group: "review",
            color: "red",
            iconName: "ArrowUUpLeft",
            requiresInput: true,
          });
        }
      } else {
        if (isActualOwner || isAdmin) {
          addOp({
            operation: "complete",
            label: "Complete",
            group: "lifecycle",
            color: "green",
            iconName: "Check",
            requiresInput: false,
          });
          addOp({
            operation: "complete_and_request_review",
            label: "Complete & Request Review",
            group: "review",
            color: "cyan",
            iconName: "Check",
            requiresInput: true,
          });
        }
      }

      if (isActualOwner || isAdmin) {
        addOp({
          operation: "stop",
          label: "Stop",
          group: "lifecycle",
          color: "orange",
          iconName: "Pause",
          requiresInput: false,
        });
        addOp({
          operation: "release",
          label: "Release",
          group: "lifecycle",
          color: "magenta",
          iconName: "UserCheck",
          requiresInput: false,
        });
        addOp({
          operation: "suspend",
          label: "Suspend",
          group: "lifecycle",
          color: "brown",
          iconName: "Pause",
          requiresInput: true,
        });
      }

      if (isActualOwner || isAdmin) {
        addOp({
          operation: "fail",
          label: "Fail",
          group: "exception",
          color: "red",
          iconName: "Warning",
          requiresInput: true,
        });
      }

      if (isActualOwner || isAdmin) {
        addOp({
          operation: "delegate",
          label: "Delegate",
          group: "coordination",
          color: "orange",
          iconName: "ArrowBendUpRight",
          requiresInput: true,
        });
        addOp({
          operation: "forward",
          label: "Forward",
          group: "coordination",
          color: "magenta",
          iconName: "ArrowBendUpRight",
          requiresInput: true,
        });
      }

      if (task.isSkipable && (isInitiator || isActualOwner || isAdmin)) {
        addOp({
          operation: "skip",
          label: "Skip",
          group: "exception",
          color: "default",
          iconName: "ArrowBendUpRight",
          requiresInput: true,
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
          iconName: "Play",
          requiresInput: false,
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
          iconName: "Play",
          requiresInput: false,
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
          iconName: "Play",
          requiresInput: false,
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
      iconName: "X",
      requiresInput: true,
    });
    addOp({
      operation: "protocol_error",
      label: "Protocol Error",
      group: "coordination",
      color: "red",
      iconName: "Warning",
      requiresInput: true,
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
