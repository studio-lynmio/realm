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
import { DetailActionRow } from "./DetailSection";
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
  variant?: "bar" | "add-row" | "cell";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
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
  open,
  onOpenChange,
  onSaveLinks,
  onSaveRules,
  resolveCandidateLink,
  onNotifySuccess,
}: ExternalLinksControlProps) {
  const [linksModalOpen, setLinksModalOpen] = useState(false);
  const [internalAddPopoverOpen, setInternalAddPopoverOpen] = useState(false);
  const addPopoverOpen = open ?? internalAddPopoverOpen;
  const setAddPopoverOpen = (next: boolean) => {
    if (onOpenChange) {
      onOpenChange(next);
    } else {
      setInternalAddPopoverOpen(next);
    }
  };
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

  const addPopoverContent = (
    <fieldset
      aria-label="Add external source"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      style={{ border: "none", margin: 0, padding: 0, width: 320 }}
    >
      {addLinkForm}
    </fieldset>
  );

  return (
    <>
      {variant === "cell" ? (
        resolvedLinks.length === 1 && resolvedLinks[0] ? (
          <a
            href={resolvedLinks[0].href}
            {...(resolvedLinks[0].isCustomScheme
              ? {}
              : { target: "_blank", rel: "noopener noreferrer" })}
            className="realm-cell-trigger"
            onClick={(e) => e.stopPropagation()}
            style={{
              gap: 5,
              textDecoration: "none",
              color: "var(--text-2)",
              fontSize: "var(--fs-pill)",
              fontWeight: 500,
            }}
          >
            <IconPopOut size={13} />
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {resolvedLinks[0].displayLabel}
            </span>
          </a>
        ) : resolvedLinks.length >= 2 ? (
          <Dropdown
            trigger={["click"]}
            menu={{
              items: resolvedLinks.map((link) => ({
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
            }}
          >
            <button
              type="button"
              className="realm-cell-trigger"
              onClick={(e) => e.stopPropagation()}
              style={{
                gap: 5,
                color: "var(--text-2)",
                fontSize: "var(--fs-pill)",
                fontWeight: 500,
              }}
            >
              <IconPopOut size={13} />
              <span>{`Open… (${resolvedLinks.length})`}</span>
              <IconChevronDown size={11} />
            </button>
          </Dropdown>
        ) : !editable ? null : (
          <div
            className={
              addPopoverOpen
                ? "realm-source-cell realm-source-cell--open"
                : "realm-source-cell"
            }
          >
            <button
              type="button"
              aria-label="Add source"
              className="realm-cell-trigger realm-source-cell__idle"
              onClick={(e) => {
                e.stopPropagation();
                setAddPopoverOpen(true);
              }}
            >
              <IconCopyLink size={14} color="var(--text-5)" />
            </button>
            <fieldset
              aria-label="Source actions"
              className="realm-source-cell__hover"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              style={{
                border: "none",
                margin: 0,
                alignItems: "center",
                gap: 4,
                padding: "0 4px",
              }}
            >
              <button
                type="button"
                className="realm-id-btn"
                disabled={saving}
                style={{
                  padding: "2px 7px",
                  height: 24,
                  gap: 4,
                  fontSize: "var(--fs-meta)",
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  void handlePasteSourceClick();
                }}
              >
                <IconCopyLink size={12} />
                <span>Paste source</span>
              </button>
              <Popover
                open={addPopoverOpen}
                onOpenChange={setAddPopoverOpen}
                trigger="click"
                placement="bottomRight"
                content={addPopoverContent}
              >
                <Tooltip title="Add source" placement="top">
                  <button
                    type="button"
                    aria-label="Add source"
                    className="realm-id-btn"
                    disabled={saving}
                    style={{
                      width: 24,
                      height: 24,
                      padding: 0,
                      justifyContent: "center",
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setAddPopoverOpen(!addPopoverOpen);
                    }}
                  >
                    <IconAdd size={13} />
                  </button>
                </Tooltip>
              </Popover>
            </fieldset>
          </div>
        )
      ) : variant === "add-row" ? (
        editable && resolvedLinks.length === 0 ? (
          <Popover
            open={addPopoverOpen}
            onOpenChange={setAddPopoverOpen}
            trigger="click"
            placement="bottomLeft"
            content={addPopoverContent}
          >
            <DetailActionRow
              icon={<IconCopyLink size={15} />}
              label="Add source"
              disabled={saving}
            />
          </Popover>
        ) : null
      ) : resolvedLinks.length === 0 ? (
        editable ? (
          <Popover
            open={addPopoverOpen}
            onOpenChange={(next) => {
              if (!next) {
                setAddPopoverOpen(false);
              }
            }}
            placement="bottomLeft"
            content={addPopoverContent}
          >
            <Tooltip title="Paste source link from clipboard" placement="top">
              <button
                type="button"
                aria-label="Paste source"
                className="realm-id-btn"
                style={{ padding: "3px 9px", height: 26, gap: 5 }}
                disabled={saving}
                onClick={() => void handlePasteSourceClick()}
              >
                <IconCopyLink size={13} />
                <span>Paste source</span>
              </button>
            </Tooltip>
          </Popover>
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
