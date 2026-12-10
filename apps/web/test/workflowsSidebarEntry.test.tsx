import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  WorkflowDefinition,
  WorkflowInstance,
} from "../src/domain/bpmn/types";
import * as workflowClient from "../src/domain/bpmn/workflowClient";
import type { AuthSessionContext } from "../src/domain/clients/clientTypes";
import { WORK_DOMAINS } from "../src/domain/workbenchLenses";
import { WorkflowsWorkspaceView } from "../src/features/workflows/WorkflowsWorkspaceView";
import { AppSidebar } from "../src/ui/AppSidebar";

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

describe("Workflows Sidebar Entry & WorkflowsWorkspaceView", () => {
  const mockAuth: AuthSessionContext = {
    role: "studio_admin",
    sub: "admin-1",
    actorId: "00000000-0000-4000-8000-000000000010",
    accessToken: "mock-token",
  };

  const mockDefinitions: WorkflowDefinition[] = [
    {
      id: "def-001",
      key: "ingest_pipeline",
      bpmnProcessId: "ingest_pipeline",
      version: 1,
      name: "Video Ingest Pipeline",
      description: "Automated video ingestion",
      bpmnXml: "<bpmn:definitions id='def1' />",
      status: "published",
      createdAt: "2026-03-01T10:00:00Z",
      updatedAt: "2026-03-01T10:00:00Z",
    },
    {
      id: "def-002",
      key: "review_flow",
      bpmnProcessId: "review_flow",
      version: 1,
      name: "Shot Review Flow",
      description: "Director review gate",
      bpmnXml: "<bpmn:definitions id='def2' />",
      status: "draft",
      createdAt: "2026-03-02T11:00:00Z",
      updatedAt: "2026-03-02T11:00:00Z",
    },
  ];

  const mockInstances: WorkflowInstance[] = [
    {
      id: "inst-001",
      definitionId: "def-001",
      status: "running",
      lockVersion: 1,
      startedBy: "admin-1",
      startedAt: "2026-03-03T12:00:00Z",
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(workflowClient, "listWorkflowDefinitions").mockResolvedValue(
      mockDefinitions,
    );
    vi.spyOn(workflowClient, "listWorkflowInstances").mockResolvedValue(
      mockInstances,
    );
    vi.spyOn(workflowClient, "createWorkflowDefinition").mockResolvedValue({
      id: "def-003",
      key: "new_process",
      bpmnProcessId: "new_process",
      version: 1,
      name: "New Process",
      bpmnXml: "<bpmn:definitions id='def3' />",
      status: "draft",
      createdAt: "2026-03-04T12:00:00Z",
      updatedAt: "2026-03-04T12:00:00Z",
    });
    const def0 = mockDefinitions[0];
    const def1 = mockDefinitions[1];
    if (!def0 || !def1) throw new Error("Mock definitions missing");

    vi.spyOn(workflowClient, "updateWorkflowDefinition").mockImplementation(
      async (input) => ({
        ...def1,
        ...(input.bpmnXml ? { bpmnXml: input.bpmnXml } : {}),
        ...(input.name ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
      }),
    );
    vi.spyOn(workflowClient, "publishWorkflowDefinition").mockResolvedValue({
      ...def1,
      status: "published",
    });
    vi.spyOn(workflowClient, "archiveWorkflowDefinition").mockResolvedValue({
      ...def0,
      status: "archived",
    });
    vi.spyOn(workflowClient, "startWorkflowInstance").mockResolvedValue({
      success: true,
      instance_id: "inst-002",
      status: "running",
    });
  });

  describe("AppSidebar Rail Order & Interactivity", () => {
    it("renders Ontology, Workflows, and Trash in that exact bottom-rail order", () => {
      const onOpenWorkflows = vi.fn();
      const onOpenTrash = vi.fn();

      const sidebarProps = {
        domains: WORK_DOMAINS,
        activeDomain: "asset_creation" as const,
        activePerspectiveId: "all",
        onSelectDomain: vi.fn(),
        perspectives: [],
        activePerspective: "all",
        onSelectPerspective: vi.fn(),
        trashCount: 5,
        trashActive: false,
        onOpenTrash,
        workflowsActive: false,
        onOpenWorkflows,
        role: "studio_admin",
        roleOptions: [
          { value: "studio_admin", shortLabel: "Admin", initial: "A" },
        ],
      };

      const { container } = render(<AppSidebar {...sidebarProps} />);

      // Verify Workflows button exists with aria-label
      const workflowsBtn = screen.getByRole("button", {
        name: "Open Workflows",
      });
      expect(workflowsBtn).toBeDefined();

      const trashBtn = screen.getByRole("button", { name: "Open Trash" });
      expect(trashBtn).toBeDefined();

      const ontologyBtn = screen.getByRole("button", { name: "Ontology" });
      expect(ontologyBtn).toBeDefined();

      // Check their relative order in the DOM
      const railButtons = Array.from(
        container.querySelectorAll(".realm-rail-btn"),
      );
      const ontologyIndex = railButtons.findIndex((btn) =>
        btn.getAttribute("aria-label")?.includes("Ontology"),
      );
      const workflowsIndex = railButtons.findIndex(
        (btn) => btn.getAttribute("aria-label") === "Open Workflows",
      );
      const trashIndex = railButtons.findIndex((btn) =>
        btn.getAttribute("aria-label")?.includes("Open Trash"),
      );

      expect(ontologyIndex).toBeGreaterThan(-1);
      expect(workflowsIndex).toBeGreaterThan(ontologyIndex);
      expect(trashIndex).toBeGreaterThan(workflowsIndex);

      // Click workflows button
      fireEvent.click(workflowsBtn);
      expect(onOpenWorkflows).toHaveBeenCalledTimes(1);
    });

    it("highlights Workflows button when workflowsActive is true and unhighlights Ontology", () => {
      const sidebarProps = {
        domains: WORK_DOMAINS,
        activeDomain: "ontology" as const,
        activePerspectiveId: "all",
        onSelectDomain: vi.fn(),
        perspectives: [],
        activePerspective: "all",
        onSelectPerspective: vi.fn(),
        onOpenWorkflows: vi.fn(),
        workflowsActive: true,
        role: "studio_admin",
        roleOptions: [
          { value: "studio_admin", shortLabel: "Admin", initial: "A" },
        ],
      };

      render(<AppSidebar {...sidebarProps} />);

      const workflowsBtn = screen.getByRole("button", {
        name: "Open Workflows",
      });
      expect(workflowsBtn.className).toContain("realm-rail-btn--active");

      const ontologyBtn = screen.getByRole("button", { name: "Ontology" });
      expect(ontologyBtn.className).not.toContain("realm-rail-btn--active");
    });
  });

  describe("WorkflowsWorkspaceView Container", () => {
    it("renders header, loads definitions, and displays table entries", async () => {
      const onBack = vi.fn();

      render(
        <WorkflowsWorkspaceView
          auth={mockAuth}
          participants={[]}
          onBack={onBack}
        />,
      );

      expect(screen.getByText("Workflows")).toBeDefined();
      expect(screen.getByTestId("workflows-back-btn")).toBeDefined();

      await waitFor(() => {
        expect(workflowClient.listWorkflowDefinitions).toHaveBeenCalledWith(
          mockAuth,
        );
      });

      expect(screen.getByText("Video Ingest Pipeline")).toBeDefined();
      expect(screen.getByText("Shot Review Flow")).toBeDefined();

      // Click back button
      fireEvent.click(screen.getByTestId("workflows-back-btn"));
      expect(onBack).toHaveBeenCalledTimes(1);
    });

    it("switches to Instances tab and loads instance entries", async () => {
      render(
        <WorkflowsWorkspaceView
          auth={mockAuth}
          participants={[]}
          onBack={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText("Video Ingest Pipeline")).toBeDefined();
      });

      // Switch to Instances tab
      const instancesTab = screen.getByText(/Instances/);
      fireEvent.click(instancesTab);

      await waitFor(() => {
        expect(workflowClient.listWorkflowInstances).toHaveBeenCalledWith(
          mockAuth,
        );
      });

      expect(screen.getByText("inst-001...")).toBeDefined();
    });

    it("opens Modeler view when clicking Modeler action button", async () => {
      render(
        <WorkflowsWorkspaceView
          auth={mockAuth}
          participants={[]}
          onBack={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText("Video Ingest Pipeline")).toBeDefined();
      });

      const modelerButtons = screen.getAllByRole("button", {
        name: /Modeler/,
      });
      expect(modelerButtons.length).toBeGreaterThan(0);
      const firstBtn = modelerButtons[0];
      expect(firstBtn).toBeDefined();
      if (!firstBtn) throw new Error("Modeler button not found");
      fireEvent.click(firstBtn);

      // Should be in modeler view
      await waitFor(() => {
        expect(screen.getByText("Back to Workflows")).toBeDefined();
        expect(screen.getByText(/Edit: Video Ingest Pipeline/)).toBeDefined();
      });

      // Back to workflows
      fireEvent.click(screen.getByText("Back to Workflows"));
      await waitFor(() => {
        expect(screen.getByText("Workflows")).toBeDefined();
      });
    });

    it("handles definition creation flow and opens Modeler for the new workflow", async () => {
      render(
        <WorkflowsWorkspaceView
          auth={mockAuth}
          participants={[]}
          onBack={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId("new-workflow-btn")).toBeDefined();
      });

      // Click New Workflow
      fireEvent.click(screen.getByTestId("new-workflow-btn"));

      expect(screen.getByText("Create New Workflow")).toBeDefined();
      const processKeyInput = screen.getByPlaceholderText(
        "e.g. video_ingest_pipeline",
      );
      const nameInput = screen.getByPlaceholderText(
        "e.g. Video Ingest Pipeline",
      );

      fireEvent.change(processKeyInput, { target: { value: "new_process" } });
      fireEvent.change(nameInput, { target: { value: "New Process" } });

      const createBtn = screen.getByRole("button", {
        name: "Create & Open Modeler",
      });
      fireEvent.click(createBtn);

      await waitFor(() => {
        expect(workflowClient.createWorkflowDefinition).toHaveBeenCalled();
      });

      await waitFor(() => {
        expect(screen.getByText("Back to Workflows")).toBeDefined();
        expect(screen.getByText(/Edit: New Process/)).toBeDefined();
      });
    });

    it("renders enabled Save Draft and Publish for draft definition, and clicking Save Draft calls updateWorkflowDefinition", async () => {
      render(
        <WorkflowsWorkspaceView
          auth={mockAuth}
          participants={[]}
          onBack={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText("Shot Review Flow")).toBeDefined();
      });

      const modelerButtons = screen.getAllByRole("button", {
        name: /Modeler/,
      });
      const draftModelerBtn = modelerButtons[1];
      expect(draftModelerBtn).toBeDefined();
      if (!draftModelerBtn) throw new Error("Draft Modeler button not found");
      fireEvent.click(draftModelerBtn);

      await waitFor(() => {
        expect(screen.getByText("Back to Workflows")).toBeDefined();
        expect(screen.getByText(/Edit: Shot Review Flow/)).toBeDefined();
      });

      const saveDraftBtn = screen.getByRole("button", { name: "Save Draft" });
      const publishBtn = screen.getByRole("button", { name: "Publish" });
      expect(saveDraftBtn).toBeDefined();
      expect(publishBtn).toBeDefined();
      expect(saveDraftBtn).toBeEnabled();
      expect(publishBtn).toBeEnabled();

      fireEvent.click(saveDraftBtn);

      await waitFor(() => {
        expect(workflowClient.updateWorkflowDefinition).toHaveBeenCalledWith(
          {
            id: "def-002",
            bpmnXml: "<bpmn:definitions id='def1' />",
          },
          mockAuth,
        );
      });
    });

    it("calls updateWorkflowDefinition first and then publishWorkflowDefinition when clicking Publish", async () => {
      const callOrder: string[] = [];
      vi.spyOn(workflowClient, "updateWorkflowDefinition").mockImplementation(
        async () => {
          callOrder.push("update");
          const def = mockDefinitions[1];
          if (!def) throw new Error("Mock definition def-002 missing");
          return def;
        },
      );
      vi.spyOn(workflowClient, "publishWorkflowDefinition").mockImplementation(
        async () => {
          callOrder.push("publish");
          const def = mockDefinitions[1];
          if (!def) throw new Error("Mock definition def-002 missing");
          return { ...def, status: "published" };
        },
      );

      render(
        <WorkflowsWorkspaceView
          auth={mockAuth}
          participants={[]}
          onBack={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText("Shot Review Flow")).toBeDefined();
      });

      const modelerButtons = screen.getAllByRole("button", {
        name: /Modeler/,
      });
      const draftModelerBtn = modelerButtons[1];
      expect(draftModelerBtn).toBeDefined();
      if (!draftModelerBtn) throw new Error("Draft Modeler button not found");
      fireEvent.click(draftModelerBtn);

      await waitFor(() => {
        expect(screen.getByText(/Edit: Shot Review Flow/)).toBeDefined();
      });

      const publishBtn = screen.getByRole("button", { name: "Publish" });
      fireEvent.click(publishBtn);

      await waitFor(() => {
        expect(workflowClient.updateWorkflowDefinition).toHaveBeenCalledWith(
          {
            id: "def-002",
            bpmnXml: "<bpmn:definitions id='def1' />",
          },
          mockAuth,
        );
        expect(workflowClient.publishWorkflowDefinition).toHaveBeenCalledWith(
          "def-002",
          mockAuth,
        );
      });

      expect(callOrder).toEqual(["update", "publish"]);
    });

    it("passes readOnly to Modeler for published definition, disabling Save Draft and Publish buttons", async () => {
      render(
        <WorkflowsWorkspaceView
          auth={mockAuth}
          participants={[]}
          onBack={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText("Video Ingest Pipeline")).toBeDefined();
      });

      const modelerButtons = screen.getAllByRole("button", {
        name: /Modeler/,
      });
      const publishedModelerBtn = modelerButtons[0];
      expect(publishedModelerBtn).toBeDefined();
      if (!publishedModelerBtn)
        throw new Error("Published Modeler button not found");
      fireEvent.click(publishedModelerBtn);

      await waitFor(() => {
        expect(screen.getByText("Back to Workflows")).toBeDefined();
        expect(screen.getByText(/Edit: Video Ingest Pipeline/)).toBeDefined();
      });

      const saveDraftBtn = screen.getByRole("button", { name: "Save Draft" });
      const publishBtn = screen.getByRole("button", { name: "Publish" });
      expect(saveDraftBtn).toBeDefined();
      expect(publishBtn).toBeDefined();
      expect(saveDraftBtn).toBeDisabled();
      expect(publishBtn).toBeDisabled();
    });
  });
});
