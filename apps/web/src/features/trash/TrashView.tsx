import {
  ArrowCounterClockwise,
  ArrowLeft,
  MagnifyingGlass,
  ShieldWarning,
  Trash,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App as AntdApp,
  Button,
  Checkbox,
  Empty,
  Input,
  Segmented,
  Space,
  Spin,
  Tag,
  Tooltip,
} from "antd";
import { useMemo, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type { AnyEntityKind, TrashEntityItem } from "../../domain/types";
import { IconPage, KIND_ICONS } from "../../ui/icons";
import { useUndoOptional } from "../undo/UndoContext";

export interface TrashViewProps {
  items: readonly TrashEntityItem[];
  isLoading: boolean;
  auth: AuthSessionContext;
  client: RealmDataClient;
  onBack: () => void;
  onViewEntity?: ((item: TrashEntityItem) => void) | undefined;
  onRefresh?: (() => void) | undefined;
}

type EntityKindFilter = "all" | "task" | "asset" | "context" | "document";

function formatRelativeTime(isoString: string): string {
  const timestamp = new Date(isoString).getTime();
  if (Number.isNaN(timestamp)) return "Unknown";
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMonth = Math.floor(diffDay / 30);
  return `${diffMonth}mo ago`;
}

function renderKindIcon(kind: AnyEntityKind) {
  switch (kind) {
    case "task":
      return <KIND_ICONS.task size={15} />;
    case "asset":
      return <KIND_ICONS.asset size={15} />;
    case "context":
      return <KIND_ICONS.context size={15} />;
    case "document":
      return <IconPage size={15} />;
    default:
      return <KIND_ICONS.task size={15} />;
  }
}

export function TrashView({
  items,
  isLoading,
  auth,
  client,
  onBack,
  onViewEntity,
  onRefresh,
}: TrashViewProps) {
  const { modal, message } = AntdApp.useApp();
  const queryClient = useQueryClient();
  const undo = useUndoOptional();

  const [kindFilter, setKindFilter] = useState<EntityKindFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [actionInProgressId, setActionInProgressId] = useState<string | null>(
    null,
  );
  const [isBulkRestoring, setIsBulkRestoring] = useState(false);

  const isAnon = auth.role === "studio_anon";
  const isAdmin = auth.role === "studio_admin";

  const kindCounts = useMemo(() => {
    const counts = {
      all: items.length,
      task: 0,
      asset: 0,
      context: 0,
      document: 0,
    };
    for (const item of items) {
      if (item.entityKind in counts) {
        counts[item.entityKind as keyof typeof counts]++;
      }
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (kindFilter !== "all" && item.entityKind !== kindFilter) {
        return false;
      }
      if (!query) return true;
      return (
        item.name.toLowerCase().includes(query) ||
        item.code.toLowerCase().includes(query)
      );
    });
  }, [items, kindFilter, searchQuery]);

  const allFilteredSelected =
    filteredItems.length > 0 &&
    filteredItems.every((item) => selectedIds.has(item.id));
  const someFilteredSelected =
    filteredItems.some((item) => selectedIds.has(item.id)) &&
    !allFilteredSelected;

  const handleToggleSelectAll = () => {
    if (allFilteredSelected) {
      const next = new Set(selectedIds);
      for (const item of filteredItems) {
        next.delete(item.id);
      }
      setSelectedIds(next);
    } else {
      const next = new Set(selectedIds);
      for (const item of filteredItems) {
        next.add(item.id);
      }
      setSelectedIds(next);
    }
  };

  const handleToggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const invalidateAllEntityQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["trash"] }),
      queryClient.invalidateQueries({ queryKey: ["entities"] }),
      queryClient.invalidateQueries({ queryKey: ["documents"] }),
      queryClient.invalidateQueries({ queryKey: ["relationships"] }),
      queryClient.invalidateQueries({ queryKey: ["allEntities"] }),
    ]);
  };

  const handleRestoreSingle = async (item: TrashEntityItem) => {
    setActionInProgressId(item.id);
    try {
      const result = await client.restoreEntity(item.id, false, auth);
      await invalidateAllEntityQueries();
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });

      const isDetached = result.detachedFromDeletedParent === true;
      undo?.showActionToast({
        title: `Restored ${item.code || item.name}`,
        subtitle: isDetached
          ? "Moved to top level (parent is still in Trash)"
          : undefined,
        tone: "success",
        durationMs: 7000,
        actions: onViewEntity
          ? [
              {
                key: "view",
                label: "View",
                primary: true,
                onClick: () => onViewEntity(item),
              },
            ]
          : [],
      });
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Failed to restore item",
      );
    } finally {
      setActionInProgressId(null);
    }
  };

  const handleRestoreBulk = async () => {
    if (selectedIds.size === 0) return;
    setIsBulkRestoring(true);
    const idsToRestore = Array.from(selectedIds);
    try {
      const result = await client.restoreEntities(idsToRestore, false, auth);
      await invalidateAllEntityQueries();
      setSelectedIds(new Set());

      const isDetached = result.detachedFromDeletedParent === true;
      undo?.showActionToast({
        title: `Restored ${result.restoredCount} items`,
        subtitle: isDetached
          ? "Some items moved to top level (parents are still in Trash)"
          : undefined,
        tone: "success",
        durationMs: 7000,
        actions: [],
      });
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Failed to restore items",
      );
    } finally {
      setIsBulkRestoring(false);
    }
  };

  const handlePurgeSingle = (item: TrashEntityItem) => {
    modal.confirm({
      title: `Permanently delete "${item.code || item.name}"?`,
      content: (
        <div>
          <p style={{ margin: 0 }}>This action cannot be undone.</p>
          {item.cascadeChildCount > 0 && (
            <p style={{ color: "#ff4d4f", marginTop: 8, marginBottom: 0 }}>
              This will also permanently delete {item.cascadeChildCount} nested{" "}
              {item.cascadeChildCount === 1 ? "item" : "items"}.
            </p>
          )}
        </div>
      ),
      okText: "Delete permanently",
      okButtonProps: { danger: true },
      onOk: async () => {
        setActionInProgressId(item.id);
        try {
          await client.purgeEntity(item.id, auth);
          await queryClient.invalidateQueries({ queryKey: ["trash"] });
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(item.id);
            return next;
          });
          undo?.showActionToast({
            title: `Permanently deleted ${item.code || item.name}`,
            tone: "delete",
            durationMs: 5000,
            actions: [],
          });
        } catch (err) {
          message.error(
            err instanceof Error
              ? err.message
              : "Failed to permanently delete item",
          );
        } finally {
          setActionInProgressId(null);
        }
      },
    });
  };

  if (isAnon) {
    return (
      <div
        style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: 32,
          backgroundColor: "var(--bg-page-deep)",
          color: "var(--text-2)",
        }}
      >
        <ShieldWarning size={48} color="#faad14" style={{ marginBottom: 16 }} />
        <h2 style={{ fontSize: 18, marginBottom: 8, color: "var(--text-1)" }}>
          Trash is restricted
        </h2>
        <p
          style={{
            color: "var(--text-4)",
            marginBottom: 24,
            maxWidth: 420,
            textAlign: "center",
          }}
        >
          You do not have permission to view Trash. Switch to studio_artist or
          above to access the recycle bin.
        </p>
        <Button onClick={onBack} icon={<ArrowLeft size={14} />}>
          Back to Workbench
        </Button>
      </div>
    );
  }

  return (
    <div
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        backgroundColor: "var(--bg-page-deep)",
        color: "var(--text-2)",
        overflow: "hidden",
      }}
    >
      {/* Top Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "16px 24px 12px",
          borderBottom: "1px solid var(--border-hairline)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Button
            type="text"
            icon={<ArrowLeft size={16} />}
            onClick={onBack}
            style={{ color: "var(--text-3)" }}
          >
            Back
          </Button>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Trash size={20} color="#ff7875" weight="bold" />
            <span
              style={{ fontSize: 18, fontWeight: 600, color: "var(--text-1)" }}
            >
              Trash
            </span>
            <Tag
              color="default"
              style={{
                borderRadius: 10,
                backgroundColor: "var(--border-hairline)",
                borderColor: "transparent",
                color: "var(--text-3)",
                fontWeight: 500,
              }}
            >
              {items.length}
            </Tag>
          </div>
        </div>

        <Space size={8}>
          {onRefresh && (
            <Button
              icon={<ArrowCounterClockwise size={14} />}
              onClick={onRefresh}
              loading={isLoading}
              size="small"
            >
              Refresh
            </Button>
          )}
        </Space>
      </div>

      {/* Retain Notice Banner */}
      <div
        style={{
          padding: "8px 24px",
          backgroundColor: "rgba(255, 255, 255, 0.02)",
          borderBottom: "1px solid rgba(255, 255, 255, 0.05)",
        }}
      >
        <Alert
          title="Items in Trash are retained for 30 days before permanent cleanup."
          type="info"
          showIcon
          style={{
            backgroundColor: "rgba(24, 144, 255, 0.08)",
            borderColor: "rgba(24, 144, 255, 0.2)",
            color: "#8cc8ff",
            padding: "4px 12px",
            fontSize: 12,
          }}
        />
      </div>

      {/* Controls & Filter Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "12px 24px",
          borderBottom: "1px solid var(--border-hairline)",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <Segmented<EntityKindFilter>
          value={kindFilter}
          onChange={setKindFilter}
          options={[
            { label: `All (${kindCounts.all})`, value: "all" },
            { label: `Tasks (${kindCounts.task})`, value: "task" },
            { label: `Assets (${kindCounts.asset})`, value: "asset" },
            { label: `Contexts (${kindCounts.context})`, value: "context" },
            { label: `Documents (${kindCounts.document})`, value: "document" },
          ]}
        />

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Input
            placeholder="Search by code or name..."
            prefix={
              <MagnifyingGlass
                size={14}
                style={{ color: "var(--text-4)", marginRight: 4 }}
              />
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            allowClear
            style={{ width: 240 }}
            size="middle"
          />
        </div>
      </div>

      {/* Bulk Action Bar (when >= 1 selected) */}
      {selectedIds.size > 0 && (
        <div
          data-testid="trash-bulk-bar"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 24px",
            backgroundColor: "rgba(24, 144, 255, 0.12)",
            borderBottom: "1px solid rgba(24, 144, 255, 0.24)",
          }}
        >
          <span style={{ fontSize: 13, color: "#91caff", fontWeight: 500 }}>
            {selectedIds.size} selected
          </span>
          <Space size={8}>
            <Button
              type="primary"
              size="small"
              icon={<ArrowCounterClockwise size={13} />}
              loading={isBulkRestoring}
              onClick={handleRestoreBulk}
            >
              Restore selected
            </Button>
            <Button
              size="small"
              onClick={() => setSelectedIds(new Set())}
              style={{ color: "var(--text-2)" }}
            >
              Clear
            </Button>
          </Space>
        </div>
      )}

      {/* Table Header */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "36px 36px 120px 1fr 140px 120px 140px",
          alignItems: "center",
          padding: "8px 24px",
          borderBottom: "1px solid var(--border-hairline)",
          fontSize: 12,
          fontWeight: 600,
          color: "var(--text-4)",
          backgroundColor: "var(--header-bg)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "center" }}>
          <Checkbox
            checked={allFilteredSelected}
            indeterminate={someFilteredSelected}
            onChange={handleToggleSelectAll}
            disabled={filteredItems.length === 0}
            aria-label="Select all"
          />
        </div>
        <div />
        <div>Code</div>
        <div>Name</div>
        <div>Deleted By</div>
        <div>Deleted</div>
        <div style={{ textAlign: "right" }}>Actions</div>
      </div>

      {/* List Body */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          minHeight: 0,
        }}
      >
        {isLoading ? (
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              height: 200,
            }}
          >
            <Spin tip="Loading trash items..." />
          </div>
        ) : filteredItems.length === 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              height: 260,
              color: "var(--text-4)",
            }}
          >
            {items.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  <span style={{ color: "var(--text-4)" }}>Trash is empty</span>
                }
              />
            ) : (
              <div style={{ textAlign: "center" }}>
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={
                    <span style={{ color: "var(--text-4)" }}>
                      No matching items in Trash
                    </span>
                  }
                />
                <Button
                  size="small"
                  onClick={() => {
                    setKindFilter("all");
                    setSearchQuery("");
                  }}
                  style={{ marginTop: 12 }}
                >
                  Clear filters
                </Button>
              </div>
            )}
          </div>
        ) : (
          filteredItems.map((item) => {
            const isSelected = selectedIds.has(item.id);
            const isActing = actionInProgressId === item.id;
            return (
              <div
                key={item.id}
                data-testid={`trash-item-${item.id}`}
                style={{
                  display: "grid",
                  gridTemplateColumns: "36px 36px 120px 1fr 140px 120px 140px",
                  alignItems: "center",
                  padding: "10px 24px",
                  borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
                  backgroundColor: isSelected
                    ? "rgba(24, 144, 255, 0.08)"
                    : "transparent",
                  transition: "background-color 0.15s ease",
                  fontSize: 13,
                }}
              >
                {/* Selection checkbox */}
                <div style={{ display: "flex", justifyContent: "center" }}>
                  <Checkbox
                    checked={isSelected}
                    onChange={() => handleToggleSelectRow(item.id)}
                    aria-label={`Select ${item.code || item.name}`}
                  />
                </div>

                {/* Kind icon */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    color: "var(--text-4)",
                  }}
                >
                  {renderKindIcon(item.entityKind)}
                </div>

                {/* Code */}
                <div>
                  <span
                    style={{
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: 12,
                      padding: "2px 6px",
                      borderRadius: 4,
                      backgroundColor: "rgba(255, 255, 255, 0.06)",
                      color: "var(--text-3)",
                    }}
                  >
                    {item.code}
                  </span>
                </div>

                {/* Name + nested badge */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    overflow: "hidden",
                    paddingRight: 12,
                  }}
                >
                  <span
                    style={{
                      fontWeight: 500,
                      color: "var(--text-2)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {item.name}
                  </span>
                  {item.cascadeChildCount > 0 && (
                    <Tag
                      color="blue"
                      style={{
                        margin: 0,
                        fontSize: 11,
                        padding: "0 6px",
                        lineHeight: "18px",
                        borderRadius: 9,
                        backgroundColor: "rgba(24, 144, 255, 0.15)",
                        borderColor: "rgba(24, 144, 255, 0.3)",
                        color: "#91caff",
                      }}
                      title={`Contains ${item.cascadeChildCount} nested items`}
                    >
                      +{item.cascadeChildCount} nested
                    </Tag>
                  )}
                </div>

                {/* Deleted By */}
                <div
                  style={{
                    color: "var(--text-4)",
                    fontSize: 12,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {item.deletedBy ?? "Unknown"}
                </div>

                {/* Deleted At */}
                <div>
                  <Tooltip title={new Date(item.deletedAt).toLocaleString()}>
                    <span style={{ color: "var(--text-4)", fontSize: 12 }}>
                      {formatRelativeTime(item.deletedAt)}
                    </span>
                  </Tooltip>
                </div>

                {/* Actions */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Button
                    size="small"
                    icon={<ArrowCounterClockwise size={13} />}
                    loading={isActing}
                    onClick={() => handleRestoreSingle(item)}
                    title="Restore item"
                  >
                    Restore
                  </Button>

                  {/* ONLY render for studio_admin */}
                  {isAdmin && (
                    <Button
                      size="small"
                      danger
                      icon={<Trash size={13} />}
                      loading={isActing}
                      onClick={() => handlePurgeSingle(item)}
                      title="Permanently delete item"
                    >
                      Delete
                    </Button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
