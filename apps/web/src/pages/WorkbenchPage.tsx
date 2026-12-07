import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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

function readInitialUrlState(): { kind: CoreKind; view: ViewMode } {
  if (typeof window === "undefined") {
    return { kind: "asset", view: "grid" };
  }
  const params = new URLSearchParams(window.location.search);
  const rawKind = params.get("kind");
  const rawView = params.get("view");
  const kind: CoreKind =
    rawKind === "asset" || rawKind === "task" || rawKind === "context"
      ? rawKind
      : "asset";
  const view: ViewMode =
    rawView === "kanban" || rawView === "grid" ? rawView : "grid";
  return { kind, view };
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
  const initialUrlState = useMemo(() => readInitialUrlState(), []);
  const [activeKind, setActiveKind] = useState<CoreKind>(initialUrlState.kind);
  const [viewMode, setViewMode] = useState<ViewMode>(initialUrlState.view);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [boardRevision, setBoardRevision] = useState(0);

  const queryClient = useQueryClient();

  const queryKey = useMemo(
    () => ["entities", activeKind, auth.role, auth.sub, isMockMode] as const,
    [activeKind, auth.role, auth.sub, isMockMode],
  );

  // Sync activeKind & viewMode to URL search params
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("kind", activeKind);
    url.searchParams.set("view", viewMode);
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [activeKind, viewMode]);

  const {
    data: entities = [],
    isPending,
    isFetching,
    error: queryError,
  } = useQuery<RealmEntity[]>({
    queryKey,
    queryFn: () => client.listEntities(activeKind, auth),
  });

  const entityById = useMemo(() => {
    const map = new Map<string, RealmEntity>();
    for (const item of entities) {
      map.set(item.id, item);
    }
    return map;
  }, [entities]);

  const selectedEntity = useMemo(
    () =>
      selectedEntityId ? (entityById.get(selectedEntityId) ?? null) : null,
    [selectedEntityId, entityById],
  );

  const updateNameMutation = useMutation({
    mutationFn: (vars: { entity: RealmEntity; nextName: string }) =>
      client.updateEntity(
        {
          id: vars.entity.id,
          entityKind: vars.entity.entityKind,
          name: vars.nextName,
        },
        auth,
      ),
    onMutate: async (vars) => {
      setErrorMsg(null);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<RealmEntity[]>(queryKey);
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) =>
          item.id === vars.entity.id ? { ...item, name: vars.nextName } : item,
        ),
      );
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      setErrorMsg(
        `行内修改失败（已恢复原值）：${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const transitionMutation = useMutation({
    mutationFn: (vars: { entity: RealmEntity; toStatus: string }) =>
      client.transitionEntityStatus(
        vars.entity.id,
        vars.toStatus,
        `Kanban transition to ${vars.toStatus}`,
        auth,
      ),
    onMutate: async (vars) => {
      setErrorMsg(null);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<RealmEntity[]>(queryKey);
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) =>
          item.id === vars.entity.id
            ? ({ ...item, status: vars.toStatus } as RealmEntity)
            : item,
        ),
      );
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      setBoardRevision((r) => r + 1);
      setErrorMsg(
        `状态流转失败（已回滚）：${err instanceof Error ? err.message : String(err)}`,
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });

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
    (rowId: string, columnId: string, value: unknown) => {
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
        return;
      }
      updateNameMutation.mutate({ entity: target, nextName });
    },
    [entityById, updateNameMutation],
  );

  const handleMoveCard = useCallback(
    (cardId: string, toColumn: string) => {
      const target = entityById.get(cardId);
      if (!target || target.status === toColumn) {
        return;
      }
      transitionMutation.mutate({ entity: target, toStatus: toColumn });
    },
    [entityById, transitionMutation],
  );

  const handleDrawerUpdated = useCallback(
    (updated: RealmEntity) => {
      queryClient.setQueryData<RealmEntity[]>(queryKey, (old = []) =>
        old.map((item) => (item.id === updated.id ? updated : item)),
      );
      setBoardRevision((r) => r + 1);
      void queryClient.invalidateQueries({ queryKey });
    },
    [queryClient, queryKey],
  );

  const displayError =
    errorMsg ??
    (queryError
      ? queryError instanceof Error
        ? queryError.message
        : String(queryError)
      : null);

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
              onChange={(role) => {
                setErrorMsg(null);
                onChangeRole(role);
              }}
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
              onChange={(val) => {
                setErrorMsg(null);
                onToggleMockMode(val === "mock");
              }}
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
                  setSelectedEntityId(null);
                  setErrorMsg(null);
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

          {displayError && (
            <Alert
              type="error"
              showIcon
              closable
              onClose={() => setErrorMsg(null)}
              message={displayError}
              style={{ marginBottom: 16 }}
            />
          )}

          <Spin spinning={isPending || isFetching}>
            {viewMode === "grid" ? (
              <GridView
                rows={gridRows}
                columns={GRID_COLUMNS}
                onRowClick={(row) => {
                  setSelectedEntityId(String(row.id));
                }}
                onCellUpdate={handleCellUpdate}
              />
            ) : (
              <KanbanView
                key={`${activeKind}-${boardRevision}`}
                columns={kanbanColumns}
                cards={kanbanCards}
                resetKey={`${activeKind}-${boardRevision}`}
                onMoveCard={handleMoveCard}
                onSelectCard={(cardId) => {
                  setSelectedEntityId(cardId);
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
        onClose={() => setSelectedEntityId(null)}
        onUpdated={handleDrawerUpdated}
      />

      <CreateEntityModal
        open={createOpen}
        kind={activeKind}
        client={client}
        auth={auth}
        onCancel={() => setCreateOpen(false)}
        onCreated={() =>
          queryClient.invalidateQueries({ queryKey: ["entities"] })
        }
      />
    </Layout>
  );
}
