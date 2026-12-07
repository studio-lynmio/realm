import {
  Button,
  Dropdown,
  Input,
  Modal,
  Popover,
  Space,
  Tooltip,
  Typography,
} from "antd";
import { useState } from "react";
import {
  IconAdd,
  IconChevronDown,
  IconCopyLink,
  IconGear,
  IconPopOut,
  IconRename,
  IconTrash,
} from "./icons";

export interface ExternalLinkItemView {
  id: string;
  url: string;
  label?: string;
}

export interface ResolvedExternalLinkView {
  id: string;
  appName: string;
  displayLabel: string;
  href: string;
  isCustomScheme: boolean;
}

export interface ExternalLinkRuleView {
  id: string;
  appName: string;
  matchRegex: string;
  rewriteTemplate?: string;
  builtIn?: boolean;
}

export interface ExternalLinksControlProps {
  rawLinks: readonly ExternalLinkItemView[];
  resolvedLinks: readonly ResolvedExternalLinkView[];
  rules: readonly ExternalLinkRuleView[];
  editable: boolean;
  variant?: "bar" | "paste-row";
  onSaveLinks: (nextLinks: ExternalLinkItemView[]) => Promise<void> | void;
  onSaveRules?: (nextRules: ExternalLinkRuleView[]) => void;
  resolveCandidateLink?: (url: string) => ResolvedExternalLinkView | null;
  onNotifySuccess?: (msg: string) => void;
}

export function ExternalLinksControl({
  rawLinks,
  resolvedLinks,
  rules,
  editable,
  variant = "bar",
  onSaveLinks,
  onSaveRules,
  resolveCandidateLink,
  onNotifySuccess,
}: ExternalLinksControlProps) {
  const [linksModalOpen, setLinksModalOpen] = useState(false);
  const [addPopoverOpen, setAddPopoverOpen] = useState(false);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [newUrl, setNewUrl] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [saving, setSaving] = useState(false);

  const [ruleAppName, setRuleAppName] = useState("");
  const [ruleRegex, setRuleRegex] = useState("");
  const [ruleRewrite, setRuleRewrite] = useState("");

  const handleAddLink = async () => {
    const trimmedUrl = newUrl.trim();
    if (!trimmedUrl) return;
    setSaving(true);
    try {
      const next: ExternalLinkItemView[] = [
        ...rawLinks,
        {
          id: `ext-${Date.now()}`,
          url: trimmedUrl,
          ...(newLabel.trim() ? { label: newLabel.trim() } : {}),
        },
      ];
      await onSaveLinks(next);
      setNewUrl("");
      setNewLabel("");
      setAddPopoverOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handlePasteSourceClick = async () => {
    let clipboardText = "";
    if (typeof navigator !== "undefined" && navigator.clipboard?.readText) {
      try {
        clipboardText = (await navigator.clipboard.readText()).trim();
      } catch {
        clipboardText = "";
      }
    }
    if (clipboardText && resolveCandidateLink) {
      const resolved = resolveCandidateLink(clipboardText);
      if (resolved) {
        setSaving(true);
        try {
          await onSaveLinks([
            ...rawLinks,
            { id: `ext-${Date.now()}`, url: clipboardText },
          ]);
          onNotifySuccess?.(`Added: ${resolved.displayLabel}`);
        } finally {
          setSaving(false);
        }
        return;
      }
      setNewUrl(clipboardText);
    }
    setAddPopoverOpen(true);
  };

  const handleRemoveLink = async (id: string) => {
    setSaving(true);
    try {
      await onSaveLinks(rawLinks.filter((l) => l.id !== id));
    } finally {
      setSaving(false);
    }
  };

  const handleAddRule = () => {
    if (!onSaveRules || !ruleAppName.trim() || !ruleRegex.trim()) {
      return;
    }
    const next: ExternalLinkRuleView[] = [
      ...rules.filter((r) => !r.builtIn),
      {
        id: `rule-${Date.now()}`,
        appName: ruleAppName.trim(),
        matchRegex: ruleRegex.trim(),
        ...(ruleRewrite.trim() ? { rewriteTemplate: ruleRewrite.trim() } : {}),
        builtIn: false,
      },
    ];
    onSaveRules(next);
    setRuleAppName("");
    setRuleRegex("");
    setRuleRewrite("");
  };

  const handleRemoveRule = (id: string) => {
    if (!onSaveRules) return;
    onSaveRules(rules.filter((r) => !r.builtIn && r.id !== id));
  };

  const addLinkForm = (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <Input
        size="small"
        placeholder="URL, deeplink (notion://, kmtrigger://), or shorthand"
        value={newUrl}
        onChange={(e) => setNewUrl(e.target.value)}
        onPressEnter={() => void handleAddLink()}
      />
      <Input
        size="small"
        placeholder="Optional label (e.g. Open in Antigravity)"
        value={newLabel}
        onChange={(e) => setNewLabel(e.target.value)}
        onPressEnter={() => void handleAddLink()}
      />
      <Space style={{ justifyContent: "space-between", width: "100%" }}>
        {onSaveRules ? (
          <Button
            size="small"
            icon={<IconGear size={13} />}
            onClick={() => {
              setAddPopoverOpen(false);
              setRulesModalOpen(true);
            }}
          >
            Link rules
          </Button>
        ) : (
          <span />
        )}
        <Button
          size="small"
          type="primary"
          loading={saving}
          disabled={!newUrl.trim()}
          onClick={() => void handleAddLink()}
        >
          Add link
        </Button>
      </Space>
    </div>
  );

  return (
    <>
      {variant === "paste-row" ? (
        editable && resolvedLinks.length === 0 ? (
          <Popover
            open={addPopoverOpen}
            onOpenChange={(next) => {
              if (!next) {
                setAddPopoverOpen(false);
              }
            }}
            placement="bottomLeft"
            content={<div style={{ width: 320 }}>{addLinkForm}</div>}
          >
            <button
              type="button"
              className="realm-add-task-btn"
              disabled={saving}
              style={{
                position: "relative",
                fontSize: "var(--fs-section)",
                fontWeight: 500,
                color: "var(--text-2)",
                padding: "6px 0",
              }}
              onClick={() => void handlePasteSourceClick()}
            >
              <span
                style={{
                  position: "absolute",
                  left: -24,
                  width: 20,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <IconCopyLink size={15} />
              </span>
              <span>Paste source</span>
            </button>
          </Popover>
        ) : null
      ) : resolvedLinks.length === 0 ? (
        editable ? (
          <Tooltip title="Add external source link" placement="top">
            <button
              type="button"
              aria-label="Add source"
              className="realm-id-btn"
              style={{ padding: "3px 9px", height: 26, gap: 5 }}
              onClick={() => setLinksModalOpen(true)}
            >
              <IconAdd size={12} />
              <span>Source</span>
            </button>
          </Tooltip>
        ) : null
      ) : resolvedLinks.length === 1 && resolvedLinks[0] ? (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <a
            href={resolvedLinks[0].href}
            {...(resolvedLinks[0].isCustomScheme
              ? {}
              : { target: "_blank", rel: "noopener noreferrer" })}
            className="realm-id-btn"
            style={{
              padding: "3px 9px",
              height: 26,
              gap: 5,
              textDecoration: "none",
              color: "var(--text-2)",
            }}
          >
            <IconPopOut size={12} />
            <span>{resolvedLinks[0].displayLabel}</span>
          </a>
          {editable && (
            <Tooltip title="Manage source links" placement="top">
              <button
                type="button"
                aria-label="Manage source links"
                className="realm-id-btn"
                style={{ padding: "3px 6px", height: 26 }}
                onClick={() => setLinksModalOpen(true)}
              >
                <IconRename size={12} />
              </button>
            </Tooltip>
          )}
        </span>
      ) : (
        <Dropdown
          trigger={["click"]}
          menu={{
            items: [
              ...resolvedLinks.map((link) => ({
                key: link.id,
                icon: <IconPopOut size={14} />,
                label: (
                  <a
                    href={link.href}
                    {...(link.isCustomScheme
                      ? {}
                      : { target: "_blank", rel: "noopener noreferrer" })}
                    style={{ color: "inherit", textDecoration: "none" }}
                  >
                    {link.displayLabel}
                  </a>
                ),
              })),
              ...(editable
                ? [
                    { type: "divider" as const },
                    {
                      key: "manage-links",
                      icon: <IconAdd size={14} />,
                      label: "Add / Manage sources",
                      onClick: () => setLinksModalOpen(true),
                    },
                    ...(onSaveRules
                      ? [
                          {
                            key: "link-rules",
                            icon: <IconGear size={14} />,
                            label: "Link rules",
                            onClick: () => setRulesModalOpen(true),
                          },
                        ]
                      : []),
                  ]
                : []),
            ],
          }}
        >
          <button
            type="button"
            aria-label="Open external links"
            className="realm-id-btn"
            style={{
              padding: "3px 9px",
              height: 26,
              gap: 5,
              color: "var(--text-2)",
            }}
          >
            <IconPopOut size={12} />
            <span>{`Open… (${resolvedLinks.length})`}</span>
            <IconChevronDown size={11} />
          </button>
        </Dropdown>
      )}

      <Modal
        open={linksModalOpen}
        transitionName=""
        maskTransitionName=""
        title="External Source Links"
        footer={null}
        onCancel={() => setLinksModalOpen(false)}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {rawLinks.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {rawLinks.map((link) => (
                <div
                  key={link.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "6px 8px",
                    borderRadius: 6,
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    {link.label && (
                      <div
                        style={{
                          fontSize: "var(--fs-control)",
                          color: "var(--text-1)",
                          fontWeight: 500,
                        }}
                      >
                        {link.label}
                      </div>
                    )}
                    <div
                      style={{
                        fontSize: "var(--fs-meta)",
                        color: "var(--text-3)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {link.url}
                    </div>
                  </div>
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<IconTrash size={13} />}
                    loading={saving}
                    onClick={() => void handleRemoveLink(link.id)}
                  />
                </div>
              ))}
            </div>
          )}

          {addLinkForm}
        </div>
      </Modal>

      <Modal
        open={rulesModalOpen}
        transitionName=""
        maskTransitionName=""
        title="External Link Rules"
        footer={null}
        onCancel={() => setRulesModalOpen(false)}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Typography.Text
            type="secondary"
            style={{ fontSize: "var(--fs-meta)" }}
          >
            Custom regex rules run before built-in rules (Notion, ClickUp,
            GitHub, Figma, Obsidian, Raycast, VS Code, Keyboard Maestro).
          </Typography.Text>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {rules
              .filter((r) => !r.builtIn)
              .map((rule) => (
                <div
                  key={rule.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "6px 8px",
                    borderRadius: 6,
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: "var(--fs-control)",
                        color: "var(--text-1)",
                        fontWeight: 500,
                      }}
                    >
                      {rule.appName}
                    </div>
                    <div
                      style={{
                        fontSize: "var(--fs-meta)",
                        color: "var(--text-3)",
                      }}
                    >
                      {rule.matchRegex}
                      {rule.rewriteTemplate ? ` → ${rule.rewriteTemplate}` : ""}
                    </div>
                  </div>
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<IconTrash size={13} />}
                    onClick={() => handleRemoveRule(rule.id)}
                  />
                </div>
              ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Input
              size="small"
              placeholder="App Name (e.g. Antigravity)"
              value={ruleAppName}
              onChange={(e) => setRuleAppName(e.target.value)}
            />
            <Input
              size="small"
              placeholder="Match Regex (e.g. ^ag:([a-z0-9-]+)$)"
              value={ruleRegex}
              onChange={(e) => setRuleRegex(e.target.value)}
            />
            <Input
              size="small"
              placeholder="Optional Rewrite Template (e.g. kmtrigger://macro=OpenAntigravity&value=$1)"
              value={ruleRewrite}
              onChange={(e) => setRuleRewrite(e.target.value)}
            />
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button
                size="small"
                type="primary"
                disabled={!ruleAppName.trim() || !ruleRegex.trim()}
                onClick={handleAddRule}
              >
                Add rule
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
