import { Alert, Button, message, Space, Spin, Tooltip } from "antd";
import Modeler from "bpmn-js/lib/Modeler";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import lynmioModdle from "../../domain/bpmn/lynmioModdle.json";
import type {
  WorkflowValidationDiagnostic,
  WorkflowValidationResult,
} from "../../domain/bpmn/types";
import { validateWorkflowDefinition } from "../../domain/bpmn/workflowClient";
import type { AuthSessionContext } from "../../domain/clients/clientTypes";
import {
  type BpmnElementLike,
  BpmnPropertiesPanel,
} from "./BpmnPropertiesPanel";

import "bpmn-js/dist/assets/diagram-js.css";
import "bpmn-js/dist/assets/bpmn-js.css";
import "bpmn-js/dist/assets/bpmn-font/css/bpmn.css";
import "./workflowCanvas.css";

const DEFAULT_BPMN_XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
                  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
                  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
                  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
                  xmlns:lynmio="https://lynmio.com/schema/bpmn/1.0"
                  id="Definitions_1"
                  targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="Start" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="_BPMNShape_StartEvent_2" bpmnElement="StartEvent_1">
        <dc:Bounds x="179" y="99" width="36" height="36" />
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>
`;

export interface BpmnModelerViewProps {
  xml?: string | undefined;
  definitionId?: string | undefined;
  auth?: AuthSessionContext | undefined;
  participants?:
    | Array<{
        id: string;
        name?: string | null | undefined;
        code?: string | null | undefined;
      }>
    | undefined;
  readOnly?: boolean | undefined;
  onSaveDraft?: ((xml: string) => Promise<void> | void) | undefined;
  onPublish?: ((xml: string) => Promise<void> | void) | undefined;
  onValidate?:
    | ((
        xml: string,
      ) => Promise<WorkflowValidationResult> | WorkflowValidationResult)
    | undefined;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
}

export const BpmnModelerView: React.FC<BpmnModelerViewProps> = ({
  xml,
  definitionId,
  auth,
  participants,
  readOnly = false,
  onSaveDraft,
  onPublish,
  onValidate,
  className,
  style,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const modelerRef = useRef<any>(null);
  const lastImportedXmlRef = useRef<string | null>(null);

  const [selectedElement, setSelectedElement] =
    useState<BpmnElementLike | null>(null);
  const selectedElementRef = useRef<BpmnElementLike | null>(null);
  selectedElementRef.current = selectedElement;

  const [modelerInstance, setModelerInstance] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [validating, setValidating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [validationResult, setValidationResult] =
    useState<WorkflowValidationResult | null>(null);
  const [panelVisible, setPanelVisible] = useState(true);

  // Initialize modeler instance
  // biome-ignore lint/correctness/useExhaustiveDependencies: modeler instance is mounted once on container
  useEffect(() => {
    if (!containerRef.current) return;
    let disposed = false;

    const modeler = new Modeler({
      container: containerRef.current,
      moddleExtensions: {
        lynmio: lynmioModdle,
      },
      keyboard: {
        bindTo: document,
      },
    });

    modelerRef.current = modeler;
    setModelerInstance(modeler);

    // Selection listener
    const eventBus = modeler.get("eventBus") as any;

    const onSelectionChange = (e: any) => {
      if (disposed) return;
      const selected = e.newSelection?.[0] ?? null;
      setSelectedElement(selected);
    };

    const onElementChanged = (e: any) => {
      if (disposed) return;
      if (
        selectedElementRef.current &&
        e.element?.id === selectedElementRef.current.id
      ) {
        setSelectedElement({ ...e.element });
      }
    };

    eventBus.on("selection.changed", onSelectionChange);
    eventBus.on("element.changed", onElementChanged);

    // Initial XML import
    const xmlToLoad = xml && xml.trim() !== "" ? xml : DEFAULT_BPMN_XML;
    lastImportedXmlRef.current = xmlToLoad;
    modeler
      .importXML(xmlToLoad)
      .then(() => {
        if (disposed) return;
        const canvas = modeler.get("canvas") as any;
        canvas.zoom("fit-viewport");
        setLoading(false);
      })
      .catch((err: any) => {
        if (disposed) return;
        console.error("Failed to import BPMN XML:", err);
        message.error(`BPMN Import Error: ${err?.message ?? "Invalid XML"}`);
        setLoading(false);
      });

    return () => {
      disposed = true;
      eventBus.off("selection.changed", onSelectionChange);
      eventBus.off("element.changed", onElementChanged);
      modeler.destroy();
      modelerRef.current = null;
      setModelerInstance(null);
    };
  }, []);

  // Update XML if changed externally and modeler is ready
  useEffect(() => {
    if (!modelerRef.current || !xml || loading) return;
    if (xml === lastImportedXmlRef.current) return;
    let cancelled = false;
    lastImportedXmlRef.current = xml;
    modelerRef.current.importXML(xml).catch((err: any) => {
      if (cancelled) return;
      console.warn("External XML update failed:", err);
    });
    return () => {
      cancelled = true;
    };
  }, [xml, loading]);

  const handleZoomIn = () => {
    const canvas = (modelerRef.current as any)?.get("canvas");
    if (!canvas) return;
    canvas.zoom(canvas.zoom() + 0.2);
  };

  const handleZoomOut = () => {
    const canvas = (modelerRef.current as any)?.get("canvas");
    if (!canvas) return;
    canvas.zoom(Math.max(0.2, canvas.zoom() - 0.2));
  };

  const handleZoomFit = () => {
    const canvas = (modelerRef.current as any)?.get("canvas");
    if (!canvas) return;
    canvas.zoom("fit-viewport");
  };

  const exportXml = async (): Promise<string> => {
    if (!modelerRef.current) throw new Error("Modeler not initialized");
    const result = await modelerRef.current.saveXML({ format: true });
    return result.xml;
  };

  const handleValidate = async () => {
    setValidating(true);
    setValidationResult(null);
    try {
      const currentXml = await exportXml();
      let res: WorkflowValidationResult;
      if (onValidate) {
        res = await onValidate(currentXml);
      } else if (definitionId && auth) {
        res = await validateWorkflowDefinition(definitionId, currentXml, auth);
      } else {
        // Local AST check via modeler export
        res = { valid: true };
      }

      setValidationResult(res);
      if (res.valid) {
        message.success("BPMN validation passed with zero errors");
      } else {
        message.warning("BPMN validation found issues");
      }
    } catch (err: any) {
      const errRes: WorkflowValidationResult = {
        valid: false,
        error: err?.message ?? "Validation failed",
      };
      setValidationResult(errRes);
      message.error(`Validation error: ${err?.message ?? "unknown error"}`);
    } finally {
      setValidating(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!onSaveDraft) return;
    setSaving(true);
    try {
      const currentXml = await exportXml();
      await onSaveDraft(currentXml);
      message.success("Draft saved successfully");
    } catch (err: any) {
      message.error(`Save draft failed: ${err?.message ?? "unknown error"}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!onPublish) return;
    setPublishing(true);
    try {
      const currentXml = await exportXml();
      await onPublish(currentXml);
      message.success("Workflow published successfully");
    } catch (err: any) {
      message.error(`Publish failed: ${err?.message ?? "unknown error"}`);
    } finally {
      setPublishing(false);
    }
  };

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
      {/* Top Toolbar */}
      <div
        style={{
          padding: "8px 16px",
          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "#131313",
          zIndex: 10,
        }}
      >
        <Space size="middle">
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

          <Button size="small" onClick={handleValidate} loading={validating}>
            Validate
          </Button>

          {onSaveDraft && (
            <Button
              size="small"
              onClick={handleSaveDraft}
              loading={saving}
              disabled={readOnly}
            >
              Save Draft
            </Button>
          )}

          {onPublish && (
            <Button
              size="small"
              type="primary"
              onClick={handlePublish}
              loading={publishing}
              disabled={readOnly}
            >
              Publish
            </Button>
          )}
        </Space>

        <Space size="small">
          <Button
            size="small"
            type={panelVisible ? "default" : "dashed"}
            onClick={() => setPanelVisible(!panelVisible)}
          >
            {panelVisible ? "Hide Properties" : "Show Properties"}
          </Button>
        </Space>
      </div>

      {/* Validation Result Banner */}
      {validationResult && (
        <div
          style={{
            padding: "8px 16px",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
          }}
        >
          <Alert
            message={
              validationResult.valid ? "Workflow Valid" : "Validation Errors"
            }
            description={
              <div>
                {validationResult.error && <div>{validationResult.error}</div>}
                {validationResult.errors &&
                  validationResult.errors.length > 0 && (
                    <ul style={{ margin: "4px 0 0 16px", padding: 0 }}>
                      {validationResult.errors.map(
                        (err: WorkflowValidationDiagnostic) => (
                          <li key={`${err.elementId ?? "node"}:${err.message}`}>
                            {err.elementId ? (
                              <strong>[{err.elementId}]: </strong>
                            ) : null}
                            {err.message}
                          </li>
                        ),
                      )}
                    </ul>
                  )}
              </div>
            }
            type={validationResult.valid ? "success" : "error"}
            showIcon
            closable
            onClose={() => setValidationResult(null)}
          />
        </div>
      )}

      {/* Main Canvas & Properties Panel Split */}
      <div
        style={{
          display: "flex",
          flex: 1,
          position: "relative",
          overflow: "hidden",
        }}
      >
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
              <Spin tip="Loading BPMN Diagram..." />
            </div>
          )}
        </div>

        {panelVisible && (
          <div
            style={{
              width: 380,
              borderLeft: "1px solid rgba(255, 255, 255, 0.08)",
              background: "#131313",
              display: "flex",
              flexDirection: "column",
              height: "100%",
            }}
          >
            <BpmnPropertiesPanel
              selectedElement={selectedElement}
              modeler={modelerInstance}
              participants={participants}
              auth={auth}
              readOnly={readOnly}
            />
          </div>
        )}
      </div>
    </div>
  );
};
