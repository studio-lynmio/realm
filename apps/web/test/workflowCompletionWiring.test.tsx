import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { App as AntdApp } from "antd";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkflowTaskBinding } from "../src/domain/bpmn/types";
import * as workflowClient from "../src/domain/bpmn/workflowClient";
import { DEFAULT_WORK_CALENDAR_CONFIG } from "../src/domain/calendarProjection";
import { type AuthSessionContext, MockRealmClient } from "../src/domain/client";
import type { Task } from "../src/domain/types";
import { EntityDetailView } from "../src/features/entity-detail/EntityDetailView";
import { useEntityDetailActions } from "../src/features/entity-detail/useEntityDetailActions";
import { WorkbenchContent } from "../src/features/workbench/WorkbenchContent";

describe("WorkflowTaskCompletionDrawer Wiring", () => {
  const mockAuth: AuthSessionContext = {
    role: "studio_artist",
    sub: "artist-1",
    actorId: "actor-001",
    accessToken: null,
  };

  const mockTask: Task = {
    id: "tsk-001",
    entityKind: "task",
    code: "TSK-001",
    name: "Model Avatar High-Poly",
    status: "in_progress",
    priority: "high",
    assigneeId: "actor-001",
    createdBy: "actor-001",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    contextId: null,
    description: "Test task description",
    hasTaskFunctionalClass: "https://lynmio.com/ontology/modeling",
    hasTaskType: "https://lynmio.com/ontology/user_task",
    hasServiceTaskImplementation: null,
    startAt: null,
    deferUntil: null,
    plannedAt: null,
    dueAt: null,
    completedAt: null,
    estimatedHours: null,
    actualHours: null,
    frameRange: null,
    sortOrder: 0,
    isSkipable: false,
    suspendUntil: null,
    faultName: null,
    faultData: null,
    outputData: null,
    customData: {},
    deletedAt: null,
  };

  const mockActiveBinding: WorkflowTaskBinding = {
    id: "bind-001",
    instanceId: "inst-001",
    bpmnElementId: "UserTask_ModelMesh",
    realmTaskId: "tsk-001",
    spiffTaskId: "spiff-tsk-001",
    formSchema: {
      type: "object",
      properties: {
        notes: {
          type: "string",
          title: "Reviewer Notes",
        },
      },
    },
    bindingStatus: "active",
  };

  const mockCompletedBinding: WorkflowTaskBinding = {
    ...mockActiveBinding,
    id: "bind-002",
    bindingStatus: "completed",
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("WorkbenchContent", () => {
    function renderWorkbenchContent(
      props?: Partial<React.ComponentProps<typeof WorkbenchContent>>,
    ) {
      const client = new MockRealmClient();
      const onExecuteTaskOperation = vi.fn().mockResolvedValue(undefined);

      const defaultProps: React.ComponentProps<typeof WorkbenchContent> = {
        client,
        spinning: false,
        activeKind: "task",
        viewMode: "outliner",
        auth: mockAuth,
        selectedContextId: null,
        selectedDocId: null,
        onSelectDocId: () => {},
        groupBy: "none",
        subtasksDisplayMode: "collapsed",
        dimUnavailable: false,
        showDescriptions: false,
        focusedTaskId: null,
        showClosed: false,
        actionsColumnConfig: {
          includeHumanTaskOps: true,
          includeAssignmentOps: true,
          includeSourceOps: true,
          hideWhenColumnVisible: false,
          ownerOpsScope: "auto" as const,
          displayStyle: "split" as const,
        },
        boardRevision: 1,
        taskTreeGroups: [
          {
            key: "grp-1",
            label: "All Tasks",
            nodes: [
              {
                task: mockTask,
                depth: 0,
                totalDescendants: 0,
                doneDescendants: 0,
              },
            ],
          },
        ],
        allTaskEntities: [mockTask],
        relationships: [],
        composerFields: [],
        onChangeComposerFields: () => {},
        selectedTaskIds: new Set(),
        onToggleSelectTask: () => {},
        onSelectEntityId: () => {},
        onFocusTask: () => {},
        onCopyLink: () => {},
        onCopyMarkdownLink: () => {},
        onCopyCode: () => {},
        onOpenInNewTab: () => {},
        onOpenInDrawer: () => {},
        onToggleArchive: () => {},
        onDeleteTask: () => {},
        onRenameTask: () => {},
        onUpdateDescription: () => {},
        onCreateSubtask: async () => {},
        onCreateTaskInGroup: async () => {},
        onTransitionStatus: () => {},
        onChangePriority: () => {},
        onUpdateSchedule: () => {},
        onMoveTask: () => {},
        onExecuteTaskOperation,
        externalLinkRules: [],
        onSaveExternalLinkRules: () => {},
        onSaveTaskExternalLinks: async () => {},
        gridRows: [],
        onCellUpdate: () => {},
        calendarItems: [],
        calendarRevision: 1,
        workCalendarConfig: DEFAULT_WORK_CALENDAR_CONFIG,
        onAddOverride: () => {},
        onRemoveOverride: () => {},
        onSelectCalendarItem: () => {},
        onRescheduleCalendarItem: async () => {},
        contextTreeNodes: [],
        taskCountsByContextId: new Map(),
        onOpenContextTasks: () => {},
        onAddSubContext: () => {},
        onRenameContext: () => {},
        onTransitionContextStatus: () => {},
        onMoveContext: () => {},
        onSaveContextExternalLinks: async () => {},
        kanbanColumns: [],
        kanbanCards: [],
        onMoveCard: () => {},
        ...props,
      };

      const rendered = render(
        <AntdApp>
          <WorkbenchContent {...defaultProps} />
        </AntdApp>,
      );

      return { ...rendered, onExecuteTaskOperation, client };
    }

    it("intercepts complete when active binding exists, opens WorkflowTaskCompletionDrawer, and submits with outputData", async () => {
      vi.spyOn(
        workflowClient,
        "getWorkflowTaskBindingByRealmTaskId",
      ).mockResolvedValue(mockActiveBinding);

      const { onExecuteTaskOperation } = renderWorkbenchContent();

      const completeBtn = await screen.findByRole("button", {
        name: "Complete",
      });
      fireEvent.click(completeBtn);

      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: "Complete Task" }),
        ).toBeInTheDocument();
        expect(screen.getByText("UserTask_ModelMesh")).toBeInTheDocument();
      });

      // Submit the drawer form
      const drawerSubmitBtn = screen.getByRole("button", {
        name: "Complete Task",
      });
      fireEvent.click(drawerSubmitBtn);

      await waitFor(() => {
        expect(onExecuteTaskOperation).toHaveBeenCalledWith("tsk-001", {
          operation: "complete",
          outputData: expect.any(Object),
        });
      });
    });

    it("directly calls onExecuteTaskOperation and bypasses drawer when binding is non-active or null", async () => {
      vi.spyOn(
        workflowClient,
        "getWorkflowTaskBindingByRealmTaskId",
      ).mockResolvedValue(mockCompletedBinding);

      const { onExecuteTaskOperation } = renderWorkbenchContent();

      const completeBtn = await screen.findByRole("button", {
        name: "Complete",
      });
      fireEvent.click(completeBtn);

      await waitFor(() => {
        expect(onExecuteTaskOperation).toHaveBeenCalledWith("tsk-001", {
          operation: "complete",
        });
      });

      expect(
        screen.queryByRole("button", { name: "Complete Task" }),
      ).toBeNull();
    });

    it("gracefully degrades to direct complete when getWorkflowTaskBindingByRealmTaskId throws", async () => {
      vi.spyOn(
        workflowClient,
        "getWorkflowTaskBindingByRealmTaskId",
      ).mockRejectedValue(new Error("Network / mock client error"));

      const { onExecuteTaskOperation } = renderWorkbenchContent();

      const completeBtn = await screen.findByRole("button", {
        name: "Complete",
      });
      fireEvent.click(completeBtn);

      await waitFor(() => {
        expect(onExecuteTaskOperation).toHaveBeenCalledWith("tsk-001", {
          operation: "complete",
        });
      });

      expect(
        screen.queryByRole("button", { name: "Complete Task" }),
      ).toBeNull();
    });
  });

  describe("useEntityDetailActions", () => {
    it("intercepts complete when task has active binding, sets workflowCompleteState, and executes with outputData without double toast", async () => {
      vi.spyOn(
        workflowClient,
        "getWorkflowTaskBindingByRealmTaskId",
      ).mockResolvedValue(mockActiveBinding);
      const client = new MockRealmClient();
      const executeSpy = vi
        .spyOn(client, "executeTaskOperation")
        .mockResolvedValue(mockTask);
      const runEntityUpdate = vi.fn().mockImplementation((fn) => fn());
      const setErrorMsg = vi.fn();
      const message = { success: vi.fn(), error: vi.fn() };

      const { result } = renderHook(() =>
        useEntityDetailActions({
          entityId: mockTask.id,
          auth: mockAuth,
          client,
          relationships: [],
          allTasks: [mockTask],
          runEntityUpdate,
          setErrorMsg,
          message,
        }),
      );

      expect(result.current.workflowCompleteState).toBeNull();

      // Trigger complete action
      await act(async () => {
        await result.current.handleTaskAction(mockTask, "complete");
      });

      // Should intercept and set workflowCompleteState, NOT calling executeTaskOperation yet
      expect(result.current.workflowCompleteState).toEqual({
        task: mockTask,
        binding: mockActiveBinding,
      });
      expect(executeSpy).not.toHaveBeenCalled();

      // Submit workflow completion form
      await act(async () => {
        await result.current.handleWorkflowCompleteSubmit({
          reviewer_notes: "LGTM",
        });
      });

      // Should call executeTaskOperation with outputData
      expect(executeSpy).toHaveBeenCalledWith(
        mockTask.id,
        {
          operation: "complete",
          outputData: { reviewer_notes: "LGTM" },
        },
        mockAuth,
      );

      // Crucially: MUST NOT call message.success (avoids double toast, drawer handles it)
      expect(message.success).not.toHaveBeenCalled();
    });

    it("rethrows error in handleWorkflowCompleteSubmit and calls setErrorMsg without calling message.success", async () => {
      vi.spyOn(
        workflowClient,
        "getWorkflowTaskBindingByRealmTaskId",
      ).mockResolvedValue(mockActiveBinding);
      const client = new MockRealmClient();
      vi.spyOn(client, "executeTaskOperation").mockRejectedValue(
        new Error("DB deadlock"),
      );
      const runEntityUpdate = vi.fn().mockImplementation((fn) => fn());
      const setErrorMsg = vi.fn();
      const message = { success: vi.fn(), error: vi.fn() };

      const { result } = renderHook(() =>
        useEntityDetailActions({
          entityId: mockTask.id,
          auth: mockAuth,
          client,
          relationships: [],
          allTasks: [mockTask],
          runEntityUpdate,
          setErrorMsg,
          message,
        }),
      );

      await act(async () => {
        await result.current.handleTaskAction(mockTask, "complete");
      });

      // Submitting should throw error so WorkflowTaskCompletionDrawer catches it
      await expect(
        result.current.handleWorkflowCompleteSubmit({ reviewer_notes: "fail" }),
      ).rejects.toThrow("DB deadlock");

      expect(setErrorMsg).toHaveBeenCalledWith("DB deadlock");
      expect(message.success).not.toHaveBeenCalled();
    });

    it("directly completes task and bypasses drawer when binding is non-active or null", async () => {
      vi.spyOn(
        workflowClient,
        "getWorkflowTaskBindingByRealmTaskId",
      ).mockResolvedValue(mockCompletedBinding);
      const client = new MockRealmClient();
      const executeSpy = vi
        .spyOn(client, "executeTaskOperation")
        .mockResolvedValue(mockTask);
      const runEntityUpdate = vi.fn().mockImplementation((fn) => fn());
      const setErrorMsg = vi.fn();
      const message = { success: vi.fn(), error: vi.fn() };

      const { result } = renderHook(() =>
        useEntityDetailActions({
          entityId: mockTask.id,
          auth: mockAuth,
          client,
          relationships: [],
          allTasks: [mockTask],
          runEntityUpdate,
          setErrorMsg,
          message,
        }),
      );

      await act(async () => {
        await result.current.handleTaskAction(mockTask, "complete");
      });

      expect(result.current.workflowCompleteState).toBeNull();
      expect(executeSpy).toHaveBeenCalledWith(
        mockTask.id,
        { operation: "complete" },
        mockAuth,
      );
      expect(message.success).toHaveBeenCalledWith("Task Complete executed");
    });

    it("gracefully degrades to direct complete when getWorkflowTaskBindingByRealmTaskId throws", async () => {
      vi.spyOn(
        workflowClient,
        "getWorkflowTaskBindingByRealmTaskId",
      ).mockRejectedValue(new Error("500 Internal Error"));
      const client = new MockRealmClient();
      const executeSpy = vi
        .spyOn(client, "executeTaskOperation")
        .mockResolvedValue(mockTask);
      const runEntityUpdate = vi.fn().mockImplementation((fn) => fn());
      const setErrorMsg = vi.fn();
      const message = { success: vi.fn(), error: vi.fn() };

      const { result } = renderHook(() =>
        useEntityDetailActions({
          entityId: mockTask.id,
          auth: mockAuth,
          client,
          relationships: [],
          allTasks: [mockTask],
          runEntityUpdate,
          setErrorMsg,
          message,
        }),
      );

      await act(async () => {
        await result.current.handleTaskAction(mockTask, "complete");
      });

      expect(result.current.workflowCompleteState).toBeNull();
      expect(executeSpy).toHaveBeenCalledWith(
        mockTask.id,
        { operation: "complete" },
        mockAuth,
      );
      expect(message.success).toHaveBeenCalledWith("Task Complete executed");
    });
  });

  describe("EntityDetailView Integration", () => {
    it("opens WorkflowTaskCompletionDrawer when completing task with active binding", async () => {
      vi.spyOn(
        workflowClient,
        "getWorkflowTaskBindingByRealmTaskId",
      ).mockResolvedValue(mockActiveBinding);
      const client = new MockRealmClient();
      const qc = new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      });

      render(
        <QueryClientProvider client={qc}>
          <AntdApp>
            <EntityDetailView
              entity={mockTask}
              client={client}
              auth={mockAuth}
              allTasks={[mockTask]}
              onClose={() => {}}
              onUpdated={() => {}}
            />
          </AntdApp>
        </QueryClientProvider>,
      );

      const statusTriggerBtn = await screen.findByRole("button", {
        name: "Task status actions",
      });
      fireEvent.click(statusTriggerBtn);

      const completeBtn = await screen.findByRole("button", {
        name: /Complete/i,
      });
      fireEvent.click(completeBtn);

      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: "Complete Task" }),
        ).toBeInTheDocument();
        expect(screen.getByText("UserTask_ModelMesh")).toBeInTheDocument();
      });
    });
  });
});
