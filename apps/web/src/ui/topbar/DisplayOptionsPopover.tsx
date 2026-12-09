import { Dropdown } from "antd";
import { IconCheck, IconMore } from "../icons";

export interface DisplayOptionsPopoverProps {
  showDescriptions?: boolean | undefined;
  onToggleShowDescriptions?: (() => void) | undefined;
  showContextBadge?: boolean | undefined;
  onToggleShowContextBadge?: (() => void) | undefined;
  showDependencyBadges?: boolean | undefined;
  onToggleShowDependencyBadges?: (() => void) | undefined;
  showSubtaskBadge?: boolean | undefined;
  onToggleShowSubtaskBadge?: (() => void) | undefined;
  dimUnavailable?: boolean | undefined;
  onToggleDimUnavailable?: (() => void) | undefined;
  dimFinalized?: boolean | undefined;
  onToggleDimFinalized?: (() => void) | undefined;
  suspendedGroupMode?: ("combined" | "with_source") | undefined;
  onToggleSuspendedGroupMode?: (() => void) | undefined;
  ownerDisplayMode?: ("avatar_only" | "avatar_name") | undefined;
  onToggleOwnerDisplayMode?: (() => void) | undefined;
  monochromeBullets?: boolean | undefined;
  onToggleMonochromeBullets?: (() => void) | undefined;
}

export function DisplayOptionsPopover({
  showDescriptions,
  onToggleShowDescriptions,
  showContextBadge,
  onToggleShowContextBadge,
  showDependencyBadges,
  onToggleShowDependencyBadges,
  showSubtaskBadge,
  onToggleShowSubtaskBadge,
  dimUnavailable,
  onToggleDimUnavailable,
  dimFinalized,
  onToggleDimFinalized,
  suspendedGroupMode,
  onToggleSuspendedGroupMode,
  ownerDisplayMode,
  onToggleOwnerDisplayMode,
  monochromeBullets,
  onToggleMonochromeBullets,
}: DisplayOptionsPopoverProps) {
  return (
    <Dropdown
      trigger={["click"]}
      menu={{
        items: [
          {
            key: "toggle-descriptions",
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
                <span>Show Descriptions</span>
                {showDescriptions && <IconCheck size={12} />}
              </span>
            ),
          },
          {
            key: "toggle-context-badge",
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
                <span>Show Context badge</span>
                {showContextBadge && <IconCheck size={12} />}
              </span>
            ),
          },
          {
            key: "toggle-dep-badges",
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
                <span>Show Dependency badges</span>
                {showDependencyBadges && <IconCheck size={12} />}
              </span>
            ),
          },
          {
            key: "toggle-subtask-badge",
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
                <span>Show Subtask count</span>
                {showSubtaskBadge && <IconCheck size={12} />}
              </span>
            ),
          },
          {
            key: "toggle-dim",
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
                <span>Dim Unavailable</span>
                {dimUnavailable && <IconCheck size={12} />}
              </span>
            ),
          },
          {
            key: "toggle-dim-finalized",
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
                <span>Dim Finalized</span>
                {dimFinalized && <IconCheck size={12} />}
              </span>
            ),
          },
          {
            key: "toggle-suspended-group-mode",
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
                <span>Group Suspended Separately</span>
                {suspendedGroupMode === "with_source" && (
                  <IconCheck size={12} />
                )}
              </span>
            ),
          },
          {
            key: "toggle-owner-display-mode",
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
                <span>Owner Display: Avatar Only</span>
                {ownerDisplayMode === "avatar_only" && <IconCheck size={12} />}
              </span>
            ),
          },
          {
            key: "toggle-monochrome",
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
                <span>Monochrome status icons</span>
                {monochromeBullets && <IconCheck size={12} />}
              </span>
            ),
          },
        ],
        onClick: ({ key }) => {
          if (key === "toggle-descriptions") {
            onToggleShowDescriptions?.();
          } else if (key === "toggle-context-badge") {
            onToggleShowContextBadge?.();
          } else if (key === "toggle-dep-badges") {
            onToggleShowDependencyBadges?.();
          } else if (key === "toggle-subtask-badge") {
            onToggleShowSubtaskBadge?.();
          } else if (key === "toggle-dim") {
            onToggleDimUnavailable?.();
          } else if (key === "toggle-dim-finalized") {
            onToggleDimFinalized?.();
          } else if (key === "toggle-suspended-group-mode") {
            onToggleSuspendedGroupMode?.();
          } else if (key === "toggle-owner-display-mode") {
            onToggleOwnerDisplayMode?.();
          } else if (key === "toggle-monochrome") {
            onToggleMonochromeBullets?.();
          }
        },
      }}
    >
      <button
        type="button"
        aria-label="Display options"
        className="realm-control-pill"
        style={{ padding: "0 8px" }}
      >
        <IconMore size={16} />
      </button>
    </Dropdown>
  );
}
