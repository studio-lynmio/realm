import { Check, CopySimple } from "@phosphor-icons/react";
import { Dropdown, type MenuProps, Tooltip } from "antd";
import {
  getServiceConnectorPrefLabel,
  getTaskFunctionalClassPrefLabel,
  getTaskStructuralClassPrefLabel,
  SERVICE_CONNECTOR_GROUPS,
  type ServiceConnectorGroup,
  type ServiceConnectorType,
  TASK_FUNCTIONAL_CLASSES,
  TASK_STRUCTURAL_CLASSES,
  type TaskFunctionalClass,
  type TaskStructuralClass,
} from "../../domain/taskTaxonomy";
import type { RealmEntity, Task, TaskKind, TaskType } from "../../domain/types";
import {
  FIELD_ICONS,
  IconChevronDown,
  IconServiceTask,
  KIND_ICONS,
} from "../../ui/icons";
import { KindBadge } from "../../ui/StatusTag";
import { getTaskStructuralIcon } from "../../ui/TaskStructuralMarker";
import { REALM_PALETTE } from "../../ui/theme";

const CONNECTOR_GROUP_ORDER: readonly ServiceConnectorGroup[] = [
  "Integration",
  "Orchestration",
  "Messaging",
  "Async Compute",
  "AI / LLM",
];

export interface EntityIdentityBarProps {
  entity: RealmEntity;
  editable: boolean;
  onChangeTaskStructuralClass?: (
    nextClass: TaskStructuralClass,
  ) => Promise<void> | void;
  onChangeTaskKind?: (nextKind: TaskKind) => Promise<void> | void;
  onChangeServiceConnectorType?: (
    nextConnector: ServiceConnectorType | null,
  ) => Promise<void> | void;
  onChangeTaskFunctionalClass?: (
    nextClass: TaskFunctionalClass,
  ) => Promise<void> | void;
  onChangeTaskType?: (nextType: TaskType) => Promise<void> | void;
  onToggleSkipable?: (nextSkipable: boolean) => Promise<void> | void;
  onCopyId: () => void;
}

export function EntityIdentityBar({
  entity,
  editable,
  onChangeTaskStructuralClass,
  onChangeTaskKind,
  onChangeServiceConnectorType,
  onChangeTaskFunctionalClass,
  onChangeTaskType,
  onToggleSkipable,
  onCopyId,
}: EntityIdentityBarProps) {
  const task: Task | null = entity.entityKind === "task" ? entity : null;

  const rawStructural = task
    ? (task.taskStructuralClass ?? task.taskKind ?? "abstract_task")
    : "abstract_task";
  const currentStructural: TaskStructuralClass =
    (rawStructural as string) === "task"
      ? "abstract_task"
      : (rawStructural as TaskStructuralClass);

  const currentFunctional: TaskFunctionalClass = task
    ? ((task.taskFunctionalClass ??
        task.taskType ??
        "modeling") as TaskFunctionalClass)
    : "modeling";

  const structuralItems: MenuProps["items"] = TASK_STRUCTURAL_CLASSES.map(
    (opt) => {
      const isCurrent = currentStructural === opt;
      const label = getTaskStructuralClassPrefLabel(opt);
      const icon = getTaskStructuralIcon(opt, 15) ?? (
        <KIND_ICONS.task size={15} />
      );
      return {
        key: opt,
        disabled: isCurrent,
        icon,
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
            <span>{label}</span>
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
            if (onChangeTaskStructuralClass) {
              void onChangeTaskStructuralClass(opt);
            } else if (onChangeTaskKind) {
              void onChangeTaskKind(opt);
            }
          }
        },
      };
    },
  );

  const connectorMenuItems: MenuProps["items"] = [
    ...CONNECTOR_GROUP_ORDER.map((group) => ({
      type: "group" as const,
      label: group,
      children: SERVICE_CONNECTOR_GROUPS[group].map((connector) => {
        const isCurrent = task?.serviceConnectorType === connector;
        const label = getServiceConnectorPrefLabel(connector);
        return {
          key: connector,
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
              <span>{label}</span>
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
              void onChangeServiceConnectorType?.(connector);
            }
          },
        };
      }),
    })),
    { type: "divider" as const },
    {
      key: "none",
      disabled: !task?.serviceConnectorType,
      label: (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            width: "100%",
            color: REALM_PALETTE.textTertiary,
          }}
        >
          <span>None (Unspecified Connector)</span>
          {!task?.serviceConnectorType && (
            <Check size={12} weight="bold" color={REALM_PALETTE.textTertiary} />
          )}
        </span>
      ),
      onClick: () => {
        if (task?.serviceConnectorType) {
          void onChangeServiceConnectorType?.(null);
        }
      },
    },
  ];

  const functionalItems: MenuProps["items"] = [
    ...TASK_FUNCTIONAL_CLASSES.map((tt) => {
      const isCurrent = currentFunctional === tt;
      const label = getTaskFunctionalClassPrefLabel(tt);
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
            <span>{label}</span>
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
            if (onChangeTaskFunctionalClass) {
              void onChangeTaskFunctionalClass(tt);
            } else if (onChangeTaskType) {
              void onChangeTaskType(tt);
            }
          }
        },
      };
    }),
    ...(onToggleSkipable && task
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
                {task.isSkipable && (
                  <Check
                    size={12}
                    weight="bold"
                    color={REALM_PALETTE.textTertiary}
                  />
                )}
              </span>
            ),
            onClick: () => {
              void onToggleSkipable(!task.isSkipable);
            },
          },
        ]
      : []),
  ];

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        marginBottom: 10,
        flexWrap: "wrap",
      }}
    >
      {/* 1. Left Dropdown: Task Structural Class */}
      {task && editable ? (
        <Dropdown trigger={["click"]} menu={{ items: structuralItems }}>
          <button
            type="button"
            aria-label="Task structural class"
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
            {getTaskStructuralIcon(currentStructural, 14) ?? (
              <KIND_ICONS.task size={14} />
            )}
            <span>{getTaskStructuralClassPrefLabel(currentStructural)}</span>
            <IconChevronDown size={11} />
          </button>
        </Dropdown>
      ) : task ? (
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
          {getTaskStructuralIcon(currentStructural, 14) ?? (
            <KIND_ICONS.task size={14} />
          )}
          <span>{getTaskStructuralClassPrefLabel(currentStructural)}</span>
        </span>
      ) : (
        <KindBadge kind={entity.entityKind} />
      )}

      {/* 2. Secondary Pill: Service Connector Type (Shown ONLY for service_task) */}
      {task &&
        currentStructural === "service_task" &&
        (editable ? (
          <Dropdown trigger={["click"]} menu={{ items: connectorMenuItems }}>
            <button
              type="button"
              aria-label="Service connector"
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
              <IconServiceTask size={13} />
              <span>
                {task.serviceConnectorType
                  ? getServiceConnectorPrefLabel(task.serviceConnectorType)
                  : "Select Connector"}
              </span>
              <IconChevronDown size={11} />
            </button>
          </Dropdown>
        ) : (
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
            <IconServiceTask size={13} />
            <span>
              {task.serviceConnectorType
                ? getServiceConnectorPrefLabel(task.serviceConnectorType)
                : "No Connector"}
            </span>
          </span>
        ))}

      {/* 3. Right Tag: Task Functional Class (Discipline) */}
      {task && editable ? (
        <Dropdown trigger={["click"]} menu={{ items: functionalItems }}>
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
              <span>{getTaskFunctionalClassPrefLabel(currentFunctional)}</span>
              <IconChevronDown size={11} />
            </button>
          </Tooltip>
        </Dropdown>
      ) : task ? (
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
            <span>{getTaskFunctionalClassPrefLabel(currentFunctional)}</span>
          </span>
        </Tooltip>
      ) : null}

      {/* Copy ID Button */}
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
    </div>
  );
}
