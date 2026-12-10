import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  WorkflowDefinition,
  WorkflowInstance,
} from "../src/domain/bpmn/types";
import { BpmnModelerView } from "../src/features/workflows/BpmnModelerView";
import { WorkflowInstanceViewer } from "../src/features/workflows/WorkflowInstanceViewer";

// Mock bpmn-js
const mockCanvas = {
  addMarker: vi.fn(),
  zoom: vi.fn(),
};

const mockOverlays = {
  add: vi.fn(),
  clear: vi.fn(),
};

const mockEventBus = {
  on: vi.fn(),
  off: vi.fn(),
};

const mockCommandStack = {
  canUndo: vi.fn().mockReturnValue(true),
  canRedo: vi.fn().mockReturnValue(true),
  undo: vi.fn(),
  redo: vi.fn(),
};

const mockViewerInstance = {
  importXML: vi.fn().mockResolvedValue({ warnings: [] }),
  get: vi.fn((name: string) => {
    if (name === "canvas") return mockCanvas;
    if (name === "overlays") return mockOverlays;
    return null;
  }),
  destroy: vi.fn(),
};

const mockModelerInstance = {
  importXML: vi.fn().mockResolvedValue({ warnings: [] }),
  saveXML: vi.fn().mockResolvedValue({ xml: "<bpmn:definitions id='def1' />" }),
  get: vi.fn((name: string) => {
    if (name === "canvas") return mockCanvas;
    if (name === "eventBus") return mockEventBus;
    if (name === "commandStack") return mockCommandStack;
    return null;
  }),
  destroy: vi.fn(),
};

vi.mock("bpmn-js/lib/NavigatedViewer", () => {
  return {
    default: vi.fn(function MockNavigatedViewer() {
      return mockViewerInstance;
    }),
  };
});

vi.mock("bpmn-js/lib/Modeler", () => {
  return {
    default: vi.fn(function MockModeler() {
      return mockModelerInstance;
    }),
  };
});

describe("WorkflowInstanceViewer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockInstance: WorkflowInstance = {
    id: "inst-001",
    definitionId: "def-001",
    status: "running",
    startedBy: "director-1",
    executionSummary: {
      completedElementIds: ["StartEvent_1", "UserTask_Draft"],
      activeElementIds: ["UserTask_Review"],
      waitingElementIds: ["Event_WaitSignal"],
      erroredElementIds: [],
      loopCounts: { UserTask_Draft: 2 },
    },
    errorDetail: null,
    startedAt: "2026-12-01T00:00:00Z",
    lockVersion: 1,
  };

  const mockDefinition: WorkflowDefinition = {
    id: "def-001",
    key: "avatar_pipeline_v1",
    name: "Avatar Production Pipeline",
    version: 2,
    status: "published",
    bpmnXml: "<bpmn:definitions />",
    createdBy: "usr-admin",
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  };

  it("renders instance header, status tag, definition metadata and imports XML", async () => {
    render(
      <WorkflowInstanceViewer
        instance={mockInstance}
        definition={mockDefinition}
      />,
    );

    expect(screen.getByText("RUNNING")).toBeInTheDocument();
    expect(screen.getByText("Avatar Production Pipeline")).toBeInTheDocument();
    expect(screen.getByText(/inst-001/)).toBeInTheDocument();

    await waitFor(() => {
      expect(mockViewerInstance.importXML).toHaveBeenCalledWith(
        mockDefinition.bpmnXml,
      );
    });

    // Verify canvas markers applied
    expect(mockCanvas.addMarker).toHaveBeenCalledWith(
      "StartEvent_1",
      "wf-node-completed",
    );
    expect(mockCanvas.addMarker).toHaveBeenCalledWith(
      "UserTask_Draft",
      "wf-node-completed",
    );
    expect(mockCanvas.addMarker).toHaveBeenCalledWith(
      "UserTask_Review",
      "wf-node-active",
    );
    expect(mockCanvas.addMarker).toHaveBeenCalledWith(
      "Event_WaitSignal",
      "wf-node-waiting",
    );

    // Loop count tag rendered in header
    expect(screen.getByText("UserTask_Draft: 2")).toBeInTheDocument();
  });

  it("displays error alert when instance has errorDetail and marks error node", async () => {
    const erroredInstance: WorkflowInstance = {
      ...mockInstance,
      status: "failed",
      executionSummary: {
        completedElementIds: ["StartEvent_1"],
        activeElementIds: [],
        waitingElementIds: [],
        erroredElementIds: ["ServiceTask_ExportFbx"],
        loopCounts: {},
      },
      errorDetail: {
        error: "ScriptExecutionError",
        message: "Blender subprocess returned exit code 1",
        traceback:
          "Traceback (most recent call last):\n  File 'export.py', line 42",
      },
    };

    render(
      <WorkflowInstanceViewer
        instance={erroredInstance}
        definition={mockDefinition}
      />,
    );

    expect(screen.getByText("FAILED")).toBeInTheDocument();
    expect(screen.getByText("Workflow Execution Error")).toBeInTheDocument();
    expect(
      screen.getByText(/Blender subprocess returned exit code 1/),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(mockCanvas.addMarker).toHaveBeenCalledWith(
        "ServiceTask_ExportFbx",
        "wf-node-errored",
      );
    });
  });

  it("handles cancel button and confirmation", async () => {
    const handleCancel = vi.fn().mockResolvedValue(undefined);

    render(
      <WorkflowInstanceViewer
        instance={mockInstance}
        definition={mockDefinition}
        onCancel={handleCancel}
      />,
    );

    const cancelBtn = screen.getByRole("button", { name: "Cancel" });
    fireEvent.click(cancelBtn);

    // Popconfirm opens
    const confirmBtn = screen.getByRole("button", { name: "Yes, Cancel" });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(handleCancel).toHaveBeenCalled();
    });
  });

  it("handles send signal button and modal submission", async () => {
    const handleSignal = vi.fn().mockResolvedValue(undefined);

    render(
      <WorkflowInstanceViewer
        instance={mockInstance}
        definition={mockDefinition}
        onSignal={handleSignal}
      />,
    );

    const signalBtn = screen.getByRole("button", { name: "Signal" });
    fireEvent.click(signalBtn);

    expect(screen.getByText("Signal Workflow Instance")).toBeInTheDocument();

    const signalNameInput = screen.getByPlaceholderText("e.g. review_approved");
    fireEvent.change(signalNameInput, {
      target: { value: "signoff_received" },
    });

    const emitBtn = screen.getByRole("button", { name: "OK" });
    fireEvent.click(emitBtn);

    await waitFor(() => {
      expect(handleSignal).toHaveBeenCalledWith("signoff_received", {});
    });
  });
});

describe("BpmnModelerView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockDef: WorkflowDefinition = {
    id: "def-002",
    key: "rigging_v1",
    name: "Rigging Workflow",
    version: 1,
    status: "draft",
    bpmnXml: "<bpmn:definitions id='rig1' />",
    createdBy: "usr-admin",
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  };

  it("renders modeler canvas, toolbar and calls onValidate", async () => {
    const handleValidate = vi.fn().mockResolvedValue({ valid: true });

    render(
      <BpmnModelerView xml={mockDef.bpmnXml} onValidate={handleValidate} />,
    );

    expect(
      screen.getByRole("button", { name: "Validate" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hide Properties" }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(mockModelerInstance.importXML).toHaveBeenCalledWith(
        mockDef.bpmnXml,
      );
    });

    const validateBtn = screen.getByRole("button", { name: /Validate/i });
    fireEvent.click(validateBtn);

    await waitFor(() => {
      expect(mockModelerInstance.saveXML).toHaveBeenCalled();
      expect(handleValidate).toHaveBeenCalledWith(
        "<bpmn:definitions id='def1' />",
      );
    });

    // Check valid alert appears
    expect(await screen.findByText("Workflow Valid")).toBeInTheDocument();
  });

  it("handles onSaveDraft and onPublish callbacks", async () => {
    const handleSave = vi.fn().mockResolvedValue(undefined);
    const handlePublish = vi.fn().mockResolvedValue(undefined);

    render(
      <BpmnModelerView
        xml={mockDef.bpmnXml}
        onSaveDraft={handleSave}
        onPublish={handlePublish}
      />,
    );

    // Save Draft
    const saveBtn = screen.getByRole("button", { name: /Save Draft/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(handleSave).toHaveBeenCalledWith("<bpmn:definitions id='def1' />");
    });

    // Publish
    const publishBtn = screen.getByRole("button", { name: /Publish/i });
    fireEvent.click(publishBtn);

    await waitFor(() => {
      expect(handlePublish).toHaveBeenCalledWith(
        "<bpmn:definitions id='def1' />",
      );
    });
  });
});
