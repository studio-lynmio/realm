import { Check, FlowArrow, Palette, Trash } from "@phosphor-icons/react";
import { Dropdown, type MenuProps, Tooltip } from "antd";
import { useState } from "react";
import { ColorCustomizerModal } from "./ColorCustomizerModal";
import {
  getDomainIcon,
  IconAdd,
  IconMore,
  IconSidebar,
  KIND_ICONS,
} from "./icons";
import {
  SidebarTreeList,
  type SidebarTreeNode,
  type SidebarTreeSection,
} from "./SidebarTree";

export type { SidebarTreeNode, SidebarTreeSection };

export type SidebarDomainId = string;

export interface SidebarPerspectiveItem {
  id: string;
  label: string;
  status: "ready" | "placeholder";
  target?: {
    kind: "task" | "asset" | "context";
  };
}

export interface SidebarDomainItem {
  id: SidebarDomainId;
  label: string;
  placement: "primary" | "bottom";
  perspectives: readonly SidebarPerspectiveItem[];
}

export interface SidebarRoleOption {
  value: string;
  shortLabel: string;
  initial: string;
}

export interface SidebarAccentOption {
  id: string;
  label: string;
  hex: string;
}

const DEFAULT_SIDEBAR_ACCENTS: readonly SidebarAccentOption[] = [
  { id: "yellow", label: "Industrial Yellow", hex: "#ffcc00" },
  { id: "blue", label: "Ice Blue", hex: "#38bdf8" },
  { id: "violet", label: "Electric Violet", hex: "#a78bfa" },
  { id: "green", label: "Mint Green", hex: "#4ade80" },
  { id: "rose", label: "Coral Rose", hex: "#fb7185" },
  { id: "white", label: "Monochrome White", hex: "#e5e5e5" },
];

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

function renderDomainIcon(id: SidebarDomainId) {
  const Icon = getDomainIcon(id);
  return <Icon size={18} />;
}

function renderPerspectiveIcon(item: SidebarPerspectiveItem) {
  const kind = item.target?.kind;
  if (kind === "task") {
    return <KIND_ICONS.task size={15} />;
  }
  if (kind === "asset") {
    return <KIND_ICONS.asset size={15} />;
  }
  if (kind === "context") {
    return <KIND_ICONS.context size={15} />;
  }
  return null;
}

export interface AppSidebarProps {
  domains: readonly SidebarDomainItem[];
  extensibleLenses?: readonly SidebarDomainItem[];
  activeDomain: SidebarDomainId;
  activePerspectiveId: string;
  onSelectDomain: (domainId: SidebarDomainId) => void;
  onSelectPerspective: (perspectiveId: string) => void;
  treeSection?: SidebarTreeSection | undefined;
  role: string;
  roleOptions: readonly SidebarRoleOption[];
  onChangeRole?: ((role: string) => void) | undefined;
  userLabel?: string | undefined;
  onSignOut?: (() => void) | undefined;
  trashCount?: number | undefined;
  trashActive?: boolean | undefined;
  onOpenTrash?: (() => void) | undefined;
  workflowsActive?: boolean | undefined;
  onOpenWorkflows?: (() => void) | undefined;
  showTaskOperationTooltips?: boolean | undefined;
  onToggleShowTaskOperationTooltips?: ((show: boolean) => void) | undefined;
  accentOptions?: readonly SidebarAccentOption[] | undefined;
  activeAccentId?: string | undefined;
  onSelectAccent?: ((id: string) => void) | undefined;
}

export function AppSidebar({
  domains,
  extensibleLenses,
  activeDomain,
  activePerspectiveId,
  onSelectDomain,
  onSelectPerspective,
  treeSection,
  role,
  roleOptions,
  onChangeRole,
  userLabel,
  onSignOut,
  trashCount,
  trashActive,
  onOpenTrash,
  workflowsActive,
  onOpenWorkflows,
  showTaskOperationTooltips,
  onToggleShowTaskOperationTooltips,
  accentOptions,
  activeAccentId,
  onSelectAccent,
}: AppSidebarProps) {
  const [isColorModalOpen, setIsColorModalOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    readStoredSidebarCollapsed(),
  );
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);

  const setCollapsedPersisted = (next: boolean) => {
    setCollapsed(next);
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const toggleCollapsed = () => {
    setCollapsedPersisted(!collapsed);
  };

  const allDomains = [
    ...domains,
    ...(extensibleLenses ?? []).filter(
      (l) => !domains.some((d) => d.id === l.id),
    ),
  ];
  const primaryDomains = domains.filter((d) => d.placement === "primary");
  const bottomDomains = domains.filter((d) => d.placement === "bottom");
  const currentDomain =
    allDomains.find((d) => d.id === activeDomain) ??
    domains[domains.length - 1];

  const isExtensibleActive = (extensibleLenses ?? []).some(
    (l) => l.id === activeDomain,
  );
  const activeExtensibleLens = (extensibleLenses ?? []).find(
    (l) => l.id === activeDomain,
  );

  const extensibleMenuItems: MenuProps["items"] = (extensibleLenses ?? []).map(
    (lens) => {
      const isSelected = lens.id === activeDomain;
      const Icon = getDomainIcon(lens.id);
      return {
        key: lens.id,
        icon: <Icon size={16} />,
        label: (
          <span
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              minWidth: 140,
            }}
          >
            <span>{lens.label}</span>
            {isSelected && <Check size={12} weight="bold" />}
          </span>
        ),
      };
    },
  );

  const roleInfo = roleOptions.find((opt) => opt.value === role) ?? {
    value: role,
    shortLabel: role,
    initial: role.slice(0, 1).toUpperCase() || "?",
  };
  const avatarInitial =
    userLabel && userLabel.trim().length > 0
      ? userLabel.trim().slice(0, 1).toUpperCase()
      : roleInfo.initial;
  const hasUserMenu = Boolean(
    onChangeRole ||
      onSignOut ||
      onToggleShowTaskOperationTooltips ||
      onSelectAccent,
  );

  const accentSwatches = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        padding: "4px 2px",
        minWidth: 150,
      }}
    >
      <span
        style={{
          fontSize: "var(--fs-meta)",
          color: "var(--text-4)",
          fontWeight: 500,
        }}
      >
        Accent Color
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        {(accentOptions ?? DEFAULT_SIDEBAR_ACCENTS).map((opt) => {
          const isSelected = opt.id === (activeAccentId ?? "yellow");
          return (
            <button
              key={opt.id}
              type="button"
              title={opt.label}
              aria-label={opt.label}
              onClick={(e) => {
                e.stopPropagation();
                onSelectAccent?.(opt.id);
              }}
              style={{
                width: 18,
                height: 18,
                borderRadius: "50%",
                backgroundColor: opt.hex,
                border: isSelected
                  ? "2px solid #ffffff"
                  : "1px solid rgba(255, 255, 255, 0.2)",
                boxShadow: isSelected ? `0 0 0 1px ${opt.hex}` : "none",
                cursor: "pointer",
                padding: 0,
                outline: "none",
              }}
            />
          );
        })}
      </div>
    </div>
  );

  const roleMenuItems: MenuProps["items"] = [
    ...roleOptions.map((opt) => ({
      key: opt.value,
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
          <span>{opt.shortLabel}</span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              color: "var(--text-4)",
              fontSize: "var(--fs-meta)",
            }}
          >
            <span>{opt.value}</span>
            {opt.value === role && <Check size={12} weight="bold" />}
          </span>
        </span>
      ),
    })),
    ...(onToggleShowTaskOperationTooltips
      ? [
          { type: "divider" as const },
          {
            key: "pref-toggle-tooltips",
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
                <span>Show Task Operation Tooltips</span>
                {showTaskOperationTooltips && <Check size={12} weight="bold" />}
              </span>
            ),
          },
        ]
      : []),
    { type: "divider" as const },
    {
      key: "pref-accent-swatches",
      label: accentSwatches,
    },
    {
      key: "pref-customize-colors",
      label: (
        <span
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            minWidth: 150,
          }}
        >
          <Palette size={14} />
          <span>Customize Colors…</span>
        </span>
      ),
    },
  ];

  const signOutMenuItems: MenuProps["items"] = [
    {
      key: "account-info",
      disabled: true,
      label: (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ color: "var(--text-1)", fontWeight: 500 }}>
            {userLabel ?? roleInfo.shortLabel}
          </span>
          <span style={{ color: "var(--text-4)", fontSize: "var(--fs-meta)" }}>
            {role}
          </span>
        </div>
      ),
    },
    ...(onToggleShowTaskOperationTooltips
      ? [
          { type: "divider" as const },
          {
            key: "pref-toggle-tooltips",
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
                <span>Show Task Operation Tooltips</span>
                {showTaskOperationTooltips && <Check size={12} weight="bold" />}
              </span>
            ),
          },
        ]
      : []),
    { type: "divider" as const },
    {
      key: "pref-accent-swatches-signout",
      label: accentSwatches,
    },
    {
      key: "pref-customize-colors-signout",
      label: (
        <span
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            minWidth: 150,
          }}
        >
          <Palette size={14} />
          <span>Customize Colors…</span>
        </span>
      ),
    },
    ...(onSignOut
      ? [
          { type: "divider" as const },
          {
            key: "sign-out",
            label: "Sign out",
          },
        ]
      : []),
  ];

  const userTrigger = (
    <button
      type="button"
      aria-label={
        onChangeRole
          ? "Switch role"
          : onSignOut
            ? "Account menu"
            : onToggleShowTaskOperationTooltips
              ? "Preferences menu"
              : `Current role ${role}`
      }
      disabled={!hasUserMenu}
      style={{
        width: 38,
        height: 38,
        border: "none",
        borderRadius: 6,
        background: "transparent",
        padding: 0,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: hasUserMenu ? "pointer" : "default",
        transition: "background-color 0.12s ease",
      }}
      onMouseEnter={(e) => {
        if (hasUserMenu) {
          e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.06)";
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
        {avatarInitial}
      </span>
    </button>
  );

  const renderDomainButton = (domain: SidebarDomainItem) => {
    const isActive =
      domain.id === activeDomain && !trashActive && !workflowsActive;
    return (
      <Tooltip key={domain.id} title={domain.label} placement="right">
        <button
          type="button"
          aria-label={domain.label}
          aria-pressed={isActive}
          className={`realm-rail-btn${isActive ? " realm-rail-btn--active" : ""}`}
          onClick={() => {
            onSelectDomain(domain.id);
            if (collapsed) {
              setCollapsedPersisted(false);
            }
          }}
        >
          {renderDomainIcon(domain.id)}
        </button>
      </Tooltip>
    );
  };

  const renderExtensibleMenuButton = () => {
    if (!extensibleLenses || extensibleLenses.length === 0) {
      return null;
    }
    const tooltipTitle = activeExtensibleLens
      ? `More Lenses: ${activeExtensibleLens.label}`
      : "More Lenses (...)";

    return (
      <Dropdown
        key="extensible-lenses-dropdown"
        placement="rightTop"
        trigger={["click"]}
        menu={{
          items: extensibleMenuItems,
          onClick: ({ key }) => {
            onSelectDomain(key);
            if (collapsed) {
              setCollapsedPersisted(false);
            }
          },
        }}
      >
        <Tooltip title={tooltipTitle} placement="right">
          <button
            type="button"
            aria-label="More lenses"
            aria-haspopup="true"
            aria-pressed={isExtensibleActive}
            className={`realm-rail-btn${isExtensibleActive ? " realm-rail-btn--active" : ""}`}
          >
            <IconMore size={18} />
          </button>
        </Tooltip>
      </Dropdown>
    );
  };

  return (
    <aside
      aria-label="Primary navigation"
      style={{
        display: "flex",
        flexShrink: 0,
        height: "100vh",
        position: "sticky",
        top: 0,
        userSelect: "none",
      }}
    >
      {/* Sidebar 1: 56px fixed domain rail */}
      <div
        style={{
          width: 56,
          flexShrink: 0,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          backgroundColor: "#0f0f0f",
          borderRight: "1px solid rgba(255, 255, 255, 0.08)",
        }}
      >
        {/* Top collapse/expand toggle (fixed in 48px header) */}
        <div
          style={{
            height: 48,
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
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
              <IconSidebar size={16} />
            </button>
          </Tooltip>
        </div>

        {/* Primary domains */}
        <nav
          aria-label="Work domains"
          style={{
            flex: 1,
            width: "100%",
            padding: "6px 0",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 4,
            overflowY: "auto",
          }}
        >
          {primaryDomains.map(renderDomainButton)}
          {renderExtensibleMenuButton()}
        </nav>

        {/* Bottom ontology domain + role switcher */}
        <div
          style={{
            width: "100%",
            borderTop: "1px solid rgba(255, 255, 255, 0.06)",
            padding: "8px 0",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 6,
            flexShrink: 0,
          }}
        >
          {bottomDomains.map(renderDomainButton)}

          {onOpenWorkflows && (
            <Tooltip title="Workflows" placement="right">
              <button
                type="button"
                aria-label="Open Workflows"
                className={`realm-rail-btn${workflowsActive ? " realm-rail-btn--active" : ""}`}
                onClick={onOpenWorkflows}
                style={{ position: "relative" }}
              >
                <FlowArrow size={18} weight="bold" />
              </button>
            </Tooltip>
          )}

          {onOpenTrash && (
            <Tooltip
              title={(trashCount ?? 0) > 0 ? `Trash (${trashCount})` : "Trash"}
              placement="right"
            >
              <button
                type="button"
                aria-label="Open Trash"
                className={`realm-rail-btn ${trashActive ? "realm-rail-btn--active" : ""}`}
                onClick={onOpenTrash}
                style={{ position: "relative" }}
              >
                <Trash size={18} weight="bold" />
              </button>
            </Tooltip>
          )}

          {onChangeRole ? (
            <Dropdown
              placement="topLeft"
              trigger={["click"]}
              open={roleMenuOpen}
              onOpenChange={setRoleMenuOpen}
              menu={{
                items: roleMenuItems,
                onClick: ({ key, domEvent }) => {
                  if (key === "pref-toggle-tooltips") {
                    domEvent.stopPropagation();
                    onToggleShowTaskOperationTooltips?.(
                      !showTaskOperationTooltips,
                    );
                  } else if (
                    key === "pref-customize-colors" ||
                    key === "pref-customize-colors-signout"
                  ) {
                    domEvent.stopPropagation();
                    setRoleMenuOpen(false);
                    setIsColorModalOpen(true);
                  } else if (key !== "pref-accent-swatches") {
                    onChangeRole(key);
                  }
                },
              }}
            >
              <Tooltip
                title={`${roleInfo.shortLabel} (${role})`}
                placement="right"
                {...(roleMenuOpen ? { open: false } : {})}
              >
                {userTrigger}
              </Tooltip>
            </Dropdown>
          ) : onSignOut || onToggleShowTaskOperationTooltips ? (
            <Dropdown
              placement="topLeft"
              trigger={["click"]}
              open={roleMenuOpen}
              onOpenChange={setRoleMenuOpen}
              menu={{
                items: signOutMenuItems,
                onClick: ({ key, domEvent }) => {
                  if (key === "pref-toggle-tooltips") {
                    domEvent.stopPropagation();
                    onToggleShowTaskOperationTooltips?.(
                      !showTaskOperationTooltips,
                    );
                  } else if (
                    key === "pref-customize-colors" ||
                    key === "pref-customize-colors-signout"
                  ) {
                    domEvent.stopPropagation();
                    setRoleMenuOpen(false);
                    setIsColorModalOpen(true);
                  } else if (key === "sign-out") {
                    onSignOut?.();
                  }
                },
              }}
            >
              <Tooltip
                title={userLabel ? `${userLabel} (${role})` : role}
                placement="right"
                {...(roleMenuOpen ? { open: false } : {})}
              >
                {userTrigger}
              </Tooltip>
            </Dropdown>
          ) : (
            <Tooltip
              title={`${roleInfo.shortLabel} (${role})`}
              placement="right"
            >
              {userTrigger}
            </Tooltip>
          )}
        </div>
      </div>

      <ColorCustomizerModal
        open={isColorModalOpen}
        onClose={() => setIsColorModalOpen(false)}
      />

      {/* Sidebar 2: 240px collapsible perspective panel */}
      {!collapsed && currentDomain && (
        <div
          style={{
            width: 240,
            flexShrink: 0,
            height: "100%",
            display: "flex",
            flexDirection: "column",
            backgroundColor: "#131313",
            borderRight: "1px solid rgba(255, 255, 255, 0.08)",
          }}
        >
          <div
            style={{
              height: 48,
              padding: "0 14px",
              display: "flex",
              alignItems: "center",
              flexShrink: 0,
            }}
          >
            <span
              style={{
                fontSize: 16,
                fontWeight: 600,
                color: "var(--text-1)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {currentDomain.label}
            </span>
          </div>

          <nav
            aria-label={`${currentDomain.label} perspectives`}
            style={{
              ...(treeSection
                ? { flexShrink: 0 }
                : { flex: 1, overflowY: "auto" }),
              padding: "6px 8px",
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            {currentDomain.perspectives.map((item) => {
              const isActive = item.id === activePerspectiveId;
              const isPlaceholder = item.status === "placeholder";
              const icon = renderPerspectiveIcon(item);

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  className={`realm-sidebar-item${
                    isActive ? " realm-sidebar-item--active" : ""
                  }${isPlaceholder ? " realm-sidebar-item--placeholder" : ""}`}
                  style={{
                    justifyContent: "flex-start",
                    padding: "7px 10px",
                  }}
                  onClick={() => onSelectPerspective(item.id)}
                >
                  {icon && (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        flexShrink: 0,
                      }}
                    >
                      {icon}
                    </span>
                  )}
                  <span
                    style={{
                      minWidth: 0,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {item.label}
                  </span>
                  {isPlaceholder && (
                    <span className="realm-sidebar-tbd">TBD</span>
                  )}
                </button>
              );
            })}
          </nav>

          {treeSection && (
            <div
              style={{
                flex: 1,
                minHeight: 0,
                borderTop: "1px solid rgba(255, 255, 255, 0.06)",
                padding: "8px 6px",
                display: "flex",
                flexDirection: "column",
                overflowY: "auto",
              }}
            >
              <div
                style={{
                  padding: "2px 6px 6px 8px",
                  fontSize: "var(--fs-control)",
                  fontWeight: 500,
                  color: "var(--text-4)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexShrink: 0,
                }}
              >
                {treeSection.onClickTitle ? (
                  <button
                    type="button"
                    onClick={treeSection.onClickTitle}
                    style={{
                      border: "none",
                      background: "transparent",
                      padding: "1px 4px",
                      marginLeft: -4,
                      borderRadius: 4,
                      fontSize: "var(--fs-control)",
                      fontWeight: treeSection.titleActive ? 600 : 500,
                      color: treeSection.titleActive
                        ? "var(--accent-yellow)"
                        : "var(--text-4)",
                      cursor: "pointer",
                      transition: "color 0.12s ease",
                    }}
                    onMouseEnter={(e) => {
                      if (!treeSection.titleActive) {
                        e.currentTarget.style.color = "var(--text-1)";
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!treeSection.titleActive) {
                        e.currentTarget.style.color = "var(--text-4)";
                      }
                    }}
                  >
                    {treeSection.title}
                  </button>
                ) : (
                  <span>{treeSection.title}</span>
                )}
                {treeSection.onAdd && (
                  <Tooltip
                    title={treeSection.addLabel ?? `Add ${treeSection.title}`}
                    placement="right"
                  >
                    <button
                      type="button"
                      aria-label={
                        treeSection.addLabel ?? `Add ${treeSection.title}`
                      }
                      className="realm-icon-btn"
                      style={{ width: 22, height: 22 }}
                      onClick={treeSection.onAdd}
                    >
                      <IconAdd size={13} />
                    </button>
                  </Tooltip>
                )}
              </div>
              {treeSection.nodes.length === 0 ? (
                <div
                  style={{
                    padding: "6px 8px",
                    fontSize: "var(--fs-meta)",
                    color: "var(--text-4)",
                  }}
                >
                  {treeSection.emptyText ?? "Empty"}
                </div>
              ) : (
                <SidebarTreeList section={treeSection} />
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
