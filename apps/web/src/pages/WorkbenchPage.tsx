import {
  Alert,
  Button,
  Layout,
  Segmented,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
} from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../domain/client";
import { STATUS_OPTIONS_BY_KIND } from "../domain/stateMachine";
import {
  getEntitySubtype,
  type RealmEntity,
  type RoleTier,
} from "../domain/types";
import {
  type CoreKind,
  CreateEntityModal,
} from "../features/CreateEntityModal";
import { EntityInspectorDrawer } from "../features/EntityInspectorDrawer";
import { type GridColumnDef, GridView } from "../ui/GridView";
import {
  type KanbanCardItem,
  type KanbanColumnDef,
  KanbanView,
} from "../ui/KanbanView";
import { PanelSurface } from "../ui/StatusTag";
import { REALM_PALETTE, STATUS_LABELS } from "../ui/theme";

type ViewMode = "grid" | "kanban";

const ROLE_OPTIONS: Array<{ label: string; value: RoleTier }> = [
  { label: "studio_admin", value: "studio_admin" },
  { label: "studio_director", value: "studio_director" },
  { label: "studio_artist", value: "studio_artist" },
  { label: "studio_anon", value: "studio_anon" },
];

const GRID_COLUMNS: readonly GridColumnDef[] = [
  { id: "code", header: "Code", width: 150 },
  { id: "name", header: "Name", flexgrow: 1, editable: true },
  { id: "subtype", header: "Subtype", width: 140 },
  { id: "status", header: "Status", width: 130 },
  { id: "createdBy", header: "Created By", width: 150 },
];

function priorityToKanbanRank(priority: string): number {
  switch (priority) {
    case "urgent":
      return 1;
    case "high":
      return 2;
    case "medium":
      return 3;
    default:
      return 4;
  }
}

export interface WorkbenchPageProps {
  client: RealmDataClient;
  auth: AuthSessionContext;
  isMockMode?: boolean;
  onToggleMockMode?: ((useMock: boolean) => void) | undefined;
  onChangeRole?: ((role: RoleTier) => void) | undefined;
}

export function WorkbenchPage({
  client,
  auth,
  isMockMode = false,
  onToggleMockMode,
  onChangeRole,
}: WorkbenchPageProps) {
  const [activeKind, setActiveKind] = useState<CoreKind>("asset");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [entities, setEntities] = useState<RealmEntity[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<RealmEntity | null>(
    null,
  );
  const [createOpen, setCreateOpen] = useState(false);

  const loadEntities = useCallback(
    async (kind: CoreKind) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const list = await client.listEntities(kind, auth);
        setEntities(list);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setEntities([]);
      } finally {
        setLoading(false);
      }
    },
    [client, auth],
  );

  useEffect(() => {
    void loadEntities(activeKind);
  }, [activeKind, loadEntities]);

  const handleUpdated = useCallback((updated: RealmEntity) => {
    setEntities((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    );
    setSelectedEntity(updated);
  }, []);

  const entityById = useMemo(() => {
    const map = new Map<string, RealmEntity>();
    for (const item of entities) {
      map.set(item.id, item);
    }
    return map;
  }, [entities]);

  const gridRows = useMemo(
    () =>
      entities.map((entity) => ({
        id: entity.id,
        code: entity.code,
        name: entity.name,
        subtype: getEntitySubtype(entity),
        status: entity.status,
        createdBy: entity.createdBy,
      })),
    [entities],
  );

  const kanbanColumns = useMemo<KanbanColumnDef[]>(
    () =>
      STATUS_OPTIONS_BY_KIND[activeKind].map((status) => ({
        id: status,
        label: STATUS_LABELS[status] ?? status,
      })),
    [activeKind],
  );

  const kanbanCards = useMemo<KanbanCardItem[]>(
    () =>
      entities.map((entity) => ({
        id: entity.id,
        label: `${entity.code} · ${entity.name}`,
        column: entity.status,
        description: `${getEntitySubtype(entity)} · ${entity.createdBy}`,
        priority:
          entity.entityKind === "task"
            ? priorityToKanbanRank(entity.priority)
            : 3,
      })),
    [entities],
  );

  const handleCellUpdate = useCallback(
    async (rowId: string, columnId: string, value: unknown) => {
      if (columnId !== "name") {
        return;
      }
      const target = entityById.get(rowId);
      if (!target) {
        return;
      }
      const nextName =
        typeof value === "string" ? value.trim() : String(value ?? "").trim();
      if (!nextName || nextName === target.name) {
        setEntities((prev) => [...prev]);
        return;
      }
      setErrorMsg(null);
      try {
        const updated = await client.updateEntity(
          {
            id: target.id,
            entityKind: target.entityKind,
            name: nextName,
          },
          auth,
        );
        handleUpdated(updated);
      } catch (err) {
        setErrorMsg(
          `行内修改失败（已恢复原值）：${err instanceof Error ? err.message : String(err)}`,
        );
        setEntities((prev) => [...prev]);
      }
    },
    [entityById, client, auth, handleUpdated],
  );

  const handleMoveCard = useCallback(
    async (cardId: string, toColumn: string) => {
      const target = entityById.get(cardId);
      if (!target || target.status === toColumn) {
        return;
      }
      setErrorMsg(null);
      try {
        const updated = await client.transitionEntityStatus(
          target.id,
          toColumn,
          `Kanban transition to ${toColumn}`,
          auth,
        );
        handleUpdated(updated);
      } catch (err) {
        setErrorMsg(
          `状态流转失败（已回滚）：${err instanceof Error ? err.message : String(err)}`,
        );
        await loadEntities(activeKind);
      }
    },
    [entityById, client, auth, loadEntities, activeKind, handleUpdated],
  );

  return (
    <Layout
      style={{ minHeight: "100vh", backgroundColor: REALM_PALETTE.bgBase }}
    >
      <Layout.Header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          backgroundColor: REALM_PALETTE.bgElevated,
          borderBottom: `1px solid ${REALM_PALETTE.border}`,
          padding: "0 24px",
        }}
      >
        <Typography.Title
          level={4}
          style={{ margin: 0, color: REALM_PALETTE.textPrimary }}
        >
          Studio Lynmio — Realm
        </Typography.Title>
        <Space>
          {onChangeRole ? (
            <Select<RoleTier>
              aria-label="开发角色切换"
              size="small"
              value={auth.role}
              options={ROLE_OPTIONS}
              onChange={onChangeRole}
              style={{ width: 150 }}
            />
          ) : (
            <Tag color="blue">{auth.role}</Tag>
          )}
          {onToggleMockMode && (
            <Segmented
              size="small"
              value={isMockMode ? "mock" : "graphql"}
              options={[
                { label: "GraphQL", value: "graphql" },
                { label: "Mock", value: "mock" },
              ]}
              onChange={(val) => onToggleMockMode(val === "mock")}
            />
          )}
        </Space>
      </Layout.Header>

      <Layout.Content style={{ padding: 24 }}>
        <PanelSurface>
          <Space
            wrap
            style={{
              width: "100%",
              justifyContent: "space-between",
              marginBottom: 16,
            }}
          >
            <Space>
              <Segmented<CoreKind>
                value={activeKind}
                options={[
                  { label: "Assets", value: "asset" },
                  { label: "Tasks", value: "task" },
                  { label: "Contexts", value: "context" },
                ]}
                onChange={(val) => {
                  setSelectedEntity(null);
                  setActiveKind(val);
                }}
              />
              <Segmented<ViewMode>
                value={viewMode}
                options={[
                  { label: "Grid", value: "grid" },
                  { label: "Kanban", value: "kanban" },
                ]}
                onChange={setViewMode}
              />
            </Space>

            <Button type="primary" onClick={() => setCreateOpen(true)}>
              新建
            </Button>
          </Space>

          {errorMsg && (
            <Alert
              type="error"
              showIcon
              closable
              onClose={() => setErrorMsg(null)}
              message={errorMsg}
              style={{ marginBottom: 16 }}
            />
          )}

          <Spin spinning={loading}>
            {viewMode === "grid" ? (
              <GridView
                rows={gridRows}
                columns={GRID_COLUMNS}
                onRowClick={(row) => {
                  const matched = entityById.get(String(row.id));
                  if (matched) {
                    setSelectedEntity(matched);
                  }
                }}
                onCellUpdate={(rowId, colId, value) => {
                  void handleCellUpdate(rowId, colId, value);
                }}
              />
            ) : (
              <KanbanView
                columns={kanbanColumns}
                cards={kanbanCards}
                onMoveCard={(cardId, toColumn) => {
                  void handleMoveCard(cardId, toColumn);
                }}
                onSelectCard={(cardId) => {
                  const matched = entityById.get(cardId);
                  if (matched) {
                    setSelectedEntity(matched);
                  }
                }}
              />
            )}
          </Spin>
        </PanelSurface>
      </Layout.Content>

      <EntityInspectorDrawer
        entity={selectedEntity}
        client={client}
        auth={auth}
        onClose={() => setSelectedEntity(null)}
        onUpdated={handleUpdated}
      />

      <CreateEntityModal
        open={createOpen}
        kind={activeKind}
        client={client}
        auth={auth}
        onCancel={() => setCreateOpen(false)}
        onCreated={() => loadEntities(activeKind)}
      />
    </Layout>
  );
}
