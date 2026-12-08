import { Alert, Breadcrumb, Button, Dropdown, Input, Popover, Tag } from "antd";
import type React from "react";
import { useState } from "react";
import { IconPage, IconPopOut, KIND_ICONS } from "../icons";

export type SaveStatus = "saved" | "saving" | "unsaved" | "conflict";
export type CollabStatus =
  | "connecting"
  | "connected"
  | "disconnected"
  | "offline";

export interface DocBreadcrumbItem {
  id: string;
  title: string;
}

export interface LinkedEntityItem {
  id: string;
  kind: string;
  name: string;
  code?: string | null;
  status?: string | null;
  icon?: string | null;
}

export interface DocHeaderBarProps {
  title: string;
  icon?: string | null;
  docType?: string;
  updatedAt?: string;
  saveStatus: SaveStatus;
  collabStatus?: CollabStatus | undefined;
  breadcrumbs?: DocBreadcrumbItem[];
  linkedEntities?: LinkedEntityItem[];
  availableEntities?: LinkedEntityItem[];
  onTitleChange: (nextTitle: string) => void;
  onIconChange?: ((nextIcon: string) => void) | undefined;
  onNavigateBreadcrumb?: ((docId: string) => void) | undefined;
  onResolveConflict?: ((action: "reload" | "overwrite") => void) | undefined;
  onLinkEntity?: ((entityId: string) => void) | undefined;
  onUnlinkEntity?: ((entityId: string) => void) | undefined;
  onOpenEntityDetail?: ((entityId: string, kind?: string) => void) | undefined;
}

const COMMON_EMOJIS = [
  "📖",
  "📝",
  "⚡",
  "🎨",
  "💡",
  "📌",
  "🚀",
  "🔧",
  "💬",
  "🎬",
  "📋",
  "🔍",
  "🏗️",
  "🧪",
  "📦",
];

export const DocHeaderBar: React.FC<DocHeaderBarProps> = ({
  title,
  icon,
  docType = "page",
  updatedAt,
  saveStatus,
  collabStatus,
  breadcrumbs = [],
  linkedEntities = [],
  availableEntities = [],
  onTitleChange,
  onIconChange,
  onNavigateBreadcrumb,
  onResolveConflict,
  onLinkEntity,
  onUnlinkEntity,
  onOpenEntityDetail,
}) => {
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkSearch, setLinkSearch] = useState("");

  const filteredAvailable = availableEntities.filter((candidate) => {
    if (!linkSearch.trim()) return true;
    const q = linkSearch.trim().toLowerCase();
    return (
      candidate.name.toLowerCase().includes(q) ||
      (candidate.code?.toLowerCase().includes(q) ?? false)
    );
  });

  const renderEntityKindIcon = (kind: string, customIcon?: string | null) => {
    if (kind === "task") {
      const TaskIcon = KIND_ICONS.task;
      return <TaskIcon size={13} color="#1677ff" />;
    }
    if (kind === "asset") {
      const AssetIcon = KIND_ICONS.asset;
      return <AssetIcon size={13} color="#fa8c16" />;
    }
    if (kind === "context") {
      const ContextIcon = KIND_ICONS.context;
      return <ContextIcon size={13} color="#722ed1" />;
    }
    if (customIcon) {
      return <span style={{ fontSize: 13 }}>{customIcon}</span>;
    }
    return <IconPage size={13} color="#52c41a" />;
  };
  const emojiMenuItems = COMMON_EMOJIS.map((emoji) => ({
    key: emoji,
    label: (
      <span
        style={{ fontSize: 18, padding: "2px 4px", display: "inline-block" }}
      >
        {emoji}
      </span>
    ),
    onClick: () => onIconChange?.(emoji),
  }));

  const renderSaveStatus = () => {
    switch (saveStatus) {
      case "saved":
        return (
          <span
            style={{
              fontSize: 12,
              color: "#52c41a",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                backgroundColor: "#52c41a",
              }}
            />
            Saved
          </span>
        );
      case "saving":
        return (
          <span
            style={{
              fontSize: 12,
              color: "#1677ff",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                backgroundColor: "#1677ff",
              }}
            />
            Saving...
          </span>
        );
      case "unsaved":
        return (
          <span
            style={{
              fontSize: 12,
              color: "#fa8c16",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                backgroundColor: "#fa8c16",
              }}
            />
            Unsaved changes
          </span>
        );
      case "conflict":
        return (
          <span
            style={{
              fontSize: 12,
              color: "#ff4d4f",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                backgroundColor: "#ff4d4f",
              }}
            />
            Conflict (40001)
          </span>
        );
    }
  };

  const breadcrumbItems = breadcrumbs.map((bc, idx) => {
    const isLast = idx === breadcrumbs.length - 1;
    return {
      title: isLast ? (
        <span style={{ color: "#ffffff", fontWeight: 500 }}>{bc.title}</span>
      ) : (
        <button
          type="button"
          onClick={() => onNavigateBreadcrumb?.(bc.id)}
          style={{
            background: "none",
            border: "none",
            padding: 0,
            cursor: "pointer",
            color: "#8c8c8c",
          }}
        >
          {bc.title}
        </button>
      ),
    };
  });

  return (
    <div
      style={{
        padding: "16px 32px 12px 32px",
        borderBottom: "1px solid #1a1a1a",
        backgroundColor: "#0e0e0e",
      }}
    >
      {/* Breadcrumbs & Status Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {breadcrumbs.length > 0 ? (
            <Breadcrumb items={breadcrumbItems} style={{ fontSize: 12 }} />
          ) : (
            <span style={{ fontSize: 12, color: "#666666" }}>
              Root document
            </span>
          )}
          <Tag
            color="default"
            style={{ fontSize: 10, lineHeight: "16px", padding: "0 6px" }}
          >
            {docType}
          </Tag>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {collabStatus && (
            <span
              style={{
                fontSize: 11,
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                color:
                  collabStatus === "connected"
                    ? "#52c41a"
                    : collabStatus === "connecting"
                      ? "#1677ff"
                      : collabStatus === "disconnected"
                        ? "#faad14"
                        : "#8c8c8c",
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  backgroundColor:
                    collabStatus === "connected"
                      ? "#52c41a"
                      : collabStatus === "connecting"
                        ? "#1677ff"
                        : collabStatus === "disconnected"
                          ? "#faad14"
                          : "#8c8c8c",
                }}
              />
              {collabStatus === "connected"
                ? "Live"
                : collabStatus === "connecting"
                  ? "Connecting..."
                  : collabStatus === "disconnected"
                    ? "Reconnecting..."
                    : "Offline"}
            </span>
          )}
          {renderSaveStatus()}
          {updatedAt && (
            <span style={{ fontSize: 11, color: "#555555" }}>
              {new Date(updatedAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          )}
        </div>
      </div>

      {/* Conflict Banner */}
      {saveStatus === "conflict" && (
        <Alert
          type="error"
          showIcon
          title="Document conflict detected (40001)"
          description="This document was modified by another user or session while you were editing."
          action={
            <div style={{ display: "flex", gap: 8 }}>
              <Button
                size="small"
                onClick={() => onResolveConflict?.("reload")}
              >
                Reload latest
              </Button>
              <Button
                size="small"
                danger
                onClick={() => onResolveConflict?.("overwrite")}
              >
                Overwrite
              </Button>
            </div>
          }
          style={{ marginBottom: 16 }}
        />
      )}

      {/* ClickUp-style Link Task or Doc Action Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 6,
          marginBottom: 10,
        }}
      >
        {linkedEntities.map((item) => (
          <Tag
            key={item.id}
            closable={Boolean(onUnlinkEntity)}
            closeIcon={
              <span
                role="img"
                title={`Unlink ${item.name}`}
                aria-label={`Unlink ${item.name}`}
                style={{ fontSize: 12, lineHeight: 1 }}
              >
                ×
              </span>
            }
            onClose={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onUnlinkEntity?.(item.id);
            }}
            onClick={() => onOpenEntityDetail?.(item.id, item.kind)}
            style={{
              cursor: onOpenEntityDetail ? "pointer" : "default",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              backgroundColor: "#191919",
              borderColor: "#2a2a2a",
              color: "#e0e0e0",
              fontSize: 12,
              padding: "2px 8px",
              borderRadius: 4,
              margin: 0,
            }}
          >
            {renderEntityKindIcon(item.kind, item.icon)}
            {item.code && (
              <span style={{ color: "#8c8c8c", fontSize: 11, fontWeight: 500 }}>
                {item.code}
              </span>
            )}
            <span
              style={{
                maxWidth: 160,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {item.name}
            </span>
          </Tag>
        ))}

        {onLinkEntity && (
          <Popover
            open={linkPopoverOpen}
            onOpenChange={setLinkPopoverOpen}
            trigger="click"
            placement="bottomLeft"
            content={
              <div style={{ width: 260 }}>
                <Input
                  size="small"
                  placeholder="Search task or doc..."
                  value={linkSearch}
                  onChange={(e) => setLinkSearch(e.target.value)}
                  style={{ marginBottom: 8 }}
                  autoFocus
                />
                <div
                  style={{
                    maxHeight: 200,
                    overflowY: "auto",
                    display: "flex",
                    flexDirection: "column",
                    gap: 2,
                  }}
                >
                  {filteredAvailable.length === 0 ? (
                    <div
                      style={{
                        padding: "8px 4px",
                        fontSize: 12,
                        color: "#777777",
                        textAlign: "center",
                      }}
                    >
                      No linkable entities found
                    </div>
                  ) : (
                    filteredAvailable.map((candidate) => (
                      <button
                        key={candidate.id}
                        type="button"
                        onClick={() => {
                          onLinkEntity(candidate.id);
                          setLinkPopoverOpen(false);
                          setLinkSearch("");
                        }}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "6px 8px",
                          borderRadius: 4,
                          border: "none",
                          background: "transparent",
                          cursor: "pointer",
                          textAlign: "left",
                          color: "#dddddd",
                          fontSize: 12,
                          width: "100%",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = "#262626";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = "transparent";
                        }}
                      >
                        {renderEntityKindIcon(candidate.kind, candidate.icon)}
                        {candidate.code && (
                          <span style={{ color: "#8c8c8c", fontSize: 11 }}>
                            {candidate.code}
                          </span>
                        )}
                        <span
                          style={{
                            flex: 1,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {candidate.name}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            }
          >
            <Button
              type="text"
              size="small"
              icon={<IconPopOut size={13} color="#8c8c8c" />}
              style={{
                fontSize: 12,
                color: "#8c8c8c",
                height: 24,
                padding: "0 6px",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              ↗ Link Task or Doc
            </Button>
          </Popover>
        )}
      </div>

      {/* Icon + Title Input */}
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Dropdown menu={{ items: emojiMenuItems }} trigger={["click"]}>
          <Button
            type="text"
            style={{
              fontSize: 24,
              height: 38,
              width: 38,
              padding: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#161616",
              border: "1px solid #222222",
              borderRadius: 6,
            }}
          >
            {icon || <IconPage size={20} color="#888888" />}
          </Button>
        </Dropdown>

        <Input
          value={title}
          placeholder="Untitled"
          onChange={(e) => onTitleChange(e.target.value)}
          variant="borderless"
          style={{
            fontSize: 26,
            fontWeight: 700,
            color: "#ffffff",
            padding: 0,
            lineHeight: 1.2,
          }}
        />
      </div>
    </div>
  );
};
