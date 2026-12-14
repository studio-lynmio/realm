import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { App as AntdApp } from "antd";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSessionContext, RealmDataClient } from "../src/domain/client";
import type {
  Context,
  RealmEntity,
  Relationship,
  Task,
} from "../src/domain/types";
import {
  type UndoContextValue,
  UndoProvider,
  useUndo,
} from "../src/features/undo/UndoContext";
import { useWorkbenchActions } from "../src/features/workbench/useWorkbenchActions";
import { ActionToastHost } from "../src/ui/ActionToastHost";

const mockAuth: AuthSessionContext = {
  role: "studio_artist",
  sub: "artist-1",
  actorId: "00000000-0000-4000-8000-000000000030",
  accessToken: null,
};

function createTestTask(
  partial: Partial<Task> & Pick<Task, "id" | "code" | "name">,
): Task {
  const base: Task = {
    id: partial.id,
    entityKind: "task",
    hasTaskFunctionalClass: "https://lynmio.com/ontology/animation",
    hasTaskType: "https://lynmio.com/ontology/abstract_task",
    hasServiceTaskImplementation: null,
    code: partial.code,
    name: partial.name,
    description: "",
    status: "ready",
    priority: "medium",
    assigneeId: null,
    contextId: null,
    startAt: null,
    deferUntil: null,
    plannedAt: null,
    dueAt: null,
    completedAt: null,
    estimatedHours: null,
    actualHours: null,
    frameRange: null,
    sortOrder: 1000,
    isSkipable: false,
    suspendUntil: null,
    outputData: null,
    faultName: null,
    faultData: null,
    customData: {},
    createdBy: "test",
    archivedAt: null,
    deletedAt: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
  return Object.assign(base, partial);
}

const parentTask = createTestTask({
  id: "task-1",
  code: "TSK-001",
  name: "Parent Task",
  contextId: "ctx-old",
  description: "Task description",
  notes: "Task notes",
  externalLinks: [
    { id: "link-1", label: "Spec", url: "https://example.com/spec" },
  ],
});

const childTask = createTestTask({
  id: "task-child",
  code: "TSK-002",
  name: "Child Subtask",
  contextId: "ctx-old",
  sortOrder: 10,
});

const relationships: readonly Relationship[] = [
  {
    id: "rel-1",
    sourceId: "task-child",
    targetId: "task-1",
    relationshipType: "PART_OF",
    metadata: {},
    createdBy: "test",
    createdAt: "2026-01-01T00:00:00Z",
  },
];

const entityById = new Map<string, RealmEntity>([
  [parentTask.id, parentTask],
  [childTask.id, childTask],
]);

interface TestHarnessHandle {
  actions: ReturnType<typeof useWorkbenchActions>;
  undo: UndoContextValue;
}

function TestConsumer({
  onReady,
  actionsParams,
}: {
  onReady: (handle: TestHarnessHandle) => void;
  actionsParams: Parameters<typeof useWorkbenchActions>[0];
}) {
  const actions = useWorkbenchActions(actionsParams);
  const undo = useUndo();

  useEffect(() => {
    onReady({ actions, undo });
  }, [actions, undo, onReady]);

  return <ActionToastHost toasts={undo.toasts} onDismiss={undo.dismissToast} />;
}

describe("Convert Task to Context with Compound Undo / Redo", () => {
  let queryClient: QueryClient;
  let client: RealmDataClient;
  let selectContextMock: ReturnType<
    typeof vi.fn<(contextId: string | null) => void>
  >;
  let setSelectedEntityIdMock: ReturnType<
    typeof vi.fn<(id: string | null) => void>
  >;
  let setErrorMsgMock: ReturnType<typeof vi.fn<(msg: string | null) => void>>;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    client = {
      createContext: vi.fn().mockImplementation((input) =>
        Promise.resolve({
          id: "ctx-new",
          entityKind: "context",
          code: input.code,
          name: input.name,
          contextType: input.contextType,
          parentContextId: input.parentContextId,
        } as Context),
      ),
      updateEntity: vi.fn().mockResolvedValue(true),
      setEntityNotes: vi.fn().mockResolvedValue(true),
      setEntityExternalLinks: vi.fn().mockResolvedValue(true),
      moveTask: vi.fn().mockResolvedValue(true),
      deleteEntity: vi.fn().mockResolvedValue(true),
      restoreEntity: vi.fn().mockResolvedValue(true),
    } as unknown as RealmDataClient;

    selectContextMock = vi.fn<(contextId: string | null) => void>();
    setSelectedEntityIdMock = vi.fn<(id: string | null) => void>();
    setErrorMsgMock = vi.fn<(msg: string | null) => void>();
  });

  it("converts task to context with subtask migration, creates undo toast, and supports undo/redo", async () => {
    let harness!: TestHarnessHandle;
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    render(
      <QueryClientProvider client={queryClient}>
        <AntdApp>
          <UndoProvider>
            <TestConsumer
              onReady={(h) => {
                harness = h;
              }}
              actionsParams={{
                client,
                auth: mockAuth,
                groupBy: "status",
                selectedContextId: "ctx-old",
                relationships,
                entityById,
                selectContext: selectContextMock,
                setSelectedEntityId: setSelectedEntityIdMock,
                setDetailMode: vi.fn(),
                setActiveKind: vi.fn(),
                setViewMode: vi.fn(),
                setFocusedTaskId: vi.fn(),
                setErrorMsg: setErrorMsgMock,
              }}
            />
          </UndoProvider>
        </AntdApp>
      </QueryClientProvider>,
    );

    expect(harness).toBeDefined();

    // 1. Execute forward conversion
    await act(async () => {
      await harness.actions.handleConvertTaskToContext(parentTask, "shot");
    });

    // Assert Context created with CTX- prefix and task name
    expect(client.createContext).toHaveBeenCalledWith(
      expect.objectContaining({
        code: expect.stringMatching(/^CTX-/),
        name: "Parent Task",
        contextType: "shot",
        parentContextId: "ctx-old",
      }),
      mockAuth,
    );

    // Assert description, notes, and externalLinks copied
    expect(client.updateEntity).toHaveBeenCalledWith(
      {
        id: "ctx-new",
        entityKind: "context",
        description: "Task description",
      },
      mockAuth,
    );
    expect(client.setEntityNotes).toHaveBeenCalledWith(
      "ctx-new",
      "Task notes",
      mockAuth,
    );
    expect(client.setEntityExternalLinks).toHaveBeenCalledWith(
      "ctx-new",
      [{ id: "link-1", label: "Spec", url: "https://example.com/spec" }],
      mockAuth,
    );

    // Assert subtask reparented
    expect(client.moveTask).toHaveBeenCalledWith(
      "task-child",
      null,
      10,
      mockAuth,
    );
    expect(client.updateEntity).toHaveBeenCalledWith(
      { id: "task-child", entityKind: "task", contextId: "ctx-new" },
      mockAuth,
    );

    // Assert original task deleted
    expect(client.deleteEntity).toHaveBeenCalledWith("task-1", mockAuth);

    // Assert new context selected
    expect(selectContextMock).toHaveBeenCalledWith("ctx-new");

    // Assert query invalidation included "trash"
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["trash"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["entities"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["relationships"] });

    // Assert toast in DOM
    expect(
      await screen.findByText('Convert "Parent Task" to Context'),
    ).toBeInTheDocument();
    expect(screen.getByText("Migrated 1 subtask")).toBeInTheDocument();

    const openDetailsBtn = screen.getByRole("button", { name: "Open details" });
    const undoBtn = screen.getByRole("button", { name: /Undo/ });
    expect(openDetailsBtn).toBeInTheDocument();
    expect(undoBtn).toBeInTheDocument();

    // Test Open details button
    fireEvent.click(openDetailsBtn);
    expect(setSelectedEntityIdMock).toHaveBeenCalledWith("ctx-new");

    // 2. Execute Undo
    vi.clearAllMocks();
    await act(async () => {
      await harness.undo.undoLatest();
    });

    // Verify reverse order restoration
    expect(client.restoreEntity).toHaveBeenCalledWith(
      "task-1",
      false,
      mockAuth,
    );
    expect(client.updateEntity).toHaveBeenCalledWith(
      { id: "task-child", entityKind: "task", contextId: "ctx-old" },
      mockAuth,
    );
    expect(client.moveTask).toHaveBeenCalledWith(
      "task-child",
      "task-1",
      10,
      mockAuth,
    );
    expect(client.deleteEntity).toHaveBeenCalledWith("ctx-new", mockAuth);
    expect(selectContextMock).toHaveBeenCalledWith("ctx-old");

    // 3. Execute Redo
    vi.clearAllMocks();
    await act(async () => {
      await harness.undo.redoLatest();
    });

    // Verify symmetric re-apply
    expect(client.restoreEntity).toHaveBeenCalledWith(
      "ctx-new",
      false,
      mockAuth,
    );
    expect(client.moveTask).toHaveBeenCalledWith(
      "task-child",
      null,
      10,
      mockAuth,
    );
    expect(client.updateEntity).toHaveBeenCalledWith(
      { id: "task-child", entityKind: "task", contextId: "ctx-new" },
      mockAuth,
    );
    expect(client.deleteEntity).toHaveBeenCalledWith("task-1", mockAuth);
    expect(selectContextMock).toHaveBeenCalledWith("ctx-new");
  });
});
