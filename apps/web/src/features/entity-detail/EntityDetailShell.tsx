import { Button, Drawer, Modal, Space } from "antd";
import type { ReactNode } from "react";
import { REALM_PALETTE } from "../../ui/theme";
import type { RightPanelTab } from "./EntityRightRail";

export type DetailContainerMode = "modal" | "drawer";

export const DETAIL_MODE_STORAGE_KEY = "realm.detailViewMode";
export const RIGHT_COLLAPSED_STORAGE_KEY = "realm.detailRightCollapsed";

export function readStoredDetailMode(): DetailContainerMode {
  if (typeof window === "undefined") {
    return "modal";
  }
  try {
    const val = window.localStorage.getItem(DETAIL_MODE_STORAGE_KEY);
    return val === "drawer" ? "drawer" : "modal";
  } catch {
    return "modal";
  }
}

export function readStoredRightCollapsed(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(RIGHT_COLLAPSED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export interface EntityDetailShellProps {
  containerMode: DetailContainerMode;
  rightCollapsed: boolean;
  rightTab: RightPanelTab;
  onSelectRightTab: (tab: RightPanelTab) => void;
  headerTitle: ReactNode;
  leftWorkspace: ReactNode;
  rightPanelContent: ReactNode;
  onClose: () => void;
}

export function EntityDetailShell({
  containerMode,
  rightCollapsed,
  rightTab,
  onSelectRightTab,
  headerTitle,
  leftWorkspace,
  rightPanelContent,
  onClose,
}: EntityDetailShellProps) {
  if (containerMode === "drawer") {
    return (
      <Drawer
        open
        size={680}
        closable={false}
        onClose={onClose}
        title={headerTitle}
        data-testid="entity-detail-drawer"
        styles={{
          header: {
            padding: "12px 16px",
            borderBottom: `1px solid ${REALM_PALETTE.border}`,
          },
          body: { padding: "16px 20px" },
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {leftWorkspace}
          <div
            style={{
              borderTop: `1px solid ${REALM_PALETTE.border}`,
              paddingTop: 16,
            }}
          >
            <Space size={6} style={{ marginBottom: 12 }}>
              <Button
                size="small"
                type={rightTab === "activity" ? "primary" : "default"}
                onClick={() => onSelectRightTab("activity")}
              >
                Activity
              </Button>
              <Button
                size="small"
                type={rightTab === "relationships" ? "primary" : "default"}
                onClick={() => onSelectRightTab("relationships")}
              >
                Relationships
              </Button>
            </Space>
            {rightPanelContent}
          </div>
        </div>
      </Drawer>
    );
  }

  return (
    <Modal
      open
      centered
      transitionName=""
      maskTransitionName=""
      width="min(1560px, calc(100vw - 56px))"
      closable={false}
      footer={null}
      onCancel={onClose}
      title={headerTitle}
      data-testid="entity-detail-modal"
      styles={{
        container: {
          padding: 0,
          overflow: "hidden",
          backgroundColor: "#111111",
          border: "1px solid rgba(255, 255, 255, 0.09)",
          borderRadius: 8,
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.78)",
        },
        header: {
          margin: 0,
          padding: "10px 16px",
          backgroundColor: "#141414",
          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
        },
        body: { padding: 0 },
      }}
    >
      <div
        style={{
          height: "calc(100vh - 110px)",
          display: "grid",
          gridTemplateColumns: rightCollapsed ? "1fr" : "minmax(0, 1fr) 360px",
          overflow: "hidden",
        }}
      >
        {leftWorkspace}
        {!rightCollapsed && (
          <div
            style={{
              height: "100%",
              overflowY: "auto",
              padding: "16px 20px",
              borderLeft: "1px solid rgba(255, 255, 255, 0.08)",
              backgroundColor: "#0e0e0e",
            }}
          >
            {rightPanelContent}
          </div>
        )}
      </div>
    </Modal>
  );
}
