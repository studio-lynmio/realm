import { Tooltip } from "antd";
import type React from "react";
import { KIND_ICONS } from "./icons";

export interface BreadcrumbContextItem {
  id: string;
  name: string;
}

export interface MultiContextBreadcrumbData {
  singleChain: readonly BreadcrumbContextItem[];
  lca: BreadcrumbContextItem | null;
  hasHiddenIntermediate: boolean;
  peers: ReadonlyArray<{
    context: BreadcrumbContextItem;
    fullChain: readonly BreadcrumbContextItem[];
  }>;
}

export interface MultiContextBreadcrumbViewProps {
  breadcrumb: MultiContextBreadcrumbData;
  onSelectContext?: (contextId: string) => void;
  highlightLast?: boolean;
  iconSize?: number;
  separatorStyle?: React.CSSProperties;
  fontSize?: string | number;
}

const DEFAULT_SEPARATOR_STYLE: React.CSSProperties = {
  color: "var(--text-5)",
  opacity: 0.6,
  fontSize: "var(--fs-pill)",
  padding: "0 2px",
};

export function MultiContextBreadcrumbView({
  breadcrumb,
  onSelectContext,
  highlightLast = false,
  iconSize = 14,
  separatorStyle,
  fontSize,
}: MultiContextBreadcrumbViewProps) {
  const mergedSeparatorStyle: React.CSSProperties = {
    ...DEFAULT_SEPARATOR_STYLE,
    ...separatorStyle,
  };

  if (breadcrumb.singleChain.length > 0) {
    return (
      <>
        {breadcrumb.singleChain.map((ctx, idx) => {
          const isLast = idx === breadcrumb.singleChain.length - 1;
          return (
            <span
              key={ctx.id}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 2,
              }}
            >
              {idx > 0 && (
                <span aria-hidden="true" style={mergedSeparatorStyle}>
                  /
                </span>
              )}
              <button
                type="button"
                className="realm-breadcrumb-item"
                style={{
                  fontSize: fontSize ?? "inherit",
                  ...(isLast && highlightLast
                    ? { color: "var(--text-1)", fontWeight: 600 }
                    : {}),
                }}
                onClick={() => onSelectContext?.(ctx.id)}
              >
                <KIND_ICONS.context size={iconSize} />
                <span>{ctx.name}</span>
              </button>
            </span>
          );
        })}
      </>
    );
  }

  if (breadcrumb.peers.length >= 2) {
    return (
      <>
        {breadcrumb.lca && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 2,
            }}
          >
            <button
              type="button"
              className="realm-breadcrumb-item"
              style={{ fontSize: fontSize ?? "inherit" }}
              onClick={() => {
                if (breadcrumb.lca) {
                  onSelectContext?.(breadcrumb.lca.id);
                }
              }}
            >
              <KIND_ICONS.context size={iconSize} />
              <span>{breadcrumb.lca.name}</span>
            </button>
            <span aria-hidden="true" style={mergedSeparatorStyle}>
              /
            </span>
          </span>
        )}
        {breadcrumb.hasHiddenIntermediate && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 2,
            }}
          >
            <Tooltip title="Intermediate contexts collapsed">
              <span
                style={{
                  color: "var(--text-5)",
                  padding: "0 2px",
                  fontSize: fontSize ?? "inherit",
                  cursor: "default",
                }}
              >
                …
              </span>
            </Tooltip>
            <span aria-hidden="true" style={mergedSeparatorStyle}>
              /
            </span>
          </span>
        )}
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            flexWrap: "wrap",
          }}
        >
          {breadcrumb.peers.map((peer) => (
            <Tooltip
              key={peer.context.id}
              title={peer.fullChain.map((c) => c.name).join(" / ")}
            >
              <button
                type="button"
                className="realm-breadcrumb-item"
                style={{
                  background: "rgba(255, 255, 255, 0.04)",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  borderRadius: 4,
                  padding: "1px 6px",
                  fontSize: fontSize ?? "inherit",
                }}
                onClick={() => onSelectContext?.(peer.context.id)}
              >
                <KIND_ICONS.context size={iconSize - 1} />
                <span>{peer.context.name}</span>
              </button>
            </Tooltip>
          ))}
        </span>
      </>
    );
  }

  return null;
}

export const MultiContextBreadcrumb = MultiContextBreadcrumbView;
