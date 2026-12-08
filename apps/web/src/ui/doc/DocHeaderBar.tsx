import { Alert, Breadcrumb, Button, Dropdown, Input, Tag } from "antd";
import type React from "react";
import { IconPage } from "../icons";

export type SaveStatus = "saved" | "saving" | "unsaved" | "conflict";

export interface DocBreadcrumbItem {
  id: string;
  title: string;
}

export interface DocHeaderBarProps {
  title: string;
  icon?: string | null;
  docType?: string;
  updatedAt?: string;
  saveStatus: SaveStatus;
  breadcrumbs?: DocBreadcrumbItem[];
  onTitleChange: (nextTitle: string) => void;
  onIconChange?: (nextIcon: string) => void;
  onNavigateBreadcrumb?: (docId: string) => void;
  onResolveConflict?: (action: "reload" | "overwrite") => void;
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
  breadcrumbs = [],
  onTitleChange,
  onIconChange,
  onNavigateBreadcrumb,
  onResolveConflict,
}) => {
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
