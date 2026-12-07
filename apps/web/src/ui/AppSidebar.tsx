import {
  Check,
  Cube,
  Folders,
  ListChecks,
  SidebarSimple,
} from "@phosphor-icons/react";
import { Dropdown, type MenuProps, Tooltip } from "antd";
import { useState } from "react";

export type SidebarKind = "task" | "asset" | "context";
export type SidebarRoleTier =
  | "studio_admin"
  | "studio_director"
  | "studio_artist"
  | "studio_anon";

const SIDEBAR_COLLAPSED_KEY = "realm.sidebarCollapsed";

function readStoredSidebarCollapsed(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

const NAV_ITEMS: ReadonlyArray<{
  kind: SidebarKind;
  label: string;
  renderIcon: () => React.ReactNode;
}> = [
  {
    kind: "task",
    label: "Tasks",
    renderIcon: () => <ListChecks size={17} weight="bold" />,
  },
  {
    kind: "asset",
    label: "Assets",
    renderIcon: () => <Cube size={17} weight="bold" />,
  },
  {
    kind: "context",
    label: "Contexts",
    renderIcon: () => <Folders size={17} weight="bold" />,
  },
];

const ROLE_META: Record<
  SidebarRoleTier,
  { shortLabel: string; initial: string }
> = {
  studio_admin: { shortLabel: "Admin", initial: "A" },
  studio_director: { shortLabel: "Director", initial: "D" },
  studio_artist: { shortLabel: "Artist", initial: "S" },
  studio_anon: { shortLabel: "Anon", initial: "?" },
};

const ROLE_ORDER: readonly SidebarRoleTier[] = [
  "studio_admin",
  "studio_director",
  "studio_artist",
  "studio_anon",
];

export interface AppSidebarProps {
  activeKind: SidebarKind;
  onSelectKind: (kind: SidebarKind) => void;
  role: SidebarRoleTier;
  onChangeRole?: ((role: SidebarRoleTier) => void) | undefined;
}

export function AppSidebar({
  activeKind,
  onSelectKind,
  role,
  onChangeRole,
}: AppSidebarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    readStoredSidebarCollapsed(),
  );

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const roleInfo = ROLE_META[role];

  const roleMenuItems: MenuProps["items"] = ROLE_ORDER.map((r) => {
    const info = ROLE_META[r];
    return {
      key: r,
      label: (
        <span
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            minWidth: 150,
          }}
        >
          <span>{info.shortLabel}</span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              color: "var(--text-4)",
              fontSize: "var(--fs-meta)",
            }}
          >
            <span>{r}</span>
            {r === role && <Check size={12} weight="bold" />}
          </span>
        </span>
      ),
    };
  });

  const userTrigger = (
    <button
      type="button"
      aria-label={onChangeRole ? "Switch role" : `Current role ${role}`}
      disabled={!onChangeRole}
      style={{
        width: "100%",
        border: "none",
        borderRadius: 6,
        background: "transparent",
        padding: collapsed ? "6px 0" : "6px 8px",
        display: "flex",
        alignItems: "center",
        justifyContent: collapsed ? "center" : "flex-start",
        gap: 10,
        cursor: onChangeRole ? "pointer" : "default",
        textAlign: "left",
        transition: "background-color 0.12s ease",
      }}
      onMouseEnter={(e) => {
        if (onChangeRole) {
          e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.04)";
        }
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = "transparent";
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 28,
          height: 28,
          borderRadius: "50%",
          backgroundColor: "#1f1f1f",
          border: "1px solid rgba(255, 255, 255, 0.14)",
          color: "var(--text-1)",
          fontSize: "var(--fs-meta)",
          fontWeight: 600,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        {roleInfo.initial}
      </span>
      {!collapsed && (
        <span
          style={{
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <span
            style={{
              fontSize: "var(--fs-pill)",
              fontWeight: 500,
              color: "var(--text-1)",
              lineHeight: "16px",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {roleInfo.shortLabel}
          </span>
          <span
            style={{
              fontSize: "var(--fs-meta)",
              color: "var(--text-4)",
              lineHeight: "15px",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {role}
          </span>
        </span>
      )}
    </button>
  );

  return (
    <aside
      aria-label="Primary navigation"
      style={{
        width: collapsed ? 56 : 216,
        flexShrink: 0,
        height: "100vh",
        position: "sticky",
        top: 0,
        display: "flex",
        flexDirection: "column",
        backgroundColor: "#111111",
        borderRight: "1px solid rgba(255, 255, 255, 0.08)",
        transition: "width 0.16s ease",
        userSelect: "none",
      }}
    >
      {/* Top header */}
      <div
        style={{
          height: 48,
          padding: collapsed ? "0 8px" : "0 12px 0 16px",
          display: "flex",
          alignItems: "center",
          justifyContent: collapsed ? "center" : "space-between",
          flexShrink: 0,
        }}
      >
        {!collapsed && (
          <span
            style={{
              fontSize: 15,
              fontWeight: 700,
              color: "#F5F5F5",
              letterSpacing: "-0.01em",
            }}
          >
            Realm
          </span>
        )}
        <Tooltip
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          placement="right"
        >
          <button
            type="button"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="realm-icon-btn"
            onClick={toggleCollapsed}
          >
            <SidebarSimple size={16} weight="bold" />
          </button>
        </Tooltip>
      </div>

      {/* Middle navigation */}
      <nav
        style={{
          flex: 1,
          padding: "8px",
          display: "flex",
          flexDirection: "column",
          gap: 2,
          overflowY: "auto",
        }}
      >
        {NAV_ITEMS.map((item) => {
          const isActive = item.kind === activeKind;
          const btn = (
            <button
              key={item.kind}
              type="button"
              aria-current={isActive ? "page" : undefined}
              className={`realm-sidebar-item${isActive ? " realm-sidebar-item--active" : ""}`}
              style={{
                justifyContent: collapsed ? "center" : "flex-start",
                padding: collapsed ? "8px 0" : "7px 10px",
              }}
              onClick={() => onSelectKind(item.kind)}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  flexShrink: 0,
                }}
              >
                {item.renderIcon()}
              </span>
              {!collapsed && <span>{item.label}</span>}
            </button>
          );

          return collapsed ? (
            <Tooltip key={item.kind} title={item.label} placement="right">
              {btn}
            </Tooltip>
          ) : (
            btn
          );
        })}
      </nav>

      {/* Bottom fixed role switcher */}
      <div
        style={{
          borderTop: "1px solid rgba(255, 255, 255, 0.06)",
          padding: "8px",
          flexShrink: 0,
        }}
      >
        {onChangeRole ? (
          <Dropdown
            placement="topLeft"
            trigger={["click"]}
            menu={{
              items: roleMenuItems,
              onClick: ({ key }) => onChangeRole(key as SidebarRoleTier),
            }}
          >
            {collapsed ? (
              <Tooltip
                title={`${roleInfo.shortLabel} (${role})`}
                placement="right"
              >
                {userTrigger}
              </Tooltip>
            ) : (
              userTrigger
            )}
          </Dropdown>
        ) : collapsed ? (
          <Tooltip title={`${roleInfo.shortLabel} (${role})`} placement="right">
            {userTrigger}
          </Tooltip>
        ) : (
          userTrigger
        )}
      </div>
    </aside>
  );
}
