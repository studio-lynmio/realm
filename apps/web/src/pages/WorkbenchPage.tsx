import {
  Alert,
  Layout,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useEffect, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../domain/client";
import {
  getEntitySubtype,
  type RealmEntity,
  type RoleTier,
} from "../domain/types";
import { EntityInspectorDrawer } from "../features/EntityInspectorDrawer";
import { PanelSurface, StatusTag } from "../ui/StatusTag";
import { REALM_PALETTE } from "../ui/theme";

type CoreKind = "asset" | "task" | "context";

const ROLE_OPTIONS: Array<{ label: string; value: RoleTier }> = [
  { label: "studio_admin", value: "studio_admin" },
  { label: "studio_director", value: "studio_director" },
  { label: "studio_artist", value: "studio_artist" },
  { label: "studio_anon", value: "studio_anon" },
];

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
  const [entities, setEntities] = useState<RealmEntity[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<RealmEntity | null>(
    null,
  );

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

  const handleUpdated = (updated: RealmEntity) => {
    setEntities((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    );
    setSelectedEntity(updated);
  };

  const columns: ColumnsType<RealmEntity> = [
    {
      title: "Code",
      dataIndex: "code",
      key: "code",
      width: 160,
    },
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
    },
    {
      title: "Subtype",
      key: "subtype",
      width: 150,
      render: (_val, record) => <Tag>{getEntitySubtype(record)}</Tag>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 130,
      render: (status: string) => <StatusTag status={status} />,
    },
    {
      title: "Created By",
      dataIndex: "createdBy",
      key: "createdBy",
      width: 160,
    },
  ];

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
            style={{
              width: "100%",
              justifyContent: "space-between",
              marginBottom: 16,
            }}
          >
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
          </Space>

          {errorMsg && (
            <Alert
              type="warning"
              showIcon
              message={`数据加载失败：${errorMsg}`}
              style={{ marginBottom: 16 }}
            />
          )}

          <Table<RealmEntity>
            rowKey="id"
            size="small"
            loading={loading}
            columns={columns}
            dataSource={entities}
            pagination={{ pageSize: 20 }}
            onRow={(record) => ({
              onClick: () => setSelectedEntity(record),
              style: { cursor: "pointer" },
            })}
          />
        </PanelSurface>
      </Layout.Content>

      <EntityInspectorDrawer
        entity={selectedEntity}
        client={client}
        auth={auth}
        onClose={() => setSelectedEntity(null)}
        onUpdated={handleUpdated}
      />
    </Layout>
  );
}
