import {
  Alert,
  Badge,
  Button,
  Descriptions,
  Form,
  Input,
  Modal,
  message,
  Popconfirm,
  Space,
  Spin,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import NavigatedViewer from "bpmn-js/lib/NavigatedViewer";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import lynmioModdle from "../../domain/bpmn/lynmioModdle.json";
import type {
  WorkflowAsyncJob,
  WorkflowDefinition,
  WorkflowInstance,
} from "../../domain/bpmn/types";
import {
  cancelWorkflowInstance,
  signalWorkflowInstance,
} from "../../domain/bpmn/workflowClient";
import type { AuthSessionContext } from "../../domain/clients/clientTypes";
import { useWorkflowAsyncJobs } from "./useWorkflowQueries";

import "bpmn-js/dist/assets/diagram-js.css";
import "bpmn-js/dist/assets/bpmn-js.css";
import "bpmn-js/dist/assets/bpmn-font/css/bpmn.css";
import "./workflowCanvas.css";

const { Text } = Typography;

export interface WorkflowInstanceViewerProps {
  instance: WorkflowInstance;
  definition?: WorkflowDefinition | undefined;
  bpmnXml?: string | undefined;
  auth?: AuthSessionContext | undefined;
  asyncJobs?: WorkflowAsyncJob[] | undefined;
  onCancel?: (() => Promise<void> | void) | undefined;
  onSignal?:
    | ((
        signalName: string,
        payload: Record<string, unknown>,
      ) => Promise<void> | void)
    | undefined;
  onRefresh?: (() => Promise<void> | void) | undefined;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
}

const STATUS_TAG_COLOR_MAP: Record<string, string> = {
  running: "processing",
  waiting: "warning",
  dispatched: "cyan",
  pending: "default",
  completed: "success",
  failed: "error",
  cancelled: "default",
};

export const WorkflowInstanceViewer: React.FC<WorkflowInstanceViewerProps> = ({
  instance,
  definition,
  bpmnXml,
  auth,
  asyncJobs,
  onCancel,
  onSignal,
  onRefresh,
  className,
  style,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);

  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [signalling, setSignalling] = useState(false);
  const [signalModalOpen, setSignalModalOpen] = useState(false);
  const [signalForm] = Form.useForm();

  const { data: fetchedJobs = [] } = useWorkflowAsyncJobs(
    instance.id,
    auth,
    !asyncJobs,
  );
  const effectiveAsyncJobs = asyncJobs ?? fetchedJobs;

  const xmlToLoad = bpmnXml ?? definition?.bpmnXml ?? "";

  // Highlight execution summary on canvas
  const applyHighlights = useCallback(
    (viewer: any) => {
      if (!viewer) return;
      const canvas = (viewer as any).get("canvas");
      if (!canvas) return;

      const summary = instance.executionSummary;
      if (!summary) return;

      // Completed
      for (const elId of summary.completedElementIds ?? []) {
        try {
          canvas.addMarker(elId, "wf-node-completed");
        } catch {
          // node might not exist in XML
        }
      }

      // Active
      for (const elId of summary.activeElementIds ?? []) {
        try {
          canvas.addMarker(elId, "wf-node-active");
        } catch {
          // node might not exist
        }
      }

      // Waiting
      for (const elId of summary.waitingElementIds ?? []) {
        try {
          canvas.addMarker(elId, "wf-node-waiting");
        } catch {
          // node might not exist
        }
      }

      // Errored
      for (const elId of summary.erroredElementIds ?? []) {
        try {
          canvas.addMarker(elId, "wf-node-errored");
        } catch {
          // node might not exist
        }
      }
    },
    [instance.executionSummary],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: viewer mount lifecycle is tied to xmlToLoad
  useEffect(() => {
    if (!containerRef.current) return;
    let disposed = false;

    const viewer = new NavigatedViewer({
      container: containerRef.current,
      moddleExtensions: {
        lynmio: lynmioModdle,
      },
    });

    viewerRef.current = viewer;

    if (xmlToLoad && xmlToLoad.trim() !== "") {
      viewer
        .importXML(xmlToLoad)
        .then(() => {
          if (disposed) return;
          const canvas = (viewer as any).get("canvas");
          canvas.zoom("fit-viewport");
          applyHighlights(viewer);
          setLoading(false);
        })
        .catch((err: any) => {
          if (disposed) return;
          console.error("Failed to import instance BPMN XML:", err);
          message.error(
            `Failed to load diagram: ${err?.message ?? "Invalid XML"}`,
          );
          setLoading(false);
        });
    } else {
      setLoading(false);
    }

    return () => {
      disposed = true;
      viewer.destroy();
      viewerRef.current = null;
    };
  }, [xmlToLoad]);

  // Re-apply highlights if executionSummary changes
  useEffect(() => {
    if (viewerRef.current && !loading) {
      applyHighlights(viewerRef.current);
    }
  }, [loading, applyHighlights]);

  const handleZoomIn = () => {
    const canvas = (viewerRef.current as any)?.get("canvas");
    if (!canvas) return;
    canvas.zoom(canvas.zoom() + 0.2);
  };

  const handleZoomOut = () => {
    const canvas = (viewerRef.current as any)?.get("canvas");
    if (!canvas) return;
    canvas.zoom(Math.max(0.2, canvas.zoom() - 0.2));
  };

  const handleZoomFit = () => {
    const canvas = (viewerRef.current as any)?.get("canvas");
    if (!canvas) return;
    canvas.zoom("fit-viewport");
  };

  const isTerminal =
    instance.status === "completed" ||
    instance.status === "failed" ||
    instance.status === "cancelled";

  const handleCancelInstance = async () => {
    setCancelling(true);
    try {
      if (onCancel) {
        await onCancel();
      } else if (auth) {
        await cancelWorkflowInstance(instance.id, auth);
      }
      message.success("Workflow instance cancelled");
      onRefresh?.();
    } catch (err: any) {
      message.error(`Cancel failed: ${err?.message ?? "unknown error"}`);
    } finally {
      setCancelling(false);
    }
  };

  const handleSignalSubmit = async () => {
    try {
      const values = await signalForm.validateFields();
      let parsedPayload: Record<string, unknown> = {};
      if (values.payload && values.payload.trim() !== "") {
        try {
          parsedPayload = JSON.parse(values.payload);
        } catch {
          message.error("Signal payload must be valid JSON");
          return;
        }
      }

      setSignalling(true);
      if (onSignal) {
        await onSignal(values.signalName, parsedPayload);
      } else if (auth) {
        await signalWorkflowInstance(
          instance.id,
          values.signalName,
          parsedPayload,
          auth,
        );
      }
      message.success(
        `Signal '${values.signalName}' sent to workflow instance`,
      );
      setSignalModalOpen(false);
      signalForm.resetFields();
      onRefresh?.();
    } catch (err: any) {
      message.error(`Signal failed: ${err?.message ?? "unknown error"}`);
    } finally {
      setSignalling(false);
    }
  };

  const loopCounts = instance.executionSummary?.loopCounts ?? {};

  return (
    <div
      className={className}
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        position: "relative",
        background: "#0c0c0c",
        ...style,
      }}
    >
      {/* Top Instance Header / Meta */}
      <div
        style={{
          padding: "12px 16px",
          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
          background: "#131313",
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Space size="middle" wrap orientation="horizontal">
            <Text strong style={{ fontSize: 16 }}>
              {definition?.name ??
                `Workflow Instance ${instance.id.slice(0, 8)}`}
            </Text>
            <Tag color={STATUS_TAG_COLOR_MAP[instance.status] ?? "default"}>
              {instance.status.toUpperCase()}
            </Tag>
            <Text type="secondary" style={{ fontSize: 12 }}>
              ID: {instance.id}
            </Text>
          </Space>

          {/* Action Toolbar */}
          <Space size="small">
            <Space.Compact size="small">
              <Tooltip title="Zoom In">
                <Button onClick={handleZoomIn}>+</Button>
              </Tooltip>
              <Tooltip title="Zoom Out">
                <Button onClick={handleZoomOut}>-</Button>
              </Tooltip>
              <Tooltip title="Fit Viewport">
                <Button onClick={handleZoomFit}>Fit</Button>
              </Tooltip>
            </Space.Compact>

            {!isTerminal && (
              <>
                <Button size="small" onClick={() => setSignalModalOpen(true)}>
                  Signal
                </Button>
                <Popconfirm
                  title="Cancel Workflow Instance"
                  description="Are you sure you want to terminate this workflow instance?"
                  onConfirm={handleCancelInstance}
                  okText="Yes, Cancel"
                  cancelText="No"
                  okButtonProps={{ danger: true }}
                >
                  <Button size="small" danger loading={cancelling}>
                    Cancel
                  </Button>
                </Popconfirm>
              </>
            )}

            {onRefresh && (
              <Button size="small" onClick={() => onRefresh()}>
                Refresh
              </Button>
            )}
          </Space>
        </div>

        {/* Details & Loop Counters */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Space size="large" wrap orientation="horizontal">
            <Text type="secondary" style={{ fontSize: 12 }}>
              Started: {new Date(instance.startedAt).toLocaleString()} (
              {instance.startedBy})
            </Text>
            {instance.completedAt && (
              <Text type="secondary" style={{ fontSize: 12 }}>
                Completed: {new Date(instance.completedAt).toLocaleString()}
              </Text>
            )}
          </Space>

          {Object.keys(loopCounts).length > 0 && (
            <Space size="small">
              <Text type="secondary" style={{ fontSize: 12 }}>
                Loop Counters:
              </Text>
              {Object.entries(loopCounts).map(([k, count]) => (
                <Tag key={k} color="cyan">
                  {k}: {count}
                </Tag>
              ))}
            </Space>
          )}
        </div>
      </div>

      {/* Error Detail Alert */}
      {instance.errorDetail && (
        <div
          style={{
            padding: "8px 16px",
            borderBottom: "1px solid rgba(255, 77, 79, 0.35)",
          }}
        >
          <Alert
            message="Workflow Execution Error"
            description={
              <div>
                <pre
                  style={{
                    margin: 0,
                    fontSize: 11,
                    maxHeight: 100,
                    overflow: "auto",
                  }}
                >
                  {JSON.stringify(instance.errorDetail, null, 2)}
                </pre>
              </div>
            }
            type="error"
            showIcon
          />
        </div>
      )}

      {/* Service Task Async Jobs Observability */}
      {effectiveAsyncJobs.length > 0 && (
        <div
          style={{
            padding: "8px 16px",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
            background: "#161616",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <Text strong style={{ fontSize: 12 }}>
            Service Task Jobs ({effectiveAsyncJobs.length})
          </Text>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {effectiveAsyncJobs.map((job) => (
              <div
                key={job.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  padding: "4px 8px",
                  borderRadius: 4,
                  background: "rgba(255, 255, 255, 0.03)",
                  fontSize: 12,
                }}
              >
                <Space size="small" wrap>
                  <Text code style={{ fontSize: 11 }}>
                    {job.bpmnElementId}
                  </Text>
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    {job.actionKey}
                  </Text>
                  <Tag
                    color={STATUS_TAG_COLOR_MAP[job.status] ?? "default"}
                    style={{ margin: 0 }}
                  >
                    {job.status}
                  </Tag>
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    {job.attempts}/{job.maxAttempts}
                  </Text>
                  {job.lastError && (
                    <Text type="danger" style={{ fontSize: 11 }}>
                      {job.lastError}
                    </Text>
                  )}
                </Space>
                {job.externalLogsUrl && (
                  <a
                    href={job.externalLogsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: 11 }}
                  >
                    Open Windmill Logs
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* BPMN Navigated Viewer Canvas */}
      <div
        ref={containerRef}
        className="realm-bpmn-canvas"
        style={{ flex: 1, position: "relative" }}
      >
        {loading && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(12, 12, 12, 0.72)",
              zIndex: 20,
            }}
          >
            <Spin tip="Rendering Workflow Diagram..." />
          </div>
        )}
      </div>

      {/* Signal Modal */}
      <Modal
        title="Signal Workflow Instance"
        open={signalModalOpen}
        onOk={handleSignalSubmit}
        onCancel={() => setSignalModalOpen(false)}
        confirmLoading={signalling}
        destroyOnClose
      >
        <Form form={signalForm} layout="vertical">
          <Form.Item
            name="signalName"
            label="Signal Name"
            rules={[{ required: true, message: "Signal name is required" }]}
          >
            <Input placeholder="e.g. review_approved" />
          </Form.Item>
          <Form.Item name="payload" label="JSON Payload (Optional)">
            <Input.TextArea
              rows={4}
              placeholder='{\n  "reviewer_decision": "approved"\n}'
              style={{ fontFamily: "monospace", fontSize: 12 }}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
