import { CaretDown } from "@phosphor-icons/react";
import { Button, Input, Popover, Space, Tooltip, Typography } from "antd";
import { useState } from "react";
import type {
  ExternalLinkItemView,
  ExternalLinkRuleView,
  ResolvedExternalLinkView,
} from "../ExternalLinksControl";
import { IconAdd, IconPopOut } from "../icons";
import { useExternalLinkActions } from "../useExternalLinkActions";
import {
  ACTION_COLOR_MAP,
  DEFAULT_ACTION_PILL_STYLE,
  renderActionIcon,
  renderActionTooltipContent,
  TOOLTIP_STYLES,
} from "./actionPalette";
import {
  type OutlinerActionRoutingPlan,
  resolvePrimarySplitTrigger,
} from "./outlinerActionRouting";
import type { TaskActionDescriptor } from "./outlinerTypes";
import { buildActionRows, FaultPopoverContent } from "./StatusTriggerPopover";

export interface ActionSplitButtonProps {
  status: string;
  isTerminal?: boolean | undefined;
  actions?: readonly TaskActionDescriptor[] | undefined;
  onActionSelect: (actionKey: string) => void;
  loading?: boolean | undefined;
  disabled?: boolean | undefined;
  hideProtocolError?: boolean | undefined;
  allowedScopes?: readonly ("status" | "owner")[] | undefined;
  routingActionsCol?: OutlinerActionRoutingPlan["actionsCol"] | undefined;
  faultName?: string | null | undefined;
  faultData?: Record<string, unknown> | null | undefined;
  showActionTooltips?: boolean | undefined;
  displayStyle?: "split" | "menu" | undefined;
  compact?: boolean | undefined;
  rawLinks?: readonly ExternalLinkItemView[] | undefined;
  resolvedLinks?: readonly ResolvedExternalLinkView[] | undefined;
  externalLinkRules?: readonly ExternalLinkRuleView[] | undefined;
  editable?: boolean | undefined;
  onSaveLinks?:
    | ((nextLinks: ExternalLinkItemView[]) => Promise<void> | void)
    | undefined;
  onSaveRules?: ((nextRules: ExternalLinkRuleView[]) => void) | undefined;
  resolveCandidateLink?:
    | ((url: string) => ResolvedExternalLinkView | null)
    | undefined;
  onNotifySuccess?: ((msg: string) => void) | undefined;
}

const DEFAULT_ALLOWED_SCOPES: readonly ("status" | "owner")[] = ["status"];

export function ActionSplitButton({
  status,
  isTerminal = false,
  actions = [],
  onActionSelect,
  loading = false,
  disabled = false,
  allowedScopes = DEFAULT_ALLOWED_SCOPES,
  routingActionsCol,
  faultName,
  faultData,
  showActionTooltips = true,
  displayStyle = "split",
  compact = false,
  rawLinks = [],
  resolvedLinks = [],
  editable = false,
  onSaveLinks,
  resolveCandidateLink,
  onNotifySuccess,
}: ActionSplitButtonProps) {
  const [open, setOpen] = useState(false);

  const effectiveActionsCol: OutlinerActionRoutingPlan["actionsCol"] =
    routingActionsCol ?? {
      humanTaskOps: allowedScopes.includes("status"),
      assignmentOps: allowedScopes.includes("owner"),
      sourceOps: false,
      displayStyle,
    };

  const {
    addPopoverOpen,
    setAddPopoverOpen,
    newUrl,
    setNewUrl,
    newLabel,
    setNewLabel,
    saving,
    handleAddLink,
    handlePasteSourceClick,
  } = useExternalLinkActions({
    rawLinks,
    ...(onSaveLinks ? { onSaveLinks } : {}),
    ...(resolveCandidateLink ? { resolveCandidateLink } : {}),
    ...(onNotifySuccess ? { onNotifySuccess } : {}),
  });

  const handleSelectAction = (key: string) => {
    setOpen(false);
    onActionSelect(key);
  };

  const containerHeight = compact ? 36 : 42;

  if (status === "failed" || status === "error") {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          height: containerHeight,
          minHeight: containerHeight,
          padding: compact ? "0 6px" : "0 8px",
        }}
      >
        <Popover
          trigger={["click"]}
          placement="bottomLeft"
          arrow={false}
          styles={{
            root: { maxWidth: 340 },
            container: {
              backgroundColor: "#181818",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: 6,
              padding: "10px 12px",
              boxShadow: "0 12px 32px rgba(0, 0, 0, 0.65)",
            },
          }}
          content={
            <FaultPopoverContent
              status={status}
              faultName={faultName}
              faultData={faultData}
            />
          }
        >
          <button
            type="button"
            aria-label={
              status === "error" ? "System error fault" : "Task failed fault"
            }
            className="realm-cell-trigger"
            onClick={(e) => e.stopPropagation()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              height: 24,
              padding: "0 8px",
              borderRadius: 4,
              border: "1px solid rgba(255, 255, 255, 0.12)",
              background: "transparent",
              color: "var(--text-3)",
              fontSize: "var(--fs-pill)",
              fontWeight: 500,
              cursor: "pointer",
              transition: "background 0.15s ease, color 0.15s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "rgba(255, 255, 255, 0.05)";
              e.currentTarget.style.color = "var(--text-2)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = "var(--text-3)";
            }}
          >
            <span>Fault</span>
          </button>
        </Popover>
      </div>
    );
  }

  const effectiveScopes: ("status" | "owner")[] = [];
  if (effectiveActionsCol.humanTaskOps) effectiveScopes.push("status");
  if (effectiveActionsCol.assignmentOps) effectiveScopes.push("owner");

  const filteredActions = isTerminal
    ? []
    : actions.filter((a) => {
        const scope = (a.actionScope ?? "status") as "status" | "owner";
        return effectiveScopes.includes(scope);
      });

  const hasTaskContent = !isTerminal && filteredActions.length > 0;
  const hasSourceContent =
    effectiveActionsCol.sourceOps &&
    (resolvedLinks.length > 0 || (editable && Boolean(onSaveLinks)));

  if (disabled || (!hasTaskContent && !hasSourceContent)) {
    return null;
  }

  const primaryTrigger = resolvePrimarySplitTrigger({
    actionsCol: effectiveActionsCol,
    actions: filteredActions,
    resolvedLinks,
    editable: editable && Boolean(onSaveLinks),
  });

  const sourceSection = hasSourceContent ? (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        marginTop: hasTaskContent ? 8 : 0,
        paddingTop: hasTaskContent ? 8 : 0,
        borderTop: hasTaskContent
          ? "1px solid rgba(255, 255, 255, 0.08)"
          : "none",
      }}
    >
      <Typography.Text
        type="secondary"
        style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 0.4 }}
      >
        Source
      </Typography.Text>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {resolvedLinks.map((link) => (
          <Button
            key={link.id}
            size="small"
            icon={<IconPopOut size={12} />}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
              if (link.isCustomScheme) {
                window.location.assign(link.href);
              } else {
                window.open(link.href, "_blank", "noopener,noreferrer");
              }
            }}
            style={{ fontSize: "var(--fs-pill)", height: 24 }}
          >
            {`Open in ${link.appName}`}
          </Button>
        ))}
        {editable && onSaveLinks && (
          <Button
            size="small"
            icon={<IconAdd size={12} />}
            loading={saving}
            onClick={(e) => {
              e.stopPropagation();
              void handlePasteSourceClick();
            }}
            style={{ fontSize: "var(--fs-pill)", height: 24 }}
          >
            {resolvedLinks.length === 0 ? "Paste source" : "Add source"}
          </Button>
        )}
      </div>
      {addPopoverOpen && editable && onSaveLinks && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            marginTop: 4,
          }}
        >
          <Input
            size="small"
            placeholder="Paste URL or custom scheme..."
            value={newUrl}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setNewUrl(e.target.value)}
            onPressEnter={() => void handleAddLink()}
          />
          <div style={{ display: "flex", gap: 6 }}>
            <Input
              size="small"
              placeholder="Label (optional)"
              value={newLabel}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setNewLabel(e.target.value)}
              onPressEnter={() => void handleAddLink()}
            />
            <Button
              size="small"
              type="primary"
              loading={saving}
              onClick={(e) => {
                e.stopPropagation();
                void handleAddLink();
              }}
            >
              Add
            </Button>
          </div>
        </div>
      )}
    </div>
  ) : null;

  const popoverContent = (
    <div>
      {hasTaskContent &&
        buildActionRows({
          filteredActions,
          loading,
          showActionTooltips,
          allowedScopes: effectiveScopes,
          onActionSelect: handleSelectAction,
          sectioned: true,
        })}
      {sourceSection}
    </div>
  );

  if (primaryTrigger.kind !== "menu") {
    let bg = "rgba(255, 255, 255, 0.06)";
    let fg = "var(--text-1)";
    let iconNode: React.ReactNode = <IconPopOut size={12} />;
    let tooltipTitle: React.ReactNode = null;

    if (primaryTrigger.kind === "task_op") {
      const colorToken =
        (primaryTrigger.action.color
          ? ACTION_COLOR_MAP[primaryTrigger.action.color]
          : undefined) ?? DEFAULT_ACTION_PILL_STYLE;
      bg = colorToken.bg;
      fg = colorToken.fg;
      iconNode = renderActionIcon(primaryTrigger.action.iconName, fg);
      if (showActionTooltips) {
        tooltipTitle = renderActionTooltipContent(primaryTrigger.action);
      }
    } else if (primaryTrigger.kind === "source_paste") {
      iconNode = <IconAdd size={12} />;
    }

    const handlePrimaryClick = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (primaryTrigger.kind === "task_op") {
        onActionSelect(primaryTrigger.action.key);
      } else if (primaryTrigger.kind === "source_open") {
        if (primaryTrigger.isCustomScheme) {
          window.location.assign(primaryTrigger.url);
        } else {
          window.open(primaryTrigger.url, "_blank", "noopener,noreferrer");
        }
      } else if (primaryTrigger.kind === "source_open_menu") {
        setOpen(true);
      } else if (primaryTrigger.kind === "source_paste") {
        void handlePasteSourceClick().then(() => {
          if (!resolveCandidateLink) {
            setOpen(true);
          }
        });
      }
    };

    const primaryButtonNode = (
      <Button
        size="small"
        aria-label={primaryTrigger.label}
        disabled={loading || saving}
        onClick={handlePrimaryClick}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          backgroundColor: bg,
          color: fg,
          borderColor: "rgba(255, 255, 255, 0.15)",
          fontSize: "var(--fs-pill)",
          fontWeight: 500,
          height: 24,
          padding: "0 8px",
        }}
      >
        {iconNode}
        <span>{primaryTrigger.label}</span>
      </Button>
    );

    return (
      <div
        data-testid="status-operation-split-button"
        style={{
          display: "flex",
          alignItems: "center",
          height: containerHeight,
          minHeight: containerHeight,
          padding: compact ? "0 6px" : "0 8px",
        }}
      >
        <Space.Compact size="small">
          {tooltipTitle ? (
            <Tooltip
              placement="bottom"
              arrow={false}
              mouseEnterDelay={0.18}
              styles={TOOLTIP_STYLES}
              title={tooltipTitle}
            >
              {primaryButtonNode}
            </Tooltip>
          ) : (
            primaryButtonNode
          )}

          <Popover
            trigger={["click"]}
            placement="bottomLeft"
            open={loading ? false : open || addPopoverOpen}
            onOpenChange={(next) => {
              setOpen(next);
              if (!next) setAddPopoverOpen(false);
            }}
            arrow={false}
            styles={{
              root: { maxWidth: 440 },
              container: {
                backgroundColor: "#181818",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                borderRadius: "var(--radius-md, 6px)",
                padding: 8,
                boxShadow: "0 12px 32px rgba(0, 0, 0, 0.65)",
              },
            }}
            content={popoverContent}
          >
            <Button
              size="small"
              aria-label="More actions"
              disabled={loading}
              onClick={(e) => e.stopPropagation()}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: bg,
                color: fg,
                borderColor: "rgba(255, 255, 255, 0.15)",
                height: 24,
                padding: "0 6px",
              }}
              icon={
                <CaretDown
                  size={11}
                  style={{
                    transform: open ? "rotate(180deg)" : "none",
                    transition: "transform 0.15s ease",
                  }}
                />
              }
            />
          </Popover>
        </Space.Compact>
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: containerHeight,
        minHeight: containerHeight,
        padding: compact ? "0 6px" : "0 8px",
      }}
    >
      <Popover
        trigger={["click"]}
        placement="bottomLeft"
        open={loading ? false : open || addPopoverOpen}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setAddPopoverOpen(false);
        }}
        arrow={false}
        styles={{
          root: { maxWidth: 440 },
          container: {
            backgroundColor: "#181818",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            borderRadius: "var(--radius-md, 6px)",
            padding: 8,
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.65)",
          },
        }}
        content={popoverContent}
      >
        <button
          type="button"
          aria-label="More actions"
          onClick={(e) => e.stopPropagation()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            height: 24,
            padding: "0 8px",
            borderRadius: 4,
            border: "1px solid rgba(255, 255, 255, 0.12)",
            background: open ? "rgba(255, 255, 255, 0.08)" : "transparent",
            color: open ? "var(--text-1)" : "var(--text-3)",
            fontSize: "var(--fs-pill)",
            fontWeight: 500,
            cursor: loading ? "not-allowed" : "pointer",
            opacity: loading ? 0.5 : 1,
            transition:
              "background 0.15s ease, color 0.15s ease, border-color 0.15s ease",
          }}
          onMouseEnter={(e) => {
            if (!loading) {
              e.currentTarget.style.background = "rgba(255, 255, 255, 0.05)";
              e.currentTarget.style.color = "var(--text-2)";
            }
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = open
              ? "rgba(255, 255, 255, 0.08)"
              : "transparent";
            e.currentTarget.style.color = open
              ? "var(--text-1)"
              : "var(--text-3)";
          }}
        >
          <span>More Actions</span>
          <CaretDown
            size={11}
            style={{
              transform: open ? "rotate(180deg)" : "none",
              transition: "transform 0.15s ease",
            }}
          />
        </button>
      </Popover>
    </div>
  );
}
