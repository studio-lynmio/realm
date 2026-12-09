import { Check, CopySimple } from "@phosphor-icons/react";
import { Dropdown, Tooltip } from "antd";
import {
  type ExternalLinkRule,
  resolveExternalLink,
} from "../../domain/externalLinks";
import {
  type EntityExternalLink,
  getEntitySubtype,
  type RealmEntity,
  TASK_TYPES,
  type TaskKind,
  type TaskType,
} from "../../domain/types";
import { ExternalLinksControl } from "../../ui/ExternalLinksControl";
import {
  FIELD_ICONS,
  IconChevronDown,
  IconMilestone,
  IconServiceTask,
  KIND_ICONS,
} from "../../ui/icons";
import { KindBadge } from "../../ui/StatusTag";
import { REALM_PALETTE } from "../../ui/theme";

function formatSubtypeLabel(raw: string): string {
  return raw
    .split("_")
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(" ");
}

export interface EntityIdentityBarProps {
  entity: RealmEntity;
  editable: boolean;
  externalLinkRules: readonly ExternalLinkRule[];
  onChangeTaskKind: (nextKind: TaskKind) => Promise<void> | void;
  onChangeTaskType: (nextType: TaskType) => Promise<void> | void;
  onToggleSkipable?: (nextSkipable: boolean) => Promise<void> | void;
  onCopyId: () => void;
  onSaveExternalLinks: (
    nextLinks: EntityExternalLink[],
  ) => Promise<void> | void;
  onSaveExternalLinkRules: (nextRules: ExternalLinkRule[]) => void;
  onNotifySuccess?: (msg: string) => void;
}

export function EntityIdentityBar({
  entity,
  editable,
  externalLinkRules,
  onChangeTaskKind,
  onChangeTaskType,
  onToggleSkipable,
  onCopyId,
  onSaveExternalLinks,
  onSaveExternalLinkRules,
  onNotifySuccess,
}: EntityIdentityBarProps) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        marginBottom: 10,
      }}
    >
      {entity.entityKind === "task" && editable ? (
        <Dropdown
          trigger={["click"]}
          menu={{
            items: (
              [
                {
                  key: "task",
                  label: "Task",
                  icon: <KIND_ICONS.task size={15} />,
                },
                {
                  key: "milestone",
                  label: "Milestone",
                  icon: <IconMilestone size={15} />,
                },
                {
                  key: "service_task",
                  label: "Service Task",
                  icon: <IconServiceTask size={15} />,
                },
              ] as const
            ).map((opt) => {
              const isCurrent = (entity.taskKind ?? "task") === opt.key;
              return {
                key: opt.key,
                disabled: isCurrent,
                icon: opt.icon,
                label: (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 16,
                      width: "100%",
                    }}
                  >
                    <span>{opt.label}</span>
                    {isCurrent && (
                      <Check
                        size={12}
                        weight="bold"
                        color={REALM_PALETTE.textTertiary}
                      />
                    )}
                  </span>
                ),
                onClick: () => {
                  if (!isCurrent) {
                    void onChangeTaskKind(opt.key);
                  }
                },
              };
            }),
          }}
        >
          <button
            type="button"
            aria-label="Task kind"
            className="realm-id-btn"
            style={{
              padding: "3px 9px",
              height: 26,
              fontSize: "var(--fs-pill)",
              fontWeight: 500,
              color: "var(--text-2)",
              gap: 6,
            }}
          >
            {entity.taskKind === "milestone" ? (
              <IconMilestone size={14} />
            ) : entity.taskKind === "service_task" ? (
              <IconServiceTask size={14} />
            ) : (
              <KIND_ICONS.task size={14} />
            )}
            <span>
              {entity.taskKind === "milestone"
                ? "Milestone"
                : entity.taskKind === "service_task"
                  ? "Service Task"
                  : "Task"}
            </span>
            <IconChevronDown size={11} />
          </button>
        </Dropdown>
      ) : (
        <KindBadge kind={entity.entityKind} />
      )}

      {entity.entityKind === "task" && editable ? (
        <Dropdown
          trigger={["click"]}
          menu={{
            items: [
              ...TASK_TYPES.map((tt) => {
                const isCurrent = entity.taskType === tt;
                return {
                  key: tt,
                  disabled: isCurrent,
                  label: (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 16,
                        width: "100%",
                      }}
                    >
                      <span>{formatSubtypeLabel(tt)}</span>
                      {isCurrent && (
                        <Check
                          size={12}
                          weight="bold"
                          color={REALM_PALETTE.textTertiary}
                        />
                      )}
                    </span>
                  ),
                  onClick: () => {
                    if (!isCurrent) {
                      void onChangeTaskType(tt);
                    }
                  },
                };
              }),
              ...(onToggleSkipable
                ? [
                    { type: "divider" as const },
                    {
                      key: "toggle-skipable",
                      label: (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 16,
                            width: "100%",
                          }}
                        >
                          <span>Skipable</span>
                          {entity.isSkipable && (
                            <Check
                              size={12}
                              weight="bold"
                              color={REALM_PALETTE.textTertiary}
                            />
                          )}
                        </span>
                      ),
                      onClick: () => {
                        void onToggleSkipable(!entity.isSkipable);
                      },
                    },
                  ]
                : []),
            ],
          }}
        >
          <Tooltip title="Discipline" placement="top">
            <button
              type="button"
              aria-label="Discipline"
              className="realm-id-btn"
              style={{
                padding: "3px 9px",
                height: 26,
                fontSize: "var(--fs-pill)",
                fontWeight: 500,
                color: "var(--text-2)",
                gap: 6,
              }}
            >
              <FIELD_ICONS.subtype size={13} />
              <span>{formatSubtypeLabel(getEntitySubtype(entity))}</span>
              <IconChevronDown size={11} />
            </button>
          </Tooltip>
        </Dropdown>
      ) : (
        <Tooltip title="Discipline" placement="top">
          <span
            className="realm-id-btn"
            style={{
              padding: "3px 9px",
              height: 26,
              fontSize: "var(--fs-pill)",
              fontWeight: 500,
              color: "var(--text-2)",
              gap: 6,
              cursor: "default",
            }}
          >
            <FIELD_ICONS.subtype size={13} />
            <span>{formatSubtypeLabel(getEntitySubtype(entity))}</span>
          </span>
        </Tooltip>
      )}

      <Tooltip title={`Copy ID: ${entity.code}`}>
        <button
          type="button"
          aria-label={`Copy ID ${entity.code}`}
          className="realm-id-btn"
          onClick={onCopyId}
        >
          <CopySimple size={12} weight="bold" />
          <span>ID</span>
        </button>
      </Tooltip>

      <ExternalLinksControl
        rawLinks={entity.externalLinks ?? []}
        resolvedLinks={(entity.externalLinks ?? [])
          .map((l) => resolveExternalLink(l, externalLinkRules))
          .filter((r): r is NonNullable<typeof r> => r !== null)}
        rules={externalLinkRules}
        editable={editable}
        onSaveLinks={onSaveExternalLinks}
        onSaveRules={onSaveExternalLinkRules}
        resolveCandidateLink={(url) =>
          resolveExternalLink({ id: "preview", url }, externalLinkRules)
        }
        {...(onNotifySuccess ? { onNotifySuccess } : {})}
      />
    </div>
  );
}
