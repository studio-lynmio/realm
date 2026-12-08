import { Button, Checkbox, Modal, Radio, Space, Table, Tag } from "antd";
import { useMemo, useState } from "react";
import type { ViewConfigRecord } from "../../domain/types";
import {
  diffViewOptions,
  normalizeViewSettings,
  readViewOptionsClipboard,
  type ViewOptions,
  type ViewOptionsDiffItem,
} from "../../domain/viewSettings";
import { REALM_PALETTE } from "../../ui/theme";

export interface ContextSyncCandidate {
  id: string;
  name: string;
  type: string;
  scopeKey: string;
}

export interface PasteViewOptionsModalProps {
  open: boolean;
  onClose: () => void;
  currentOptions: ViewOptions;
  onApply: (options: ViewOptions) => void;
}

export function PasteViewOptionsModal({
  open,
  onClose,
  currentOptions,
  onApply,
}: PasteViewOptionsModalProps) {
  const clipboard = useMemo(() => {
    if (!open) return null;
    return readViewOptionsClipboard();
  }, [open]);

  const diffs = useMemo(() => {
    if (!clipboard) return [];
    return diffViewOptions(currentOptions, clipboard);
  }, [currentOptions, clipboard]);

  const handleApply = () => {
    if (clipboard) {
      onApply(clipboard);
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      transitionName=""
      maskTransitionName=""
      title="Paste View Options"
      footer={[
        <Button key="cancel" onClick={onClose}>
          Cancel
        </Button>,
        <Button
          key="apply"
          type="primary"
          disabled={!clipboard || diffs.length === 0}
          onClick={handleApply}
        >
          Apply View Options
        </Button>,
      ]}
    >
      <div style={{ marginTop: 12 }}>
        {!clipboard ? (
          <p style={{ color: "var(--text-4)" }}>
            Clipboard is empty. Copy view options from another context first.
          </p>
        ) : diffs.length === 0 ? (
          <p style={{ color: "var(--text-3)" }}>
            Current view options are already identical to the copied settings.
          </p>
        ) : (
          <>
            <p style={{ color: "var(--text-2)", marginBottom: 12 }}>
              The following changes will be applied from the clipboard:
            </p>
            <Table
              size="small"
              pagination={false}
              dataSource={diffs.map((d) => ({ ...d, key: d.key }))}
              columns={[
                {
                  title: "Option",
                  dataIndex: "label",
                  key: "label",
                  render: (val: string) => (
                    <span style={{ fontWeight: 500 }}>{val}</span>
                  ),
                },
                {
                  title: "Current",
                  dataIndex: "sourceValue",
                  key: "sourceValue",
                  render: (val: string | boolean) => (
                    <Tag color="default">{String(val)}</Tag>
                  ),
                },
                {
                  title: "New (Clipboard)",
                  dataIndex: "targetValue",
                  key: "targetValue",
                  render: (val: string | boolean) => (
                    <Tag color="blue">{String(val)}</Tag>
                  ),
                },
              ]}
            />
          </>
        )}
      </div>
    </Modal>
  );
}

export interface PushViewOptionsModalProps {
  open: boolean;
  onClose: () => void;
  currentOptions: ViewOptions;
  childCandidates: ContextSyncCandidate[];
  viewConfigs: ViewConfigRecord[];
  onPush: (
    targetScopeKeys: string[],
    syncColumnPreset: boolean,
  ) => Promise<void>;
}

export function PushViewOptionsModal({
  open,
  onClose,
  currentOptions,
  childCandidates,
  viewConfigs,
  onPush,
}: PushViewOptionsModalProps) {
  const [filterMode, setFilterMode] = useState<"diff" | "all">("diff");
  const [syncColumnPreset, setSyncColumnPreset] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Compute diffs per candidate
  const candidatesWithDiff = useMemo(() => {
    return childCandidates.map((cand) => {
      const existingRecord =
        viewConfigs.find((vc) => vc.scopeKey === cand.scopeKey) ??
        viewConfigs.find(
          (vc) => vc.scopeKey === cand.scopeKey.replace(/:[^:]+$/, ""),
        );
      const childOptions = normalizeViewSettings(existingRecord?.config);
      const diffs = diffViewOptions(childOptions, currentOptions);
      return {
        ...cand,
        diffs,
        hasDiff: diffs.length > 0,
      };
    });
  }, [childCandidates, currentOptions, viewConfigs]);

  const visibleCandidates = useMemo(() => {
    if (filterMode === "diff") {
      return candidatesWithDiff.filter((c) => c.hasDiff);
    }
    return candidatesWithDiff;
  }, [candidatesWithDiff, filterMode]);

  // Default select all visible candidates when modal opens or filter changes
  useMemo(() => {
    if (open) {
      setSelectedKeys(visibleCandidates.map((c) => c.scopeKey));
    }
  }, [open, visibleCandidates]);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedKeys(visibleCandidates.map((c) => c.scopeKey));
    } else {
      setSelectedKeys([]);
    }
  };

  const handlePush = async () => {
    if (selectedKeys.length === 0) return;
    setSubmitting(true);
    try {
      await onPush(selectedKeys, syncColumnPreset);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      transitionName=""
      maskTransitionName=""
      title="Push View Options to Children"
      width={560}
      footer={[
        <Button key="cancel" onClick={onClose} disabled={submitting}>
          Cancel
        </Button>,
        <Button
          key="push"
          type="primary"
          disabled={selectedKeys.length === 0}
          loading={submitting}
          onClick={handlePush}
        >
          Push to {selectedKeys.length} Context
          {selectedKeys.length === 1 ? "" : "s"}
        </Button>,
      ]}
    >
      <div style={{ marginTop: 12 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 12,
          }}
        >
          <Radio.Group
            size="small"
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value)}
          >
            <Radio.Button value="diff">Diff only</Radio.Button>
            <Radio.Button value="all">
              All ({childCandidates.length})
            </Radio.Button>
          </Radio.Group>

          <Checkbox
            checked={syncColumnPreset}
            onChange={(e) => setSyncColumnPreset(e.target.checked)}
          >
            Also sync Column Preset binding
          </Checkbox>
        </div>

        {visibleCandidates.length === 0 ? (
          <div
            style={{
              padding: "24px 0",
              textAlign: "center",
              color: "var(--text-4)",
            }}
          >
            {filterMode === "diff"
              ? "All child contexts already match the current view options."
              : "No child contexts found under this scope."}
          </div>
        ) : (
          <div
            style={{
              maxHeight: 320,
              overflowY: "auto",
              border: `1px solid ${REALM_PALETTE.border}`,
              borderRadius: 6,
              padding: "8px 12px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                paddingBottom: 8,
                borderBottom: `1px solid ${REALM_PALETTE.border}`,
                marginBottom: 8,
              }}
            >
              <Checkbox
                indeterminate={
                  selectedKeys.length > 0 &&
                  selectedKeys.length < visibleCandidates.length
                }
                checked={
                  visibleCandidates.length > 0 &&
                  selectedKeys.length === visibleCandidates.length
                }
                onChange={(e) => handleSelectAll(e.target.checked)}
              >
                Select all
              </Checkbox>
              <span
                style={{ fontSize: "var(--fs-meta)", color: "var(--text-4)" }}
              >
                {selectedKeys.length} of {visibleCandidates.length} selected
              </span>
            </div>

            <Space direction="vertical" style={{ width: "100%" }} size={6}>
              {visibleCandidates.map((cand) => {
                const isChecked = selectedKeys.includes(cand.scopeKey);
                return (
                  <div
                    key={cand.scopeKey}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "4px 0",
                    }}
                  >
                    <Checkbox
                      checked={isChecked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedKeys((prev) => [...prev, cand.scopeKey]);
                        } else {
                          setSelectedKeys((prev) =>
                            prev.filter((k) => k !== cand.scopeKey),
                          );
                        }
                      }}
                    >
                      <span style={{ fontWeight: 500 }}>{cand.name}</span>
                      <span
                        style={{
                          marginLeft: 8,
                          fontSize: "var(--fs-meta)",
                          color: "var(--text-4)",
                        }}
                      >
                        ({cand.type})
                      </span>
                    </Checkbox>

                    {cand.hasDiff ? (
                      <Tag color="orange" style={{ margin: 0 }}>
                        {cand.diffs.length} diff
                        {cand.diffs.length === 1 ? "" : "s"}
                      </Tag>
                    ) : (
                      <Tag color="default" style={{ margin: 0 }}>
                        In sync
                      </Tag>
                    )}
                  </div>
                );
              })}
            </Space>
          </div>
        )}
      </div>
    </Modal>
  );
}

export interface PullViewOptionsModalProps {
  open: boolean;
  onClose: () => void;
  currentOptions: ViewOptions;
  ancestorCandidates: ContextSyncCandidate[];
  viewConfigs: ViewConfigRecord[];
  onPull: (sourceScopeKey: string, syncColumnPreset: boolean) => Promise<void>;
}

export function PullViewOptionsModal({
  open,
  onClose,
  currentOptions,
  ancestorCandidates,
  viewConfigs,
  onPull,
}: PullViewOptionsModalProps) {
  const [selectedScopeKey, setSelectedScopeKey] = useState<string>(
    ancestorCandidates[0]?.scopeKey ?? "",
  );
  const [syncColumnPreset, setSyncColumnPreset] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Sync selected candidate when candidates change
  useMemo(() => {
    if (
      ancestorCandidates.length > 0 &&
      !selectedScopeKey &&
      ancestorCandidates[0]
    ) {
      setSelectedScopeKey(ancestorCandidates[0].scopeKey);
    }
  }, [ancestorCandidates, selectedScopeKey]);

  const selectedCandidateDiffs = useMemo<ViewOptionsDiffItem[]>(() => {
    if (!selectedScopeKey) return [];
    const sourceRec =
      viewConfigs.find((vc) => vc.scopeKey === selectedScopeKey) ??
      viewConfigs.find(
        (vc) => vc.scopeKey === selectedScopeKey.replace(/:[^:]+$/, ""),
      );
    const sourceOptions = normalizeViewSettings(sourceRec?.config);
    return diffViewOptions(currentOptions, sourceOptions);
  }, [currentOptions, selectedScopeKey, viewConfigs]);

  const handlePull = async () => {
    if (!selectedScopeKey) return;
    setSubmitting(true);
    try {
      await onPull(selectedScopeKey, syncColumnPreset);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      transitionName=""
      maskTransitionName=""
      title="Pull View Options from Parent"
      width={520}
      footer={[
        <Button key="cancel" onClick={onClose} disabled={submitting}>
          Cancel
        </Button>,
        <Button
          key="pull"
          type="primary"
          disabled={!selectedScopeKey || selectedCandidateDiffs.length === 0}
          loading={submitting}
          onClick={handlePull}
        >
          Pull View Options
        </Button>,
      ]}
    >
      <div style={{ marginTop: 12 }}>
        {ancestorCandidates.length === 0 ? (
          <p style={{ color: "var(--text-4)" }}>
            No ancestor contexts found for this scope.
          </p>
        ) : (
          <>
            <div style={{ marginBottom: 16 }}>
              <div
                style={{
                  fontSize: "var(--fs-meta)",
                  color: "var(--text-3)",
                  marginBottom: 6,
                }}
              >
                Select ancestor context to pull settings from:
              </div>
              <Radio.Group
                value={selectedScopeKey}
                onChange={(e) => setSelectedScopeKey(e.target.value)}
                style={{ width: "100%" }}
              >
                <Space direction="vertical" style={{ width: "100%" }}>
                  {ancestorCandidates.map((cand) => (
                    <Radio key={cand.scopeKey} value={cand.scopeKey}>
                      <span style={{ fontWeight: 500 }}>{cand.name}</span>{" "}
                      <span
                        style={{
                          fontSize: "var(--fs-meta)",
                          color: "var(--text-4)",
                        }}
                      >
                        ({cand.type})
                      </span>
                    </Radio>
                  ))}
                </Space>
              </Radio.Group>
            </div>

            <div style={{ marginBottom: 12 }}>
              <Checkbox
                checked={syncColumnPreset}
                onChange={(e) => setSyncColumnPreset(e.target.checked)}
              >
                Also pull Column Preset binding
              </Checkbox>
            </div>

            {selectedCandidateDiffs.length === 0 ? (
              <p style={{ color: "var(--text-3)" }}>
                Selected ancestor context has the exact same view options as
                current.
              </p>
            ) : (
              <Table
                size="small"
                pagination={false}
                dataSource={selectedCandidateDiffs.map((d) => ({
                  ...d,
                  key: d.key,
                }))}
                columns={[
                  {
                    title: "Option",
                    dataIndex: "label",
                    key: "label",
                    render: (val: string) => (
                      <span style={{ fontWeight: 500 }}>{val}</span>
                    ),
                  },
                  {
                    title: "Current",
                    dataIndex: "sourceValue",
                    key: "sourceValue",
                    render: (val: string | boolean) => (
                      <Tag color="default">{String(val)}</Tag>
                    ),
                  },
                  {
                    title: "From Parent",
                    dataIndex: "targetValue",
                    key: "targetValue",
                    render: (val: string | boolean) => (
                      <Tag color="blue">{String(val)}</Tag>
                    ),
                  },
                ]}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
