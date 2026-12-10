import {
  Archive,
  ArrowLeft,
  ArrowsClockwise,
  Eye,
  FlowArrow,
  PencilSimple,
  Play,
  Plus,
  UploadSimple,
} from "@phosphor-icons/react";
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Modal,
  message,
  Popconfirm,
  Segmented,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type React from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  CreateWorkflowDefinitionInput,
  WorkflowDefinition,
  WorkflowInstance,
} from "../../domain/bpmn/types";
import {
  archiveWorkflowDefinition,
  createWorkflowDefinition,
  listWorkflowDefinitions,
  listWorkflowInstances,
  publishWorkflowDefinition,
  startWorkflowInstance,
  updateWorkflowDefinition,
} from "../../domain/bpmn/workflowClient";
import type { AuthSessionContext } from "../../domain/clients/clientTypes";
import type { Participant } from "../../domain/types";
import { BpmnModelerView } from "./BpmnModelerView";
import { WorkflowInstanceViewer } from "./WorkflowInstanceViewer";

const { Title, Text } = Typography;

export interface WorkflowsWorkspaceViewProps {
  auth: AuthSessionContext;
  participants: readonly Participant[];
  onBack: () => void;
}

type TabKey = "definitions" | "instances";
type ViewMode = "list" | "modeler" | "viewer";

const STATUS_TAG_COLOR_MAP: Record<string, string> = {
  draft: "default",
  published: "success",
  archived: "warning",
  running: "processing",
  waiting: "warning",
  completed: "success",
  failed: "error",
  cancelled: "default",
};

export const WorkflowsWorkspaceView: React.FC<WorkflowsWorkspaceViewProps> = ({
  auth,
  participants,
  onBack,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>("definitions");
  const [mode, setMode] = useState<ViewMode>("list");

  // Data states
  const [definitions, setDefinitions] = useState<WorkflowDefinition[]>([]);
  const [instances, setInstances] = useState<WorkflowInstance[]>([]);
  const [loadingDefinitions, setLoadingDefinitions] = useState(false);
  const [loadingInstances, setLoadingInstances] = useState(false);
  const [definitionsError, setDefinitionsError] = useState<string | null>(null);
  const [instancesError, setInstancesError] = useState<string | null>(null);

  // Active items for subviews
  const [editingDefinition, setEditingDefinition] =
    useState<WorkflowDefinition | null>(null);
  const [inspectingInstance, setInspectingInstance] =
    useState<WorkflowInstance | null>(null);

  // Modal for new definition creation
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [creating, setCreating] = useState(false);

  // Fetch definitions
  const fetchDefinitions = useCallback(async () => {
    setLoadingDefinitions(true);
    setDefinitionsError(null);
    try {
      const data = await listWorkflowDefinitions(auth);
      setDefinitions(data);
    } catch (err: any) {
      setDefinitionsError(
        err?.message || "Failed to load workflow definitions",
      );
    } finally {
      setLoadingDefinitions(false);
    }
  }, [auth]);

  // Fetch instances
  const fetchInstances = useCallback(async () => {
    setLoadingInstances(true);
    setInstancesError(null);
    try {
      const data = await listWorkflowInstances(auth);
      setInstances(data);
    } catch (err: any) {
      setInstancesError(err?.message || "Failed to load workflow instances");
    } finally {
      setLoadingInstances(false);
    }
  }, [auth]);

  // Initial load
  useEffect(() => {
    fetchDefinitions();
  }, [fetchDefinitions]);

  useEffect(() => {
    if (activeTab === "instances") {
      fetchInstances();
    }
  }, [activeTab, fetchInstances]);

  // Action handlers
  const handlePublish = async (def: WorkflowDefinition) => {
    try {
      await publishWorkflowDefinition(def.id, auth);
      message.success(`Workflow "${def.name}" published successfully`);
      fetchDefinitions();
    } catch (err: any) {
      message.error(err?.message || "Failed to publish workflow");
    }
  };

  const handleArchive = async (def: WorkflowDefinition) => {
    try {
      await archiveWorkflowDefinition(def.id, auth);
      message.success(`Workflow "${def.name}" archived`);
      fetchDefinitions();
    } catch (err: any) {
      message.error(err?.message || "Failed to archive workflow");
    }
  };

  const handleStartInstance = async (def: WorkflowDefinition) => {
    try {
      await startWorkflowInstance(
        {
          definitionId: def.id,
        },
        auth,
      );
      message.success(`Instance started for "${def.name}"`);
      setActiveTab("instances");
      fetchInstances();
    } catch (err: any) {
      message.error(err?.message || "Failed to start workflow instance");
    }
  };

  const handleCreateNewDefinition = async () => {
    const key = newKey.trim();
    const name = newName.trim();
    if (!key || !name) {
      message.warning("Please enter both Key and Name");
      return;
    }
    setCreating(true);
    try {
      const input: CreateWorkflowDefinitionInput = {
        key,
        name,
        description: newDescription.trim() || undefined,
        bpmnXml: `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
                  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
                  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
                  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
                  xmlns:lynmio="https://lynmio.com/schema/bpmn/1.0"
                  id="Definitions_1"
                  targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="${key}" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="Start" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="${key}">
      <bpmndi:BPMNShape id="_BPMNShape_StartEvent_2" bpmnElement="StartEvent_1">
        <dc:Bounds x="179" y="99" width="36" height="36" />
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`,
      };
      const created = await createWorkflowDefinition(input, auth);
      message.success(`Workflow definition "${created.name}" created`);
      setNewModalOpen(false);
      setNewKey("");
      setNewName("");
      setNewDescription("");
      await fetchDefinitions();
      setEditingDefinition(created);
      setMode("modeler");
    } catch (err: any) {
      message.error(err?.message || "Failed to create workflow definition");
    } finally {
      setCreating(false);
    }
  };

  // Selected definition for viewer
  const inspectingDefinition = useMemo(() => {
    if (!inspectingInstance) return undefined;
    return definitions.find((d) => d.id === inspectingInstance.definitionId);
  }, [inspectingInstance, definitions]);

  // If in Modeler subview
  if (mode === "modeler") {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100%",
          width: "100%",
          background: "#0c0c0c",
        }}
      >
        <div
          style={{
            padding: "8px 16px",
            background: "#131313",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Space orientation="horizontal" size="middle">
            <Button
              icon={<ArrowLeft size={16} />}
              onClick={() => {
                setMode("list");
                setEditingDefinition(null);
                fetchDefinitions();
              }}
            >
              Back to Workflows
            </Button>
            <Title level={5} style={{ margin: 0 }}>
              {editingDefinition
                ? `Edit: ${editingDefinition.name} (v${editingDefinition.version})`
                : "New Workflow"}
            </Title>
            {editingDefinition && (
              <Tag
                color={
                  STATUS_TAG_COLOR_MAP[editingDefinition.status] ?? "default"
                }
              >
                {editingDefinition.status}
              </Tag>
            )}
          </Space>
        </div>
        <div style={{ flex: 1, position: "relative" }}>
          <BpmnModelerView
            definitionId={editingDefinition?.id}
            xml={editingDefinition?.bpmnXml}
            auth={auth}
            participants={[...participants]}
            readOnly={Boolean(
              editingDefinition && editingDefinition.status !== "draft",
            )}
            onSaveDraft={async (xml: string) => {
              if (editingDefinition && editingDefinition.status === "draft") {
                const updated = await updateWorkflowDefinition(
                  { id: editingDefinition.id, bpmnXml: xml },
                  auth,
                );
                setEditingDefinition(updated);
                await fetchDefinitions();
              }
            }}
            onPublish={async (xml: string) => {
              if (editingDefinition && editingDefinition.status === "draft") {
                await updateWorkflowDefinition(
                  { id: editingDefinition.id, bpmnXml: xml },
                  auth,
                );
                const published = await publishWorkflowDefinition(
                  editingDefinition.id,
                  auth,
                );
                setEditingDefinition(published);
                await fetchDefinitions();
              }
            }}
          />
        </div>
      </div>
    );
  }

  // If in Instance Viewer subview
  if (mode === "viewer" && inspectingInstance) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100%",
          width: "100%",
          background: "#0c0c0c",
        }}
      >
        <div
          style={{
            padding: "8px 16px",
            background: "#131313",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Space orientation="horizontal" size="middle">
            <Button
              icon={<ArrowLeft size={16} />}
              onClick={() => {
                setMode("list");
                setInspectingInstance(null);
                fetchInstances();
              }}
            >
              Back to Instances
            </Button>
            <Title level={5} style={{ margin: 0 }}>
              Instance: {inspectingInstance.id}
            </Title>
            <Tag
              color={
                STATUS_TAG_COLOR_MAP[inspectingInstance.status] ?? "default"
              }
            >
              {inspectingInstance.status}
            </Tag>
          </Space>
        </div>
        <div style={{ flex: 1, position: "relative" }}>
          <WorkflowInstanceViewer
            instance={inspectingInstance}
            definition={inspectingDefinition}
            bpmnXml={inspectingDefinition?.bpmnXml}
            auth={auth}
            onRefresh={async () => {
              await fetchInstances();
            }}
          />
        </div>
      </div>
    );
  }

  // List view (Definitions / Instances)
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: "100%",
        background: "#0c0c0c",
      }}
    >
      {/* Top Header Bar */}
      <div
        style={{
          padding: "12px 24px",
          background: "#131313",
          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Space orientation="horizontal" size="middle">
          <Button
            icon={<ArrowLeft size={16} />}
            onClick={onBack}
            data-testid="workflows-back-btn"
          >
            Workbench
          </Button>
          <Space size="small">
            <FlowArrow
              size={22}
              weight="bold"
              style={{ color: "var(--accent-yellow, #ffcc00)" }}
            />
            <Title level={4} style={{ margin: 0 }}>
              Workflows
            </Title>
          </Space>
          <Segmented
            value={activeTab}
            onChange={(val) => setActiveTab(val as TabKey)}
            options={[
              {
                label: `Definitions (${definitions.length})`,
                value: "definitions",
              },
              {
                label: `Instances (${instances.length})`,
                value: "instances",
              },
            ]}
          />
        </Space>

        <Space orientation="horizontal" size="small">
          <Tooltip title="Refresh list">
            <Button
              icon={<ArrowsClockwise size={16} />}
              onClick={() => {
                if (activeTab === "definitions") fetchDefinitions();
                else fetchInstances();
              }}
              loading={
                activeTab === "definitions"
                  ? loadingDefinitions
                  : loadingInstances
              }
            />
          </Tooltip>
          {activeTab === "definitions" && (
            <Button
              type="primary"
              icon={<Plus size={16} />}
              onClick={() => setNewModalOpen(true)}
              data-testid="new-workflow-btn"
            >
              New Workflow
            </Button>
          )}
        </Space>
      </div>

      {/* Main Content Area */}
      <div style={{ flex: 1, padding: "20px 24px", overflowY: "auto" }}>
        {activeTab === "definitions" ? (
          <div>
            {definitionsError && (
              <Alert
                message="Error loading definitions"
                description={definitionsError}
                type="warning"
                showIcon
                closable
                style={{ marginBottom: 16 }}
              />
            )}
            <Table
              rowKey="id"
              dataSource={definitions}
              loading={loadingDefinitions}
              pagination={{ pageSize: 15 }}
              columns={[
                {
                  title: "Name",
                  dataIndex: "name",
                  key: "name",
                  render: (text: string, record: WorkflowDefinition) => (
                    <div>
                      <Text strong>{text}</Text>
                      {record.description && (
                        <div style={{ fontSize: 12, color: "#8c8c8c" }}>
                          {record.description}
                        </div>
                      )}
                    </div>
                  ),
                },
                {
                  title: "Key / Process ID",
                  dataIndex: "key",
                  key: "key",
                  render: (key: string) => <Text code>{key}</Text>,
                },
                {
                  title: "Version",
                  dataIndex: "version",
                  key: "version",
                  width: 90,
                  render: (v: number) => `v${v}`,
                },
                {
                  title: "Status",
                  dataIndex: "status",
                  key: "status",
                  width: 120,
                  render: (status: string) => (
                    <Tag color={STATUS_TAG_COLOR_MAP[status] || "default"}>
                      {status}
                    </Tag>
                  ),
                },
                {
                  title: "Actions",
                  key: "actions",
                  width: 320,
                  render: (_: unknown, record: WorkflowDefinition) => (
                    <Space size="small">
                      <Button
                        size="small"
                        icon={<PencilSimple size={14} />}
                        onClick={() => {
                          setEditingDefinition(record);
                          setMode("modeler");
                        }}
                      >
                        Modeler
                      </Button>
                      {record.status === "draft" && (
                        <Popconfirm
                          title="Publish workflow?"
                          description="This will lock the definition and allow starting instances."
                          onConfirm={() => handlePublish(record)}
                        >
                          <Button
                            size="small"
                            type="dashed"
                            icon={<UploadSimple size={14} />}
                          >
                            Publish
                          </Button>
                        </Popconfirm>
                      )}
                      {record.status === "published" && (
                        <Button
                          size="small"
                          type="primary"
                          icon={<Play size={14} />}
                          onClick={() => handleStartInstance(record)}
                        >
                          Start
                        </Button>
                      )}
                      {record.status !== "archived" && (
                        <Popconfirm
                          title="Archive workflow?"
                          onConfirm={() => handleArchive(record)}
                        >
                          <Button
                            size="small"
                            danger
                            icon={<Archive size={14} />}
                          >
                            Archive
                          </Button>
                        </Popconfirm>
                      )}
                    </Space>
                  ),
                },
              ]}
              locale={{
                emptyText: (
                  <Empty
                    description="No workflow definitions found"
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                  >
                    <Button
                      type="primary"
                      icon={<Plus size={14} />}
                      onClick={() => setNewModalOpen(true)}
                    >
                      Create First Workflow
                    </Button>
                  </Empty>
                ),
              }}
            />
          </div>
        ) : (
          <div>
            {instancesError && (
              <Alert
                message="Error loading instances"
                description={instancesError}
                type="warning"
                showIcon
                closable
                style={{ marginBottom: 16 }}
              />
            )}
            <Table
              rowKey="id"
              dataSource={instances}
              loading={loadingInstances}
              pagination={{ pageSize: 15 }}
              columns={[
                {
                  title: "Instance ID",
                  dataIndex: "id",
                  key: "id",
                  render: (id: string) => <Text code>{id.slice(0, 8)}...</Text>,
                },
                {
                  title: "Definition",
                  dataIndex: "definitionId",
                  key: "definitionId",
                  render: (defId: string) => {
                    const def = definitions.find((d) => d.id === defId);
                    return def ? (
                      <span>
                        {def.name} <Text type="secondary">({def.key})</Text>
                      </span>
                    ) : (
                      <Text code>{defId.slice(0, 8)}...</Text>
                    );
                  },
                },
                {
                  title: "Status",
                  dataIndex: "status",
                  key: "status",
                  width: 120,
                  render: (status: string) => (
                    <Tag color={STATUS_TAG_COLOR_MAP[status] || "default"}>
                      {status}
                    </Tag>
                  ),
                },
                {
                  title: "Started By",
                  dataIndex: "startedBy",
                  key: "startedBy",
                  width: 140,
                },
                {
                  title: "Started At",
                  dataIndex: "startedAt",
                  key: "startedAt",
                  width: 180,
                  render: (val: string) =>
                    val ? new Date(val).toLocaleString() : "-",
                },
                {
                  title: "Completed At",
                  dataIndex: "completedAt",
                  key: "completedAt",
                  width: 180,
                  render: (val?: string | null) =>
                    val ? new Date(val).toLocaleString() : "-",
                },
                {
                  title: "Actions",
                  key: "actions",
                  width: 120,
                  render: (_: unknown, record: WorkflowInstance) => (
                    <Button
                      size="small"
                      icon={<Eye size={14} />}
                      onClick={() => {
                        setInspectingInstance(record);
                        setMode("viewer");
                      }}
                    >
                      Inspect
                    </Button>
                  ),
                },
              ]}
              locale={{
                emptyText: (
                  <Empty
                    description="No workflow instances found"
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                  />
                ),
              }}
            />
          </div>
        )}
      </div>

      {/* Modal for creating a new workflow */}
      <Modal
        title="Create New Workflow"
        open={newModalOpen}
        onOk={handleCreateNewDefinition}
        confirmLoading={creating}
        onCancel={() => {
          setNewModalOpen(false);
          setNewKey("");
          setNewName("");
          setNewDescription("");
        }}
        okText="Create & Open Modeler"
      >
        <Space
          orientation="vertical"
          style={{ width: "100%", marginTop: 12 }}
          size="middle"
        >
          <div>
            <Text strong>Process Key (ID)</Text>
            <Input
              placeholder="e.g. video_ingest_pipeline"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              style={{ marginTop: 4 }}
            />
            <Text type="secondary" style={{ fontSize: 12 }}>
              Identifier for the BPMN process element.
            </Text>
          </div>
          <div>
            <Text strong>Display Name</Text>
            <Input
              placeholder="e.g. Video Ingest Pipeline"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              style={{ marginTop: 4 }}
            />
          </div>
          <div>
            <Text strong>Description (optional)</Text>
            <Input.TextArea
              placeholder="Brief description of the workflow purpose"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              rows={3}
              style={{ marginTop: 4 }}
            />
          </div>
        </Space>
      </Modal>
    </div>
  );
};
