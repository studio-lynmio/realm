import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Breadcrumb,
  Button,
  Layout,
  Segmented,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../domain/client";
import { STATUS_OPTIONS_BY_KIND } from "../domain/stateMachine";
import {
  buildTaskTree,
  getTaskBreadcrumbs,
  type TaskTreeNode,
} from "../domain/taskTree";
import {
  getEntitySubtype,
  type RealmEntity,
  type Relationship,
  type RoleTier,
  type Task,
} from "../domain/types";
import {
  type CoreKind,
  CreateEntityModal,
  type ParentTaskRef,
} from "../features/CreateEntityModal";
import { EntityInspectorDrawer } from "../features/EntityInspectorDrawer";
import { type GridColumnDef, GridView } from "../ui/GridView";
import {
  type KanbanCardItem,
  type KanbanColumnDef,
  KanbanView,
} from "../ui/KanbanView";
import { PanelSurface, PriorityTag, StatusTag } from "../ui/StatusTag";
import { REALM_PALETTE, STATUS_LABELS } from "../ui/theme";

type ViewMode = "outliner" | "grid" | "kanban";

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

function readInitialUrlState(): {
  kind: CoreKind;
  view: ViewMode;
  focus: string | null;
} {
  if (typeof window === "undefined") {
    return { kind: "asset", view: "grid", focus: null };
  }
  const params = new URLSearchParams(window.location.search);
  const rawKind = params.get("kind");
  const rawView = params.get("view");
  const rawFocus = params.get("focus");
  const kind: CoreKind =
    rawKind === "asset" || rawKind === "task" || rawKind === "context"
      ? rawKind
      : "asset";
  let view: ViewMode = "grid";
  if (kind === "task") {
    view =
      rawView === "grid" || rawView === "kanban" || rawView === "outliner"
        ? rawView
        : "outliner";
  } else {
    view = rawView === "kanban" || rawView === "grid" ? rawView : "grid";
  }
  const focus = kind === "task" && rawFocus ? rawFocus : null;
  return { kind, view, focus };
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
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(
    initialUrlState.focus,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createParentTask, setCreateParentTask] =
    useState<ParentTaskRef | null>(null);
  const [boardRevision, setBoardRevision] = useState(0);

  const queryClient = useQueryClient();

  const queryKey = useMemo(
    () => ["entities", activeKind, auth.role, auth.sub, isMockMode] as const,
    [activeKind, auth.role, auth.sub, isMockMode],
  );

  const relationshipsQueryKey = useMemo(
    () => ["relationships", auth.role, auth.sub, isMockMode] as const,
    [auth.role, auth.sub, isMockMode],
  );

  // Sync activeKind, viewMode, and focusedTaskId to URL search params
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("kind", activeKind);
    url.searchParams.set("view", viewMode);
    if (activeKind === "task" && focusedTaskId) {
      url.searchParams.set("focus", focusedTaskId);
    } else {
      url.searchParams.delete("focus");
    }
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [activeKind, viewMode, focusedTaskId]);

  const {
    data: entities = [],
    isPending,
    isFetching,
    error: queryError,
  } = useQuery<RealmEntity[]>({
    queryKey,
    queryFn: () => client.listEntities(activeKind, auth),
  });

  const { data: relationships = [], isFetching: isFetchingRels } = useQuery<
    Relationship[]
  >({
    queryKey: relationshipsQueryKey,
    queryFn: () => client.listRelationships(auth),
    enabled: activeKind === "task",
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

  const taskEntities = useMemo<Task[]>(
    () => entities.filter((e): e is Task => e.entityKind === "task"),
    [entities],
  );

  const taskTreeNodes = useMemo<TaskTreeNode[]>(() => {
    if (activeKind !== "task") {
      return [];
    }
    return buildTaskTree(taskEntities, relationships, focusedTaskId);
  }, [activeKind, taskEntities, relationships, focusedTaskId]);

  const taskBreadcrumbs = useMemo<Task[]>(() => {
    if (activeKind !== "task" || !focusedTaskId) {
      return [];
    }
    return getTaskBreadcrumbs(focusedTaskId, taskEntities, relationships);
  }, [activeKind, focusedTaskId, taskEntities, relationships]);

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

  const handleOpenAddSubtask = useCallback((parentTask: Task) => {
    setCreateParentTask({
      id: parentTask.id,
      code: parentTask.code,
      name: parentTask.name,
    });
    setCreateOpen(true);
  }, []);

  const handleFocusTask = useCallback((taskId: string) => {
    setActiveKind("task");
    setViewMode("outliner");
    setFocusedTaskId(taskId);
  }, []);

  const outlinerColumns: ColumnsType<TaskTreeNode> = useMemo(
    () => [
      {
        title: "Code",
        key: "code",
        width: 180,
        render: (_val, record) => (
          <Typography.Text code>{record.task.code}</Typography.Text>
        ),
      },
      {
        title: "Name",
        key: "name",
        render: (_val, record) => (
          <Button
            type="link"
            style={{ padding: 0, height: "auto" }}
            onClick={() => setSelectedEntityId(record.task.id)}
          >
            {record.task.name}
          </Button>
        ),
      },
      {
        title: "Status",
        key: "status",
        width: 140,
        render: (_val, record) => <StatusTag status={record.task.status} />,
      },
      {
        title: "Priority",
        key: "priority",
        width: 110,
        render: (_val, record) => (
          <PriorityTag priority={record.task.priority} />
        ),
      },
      {
        title: "子任务进度",
        key: "progress",
        width: 110,
        render: (_val, record) =>
          record.totalDescendants > 0
            ? `${record.doneDescendants}/${record.totalDescendants}`
            : "—",
      },
      {
        title: "操作",
        key: "actions",
        width: 180,
        render: (_val, record) => (
          <Space size={4}>
            <Button
              size="small"
              onClick={() => handleFocusTask(record.task.id)}
            >
              聚焦
            </Button>
            <Button
              size="small"
              onClick={() => handleOpenAddSubtask(record.task)}
            >
              + Subtask
            </Button>
          </Space>
        ),
      },
    ],
    [handleFocusTask, handleOpenAddSubtask],
  );

  const viewOptions =
    activeKind === "task"
      ? [
          { label: "Outliner", value: "outliner" as const },
          { label: "Grid", value: "grid" as const },
          { label: "Kanban", value: "kanban" as const },
        ]
      : [
          { label: "Grid", value: "grid" as const },
          { label: "Kanban", value: "kanban" as const },
        ];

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
                  setFocusedTaskId(null);
                  setActiveKind(val);
                  if (val === "task") {
                    setViewMode("outliner");
                  } else if (viewMode === "outliner") {
                    setViewMode("grid");
                  }
                }}
              />
              <Segmented<ViewMode>
                value={viewMode}
                options={viewOptions}
                onChange={setViewMode}
              />
            </Space>

            <Button
              type="primary"
              onClick={() => {
                setCreateParentTask(null);
                setCreateOpen(true);
              }}
            >
              新建
            </Button>
          </Space>

          {activeKind === "task" && viewMode === "outliner" && (
            <div style={{ marginBottom: 12 }}>
              <Breadcrumb
                items={[
                  {
                    title: (
                      <Button
                        type="link"
                        size="small"
                        style={{ padding: 0, height: "auto" }}
                        onClick={() => setFocusedTaskId(null)}
                      >
                        All Tasks
                      </Button>
                    ),
                  },
                  ...taskBreadcrumbs.map((crumb) => ({
                    title: (
                      <Button
                        type="link"
                        size="small"
                        style={{ padding: 0, height: "auto" }}
                        onClick={() => setFocusedTaskId(crumb.id)}
                      >
                        {crumb.code} · {crumb.name}
                      </Button>
                    ),
                  })),
                ]}
              />
            </div>
          )}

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

          <Spin
            spinning={
              isPending ||
              isFetching ||
              (activeKind === "task" && isFetchingRels)
            }
          >
            {activeKind === "task" && viewMode === "outliner" ? (
              <Table<TaskTreeNode>
                data-testid="task-outliner-table"
                rowKey={(r) => r.task.id}
                size="small"
                columns={outlinerColumns}
                dataSource={taskTreeNodes}
                pagination={false}
                expandable={{ defaultExpandAllRows: true }}
              />
            ) : viewMode === "grid" ? (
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
        allTasks={taskEntities}
        relationships={relationships}
        onClose={() => setSelectedEntityId(null)}
        onUpdated={handleDrawerUpdated}
        onSelectEntityId={setSelectedEntityId}
        onFocusTask={handleFocusTask}
        onAddSubtask={handleOpenAddSubtask}
      />

      <CreateEntityModal
        open={createOpen}
        kind={activeKind}
        parentTask={createParentTask}
        client={client}
        auth={auth}
        onCancel={() => {
          setCreateOpen(false);
          setCreateParentTask(null);
        }}
        onCreated={async () => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["entities"] }),
            queryClient.invalidateQueries({ queryKey: ["relationships"] }),
          ]);
        }}
      />
    </Layout>
  );
}
