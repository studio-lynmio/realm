import type {
  AssetStatus,
  ContextStatus,
  DistributionStatus,
  EntityKind,
  ParticipantStatus,
  RealmEntity,
  RoleTier,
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
    todo: "not_started",
    in_progress: "active",
    paused: "active",
    blocked: "active",
    in_review: "active",
    done: "done",
    cancelled: "closed",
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
    "todo",
    "in_progress",
    "paused",
    "blocked",
    "in_review",
    "done",
    "cancelled",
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
    const validTargets = getTaskTargets(fromStatus as TaskStatus);
    if (!validTargets.includes(toStatus as TaskStatus)) {
      return {
        allowed: false,
        reason: `Task 不允许从 ${fromStatus} 转换到 ${toStatus}`,
      };
    }
    if (fromStatus === "done" && toStatus === "in_progress") {
      return hasRoleAtLeast(ctx.role, "studio_director")
        ? { allowed: true }
        : {
            allowed: false,
            reason: "仅 studio_director 或 studio_admin 可重开已完成任务",
          };
    }
    if (
      hasRoleAtLeast(ctx.role, "studio_director") ||
      isArtistOwnerOrAssignee(ctx)
    ) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: "studio_artist 仅可更新本人负责或创建的任务",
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

function getTaskTargets(from: TaskStatus): TaskStatus[] {
  switch (from) {
    case "todo":
      return ["in_progress", "blocked", "cancelled"];
    case "in_progress":
      return ["paused", "in_review", "blocked", "cancelled"];
    case "paused":
      return ["in_progress", "todo", "blocked", "cancelled"];
    case "blocked":
      return ["todo", "in_progress", "cancelled"];
    case "in_review":
      return ["done", "in_progress", "blocked"];
    case "done":
      return ["in_progress"];
    case "cancelled":
      return [];
  }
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
