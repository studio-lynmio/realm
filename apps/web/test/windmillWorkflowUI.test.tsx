import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import type {
  WorkflowAsyncJob,
  WorkflowConnectorCatalog,
  WorkflowInstance,
} from "../src/domain/bpmn/types";
import {
  type BpmnElementLike,
  BpmnPropertiesPanel,
} from "../src/features/workflows/BpmnPropertiesPanel";
import { WorkflowInstanceViewer } from "../src/features/workflows/WorkflowInstanceViewer";

vi.mock("bpmn-js/lib/NavigatedViewer", () => {
  return {
    default: vi.fn(function MockNavigatedViewer() {
      return {
        importXML: vi.fn().mockResolvedValue({ warnings: [] }),
        get: vi.fn(() => ({
          addMarker: vi.fn(),
          zoom: vi.fn(),
        })),
        destroy: vi.fn(),
      };
    }),
  };
});

function createMockModeler() {
  const updateProperties = vi.fn();
  const updateModdleProperties = vi.fn();
  const create = vi.fn((type: string, attrs: Record<string, unknown>) => ({
    $type: type,
    ...attrs,
  }));
  return {
    get: vi.fn((service: string) => {
      if (service === "modeling") return { updateProperties, updateModdleProperties };
      if (service === "moddle") return { create };
      return null;
    }),
    modeling: { updateProperties, updateModdleProperties },
    moddle: { create },
  };
}

describe("Phase 5 Wave 3 Workflow Connector & Job UI", () => {
  const sampleCatalog: WorkflowConnectorCatalog = {
    provider: "windmill",
    degraded: false,
    connectors: [
      {
        actionKey: "dcc.inspect_avatar_mesh",
        scriptPath: "f/connectors/dcc/inspect_avatar_mesh",
        summary: "Inspect Avatar Mesh",
        description: "Validates watertightness and topology",
        workerTag: "default",
        dispatchMode: "async",
        inputSchema: {
          type: "object",
          required: ["asset_uri"],
          properties: {
            asset_uri: { type: "string", title: "Asset URI" },
            tolerance_mm: { type: "number", title: "Tolerance (mm)" },
          },
        },
      },
    ],
  };

  it("renders connector Form Mode from inputSchema, serializes to PayloadTemplate, and toggles Raw JSON Mode", () => {
    const mockModeler = createMockModeler();
    const element: BpmnElementLike = {
      id: "Service_AutoInspectMesh",
      type: "bpmn:ServiceTask",
      businessObject: {
        id: "Service_AutoInspectMesh",
        name: "Auto Inspect Mesh",
        actionKey: "dcc.inspect_avatar_mesh",
        extensionElements: {
          values: [
            {
              $type: "lynmio:PayloadTemplate",
              body: JSON.stringify({ asset_uri: "p4://depot/avatar.fbx" }),
            },
          ],
        },
      },
    };

    render(
      <BpmnPropertiesPanel
        selectedElement={element}
        modeler={mockModeler}
        connectorCatalog={sampleCatalog}
      />,
    );

    const uriInput = screen.getByLabelText("Asset URI") as HTMLInputElement;
    expect(uriInput.value).toBe("p4://depot/avatar.fbx");

    // Edit via Form Mode -> serializes JSON into lynmio:PayloadTemplate
    const tolInput = screen.getByLabelText("Tolerance (mm)");
    fireEvent.change(tolInput, { target: { value: "5.5" } });

    expect(mockModeler.modeling.updateModdleProperties).toHaveBeenCalled();
    const lastCreateCall =
      mockModeler.moddle.create.mock.calls[
        mockModeler.moddle.create.mock.calls.length - 1
      ];
    expect(lastCreateCall?.[0]).toBe("lynmio:PayloadTemplate");
    expect(JSON.parse(String(lastCreateCall?.[1]?.body))).toEqual({
      asset_uri: "p4://depot/avatar.fbx",
      tolerance_mm: 5.5,
    });

    // Switch to Raw JSON Mode
    fireEvent.click(screen.getByText("Raw JSON"));
    expect(
      screen.getByDisplayValue(/p4:\/\/depot\/avatar\.fbx/),
    ).toBeInTheDocument();
  });

  it("renders custom actionKey fallback input when catalog is degraded", () => {
    const mockModeler = createMockModeler();
    const degradedCatalog: WorkflowConnectorCatalog = {
      provider: "local",
      degraded: true,
      connectors: sampleCatalog.connectors,
    };
    const element: BpmnElementLike = {
      id: "Service_Custom",
      type: "bpmn:ServiceTask",
      businessObject: {
        id: "Service_Custom",
        actionKey: "custom.unlisted_job",
      },
    };

    render(
      <BpmnPropertiesPanel
        selectedElement={element}
        modeler={mockModeler}
        connectorCatalog={degradedCatalog}
      />,
    );

    const customInput = screen.getByDisplayValue("custom.unlisted_job");
    expect(customInput).toBeInTheDocument();
  });

  it("renders async jobs status badges, attempts, errors, and Windmill log link in WorkflowInstanceViewer", async () => {
    const instance: WorkflowInstance = {
      id: "11111111-1111-4111-8111-111111111101",
      definitionId: "22222222-2222-4222-8222-222222222202",
      status: "running",
      startedBy: "dev:studio_director",
      startedAt: "2026-12-15T00:00:00Z",
      lockVersion: 1,
    };

    const jobs: WorkflowAsyncJob[] = [
      {
        id: "job-1",
        instanceId: instance.id,
        spiffTaskId: "spiff-1",
        bpmnElementId: "Service_AutoInspectMesh",
        hasServiceTaskImplementation: "external_worker",
        actionKey: "dcc.inspect_avatar_mesh",
        dispatchMode: "async",
        status: "dispatched",
        attempts: 1,
        maxAttempts: 3,
        externalProvider: "windmill",
        externalRunId: "wm-run-123",
        externalLogsUrl: "https://windmill.studio.local/run/wm-run-123?workspace=admins",
        lastError: null,
        createdAt: "2026-12-15T00:00:01Z",
      },
      {
        id: "job-2",
        instanceId: instance.id,
        spiffTaskId: "spiff-2",
        bpmnElementId: "Service_Notify",
        hasServiceTaskImplementation: "send_event",
        actionKey: "notify.pipeline_alert",
        dispatchMode: "async",
        status: "failed",
        attempts: 3,
        maxAttempts: 3,
        lastError: "Webhook 502",
        createdAt: "2026-12-15T00:00:02Z",
      },
    ];

    render(
      <WorkflowInstanceViewer
        instance={instance}
        bpmnXml="<bpmn:definitions />"
        asyncJobs={jobs}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Service Task Jobs (2)")).toBeInTheDocument();
    });
    expect(screen.getByText("Service_AutoInspectMesh")).toBeInTheDocument();
    expect(screen.getByText("dispatched")).toBeInTheDocument();
    expect(screen.getByText("1/3")).toBeInTheDocument();
    expect(screen.getByText("Webhook 502")).toBeInTheDocument();

    const logLink = screen.getByText("Open Windmill Logs") as HTMLAnchorElement;
    expect(logLink.href).toBe(
      "https://windmill.studio.local/run/wm-run-123?workspace=admins",
    );
    expect(logLink.target).toBe("_blank");
    expect(logLink.rel).toContain("noopener");
  });
});
