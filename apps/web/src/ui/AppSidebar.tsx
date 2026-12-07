import { Check } from "@phosphor-icons/react";
import { Dropdown, type MenuProps, Tooltip } from "antd";
import { type ReactNode, useState } from "react";
import {
  DOMAIN_ICONS,
  IconAdd,
  IconCaretRight,
  IconSidebar,
  KIND_ICONS,
} from "./icons";
import { StatusGlyph } from "./status-glyph";

export type SidebarDomainId =
  | "opm"
  | "discovery"
  | "assets"
  | "shots"
  | "gtm_ops"
  | "engineering"
  | "ontology";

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
  const Icon = DOMAIN_ICONS[id];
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

export interface SidebarTreeNode {
  id: string;
  label: string;
  status?: string;
  kind?: "task" | "context";
  children: readonly SidebarTreeNode[];
}

export interface SidebarTreeSection {
  title: string;
  emptyText?: string;
  nodes: readonly SidebarTreeNode[];
  activeNodeId: string | null;
  onSelectNode: (id: string) => void;
  onAdd?: () => void;
  addLabel?: string;
}

export interface AppSidebarProps {
  domains: readonly SidebarDomainItem[];
  activeDomain: SidebarDomainId;
  activePerspectiveId: string;
  onSelectDomain: (domainId: SidebarDomainId) => void;
  onSelectPerspective: (perspectiveId: string) => void;
  treeSection?: SidebarTreeSection | undefined;
  role: string;
  roleOptions: readonly SidebarRoleOption[];
  onChangeRole?: ((role: string) => void) | undefined;
}

export function AppSidebar({
  domains,
  activeDomain,
  activePerspectiveId,
  onSelectDomain,
  onSelectPerspective,
  treeSection,
  role,
  roleOptions,
  onChangeRole,
}: AppSidebarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    readStoredSidebarCollapsed(),
  );
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [collapsedTreeIds, setCollapsedTreeIds] = useState<Set<string>>(
    () => new Set(),
  );

  const toggleTreeNode = (id: string) => {
    setCollapsedTreeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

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

  const primaryDomains = domains.filter((d) => d.placement === "primary");
  const bottomDomains = domains.filter((d) => d.placement === "bottom");
  const currentDomain =
    domains.find((d) => d.id === activeDomain) ?? domains[domains.length - 1];

  const roleInfo = roleOptions.find((opt) => opt.value === role) ?? {
    value: role,
    shortLabel: role,
    initial: role.slice(0, 1).toUpperCase() || "?",
  };

  const roleMenuItems: MenuProps["items"] = roleOptions.map((opt) => ({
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
  }));

  const userTrigger = (
    <button
      type="button"
      aria-label={onChangeRole ? "Switch role" : `Current role ${role}`}
      disabled={!onChangeRole}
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
        cursor: onChangeRole ? "pointer" : "default",
        transition: "background-color 0.12s ease",
      }}
      onMouseEnter={(e) => {
        if (onChangeRole) {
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
        {roleInfo.initial}
      </span>
    </button>
  );

  const renderDomainButton = (domain: SidebarDomainItem) => {
    const isActive = domain.id === activeDomain;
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

  const renderTreeNodes = (
    nodes: readonly SidebarTreeNode[],
    depth: number,
  ): ReactNode =>
    nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = hasChildren && !collapsedTreeIds.has(node.id);
      const isActive = treeSection?.activeNodeId === node.id;
      return (
        <div key={node.id}>
          <div
            className={`realm-sidebar-item${
              isActive ? " realm-sidebar-item--active" : ""
            }`}
            style={{
              padding: "4px 6px",
              paddingLeft: 8 + depth * 14,
              gap: 4,
              fontSize: "var(--fs-pill)",
            }}
          >
            {hasChildren ? (
              <button
                type="button"
                aria-label={isExpanded ? "Collapse" : "Expand"}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleTreeNode(node.id);
                }}
                style={{
                  width: 16,
                  height: 16,
                  padding: 0,
                  border: "none",
                  background: "transparent",
                  color: "var(--text-3)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  transform: isExpanded ? "rotate(90deg)" : "none",
                  transition: "transform 0.12s ease",
                }}
              >
                <IconCaretRight size={11} />
              </button>
            ) : (
              <span
                aria-hidden="true"
                style={{ width: 16, height: 16, flexShrink: 0 }}
              />
            )}
            <button
              type="button"
              aria-current={isActive ? "page" : undefined}
              onClick={() => treeSection?.onSelectNode(node.id)}
              style={{
                flex: 1,
                minWidth: 0,
                padding: 0,
                border: "none",
                background: "transparent",
                color: "inherit",
                font: "inherit",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                textAlign: "left",
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  flexShrink: 0,
                  color: "var(--text-3)",
                }}
              >
                {node.status ? (
                  <StatusGlyph status={node.status} size={13} />
                ) : (
                  <KIND_ICONS.context size={14} />
                )}
              </span>
              <span
                style={{
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {node.label}
              </span>
            </button>
          </div>
          {isExpanded && renderTreeNodes(node.children, depth + 1)}
        </div>
      );
    });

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

          {onChangeRole ? (
            <Dropdown
              placement="topLeft"
              trigger={["click"]}
              open={roleMenuOpen}
              onOpenChange={setRoleMenuOpen}
              menu={{
                items: roleMenuItems,
                onClick: ({ key }) => onChangeRole(key),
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

      {/* Sidebar 2: 200px collapsible perspective panel */}
      {!collapsed && currentDomain && (
        <div
          style={{
            width: 200,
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
                fontSize: "var(--fs-section)",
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
                  fontSize: "var(--fs-meta)",
                  fontWeight: 500,
                  color: "var(--text-4)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexShrink: 0,
                }}
              >
                <span>{treeSection.title}</span>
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
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 1,
                  }}
                >
                  {renderTreeNodes(treeSection.nodes, 0)}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
