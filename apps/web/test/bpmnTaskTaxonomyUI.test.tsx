import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AuthSessionContext } from "../src/domain/client";
import { MockRealmClient } from "../src/domain/clients/mockClient";
import {
  evaluateTaskFilterRule,
  normalizeRuleGroup,
  type TaskFilterEvalContext,
} from "../src/domain/taskFilterEngine";
import {
  getServiceConnectorPrefLabel,
  getTaskFunctionalClassPrefLabel,
  getTaskStructuralClassPrefLabel,
} from "../src/domain/taskTaxonomy";
import type { Asset, Task } from "../src/domain/types";
import { EntityIdentityBar } from "../src/features/entity-detail/EntityIdentityBar";
import { useEntityDetailMutations } from "../src/features/entity-detail/useEntityDetailMutations";
import { InlineTaskComposer } from "../src/ui/InlineTaskComposer";
import {
  TASK_STRUCTURAL_MARKER_LABELS,
  TaskStructuralMarker,
} from "../src/ui/TaskStructuralMarker";

const TEST_AUTH: AuthSessionContext = {
  role: "studio_director",
  sub: "director-1",
  actorId: null,
  accessToken: null,
};

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-test-01",
    entityKind: "task",
    code: "TSK-010",
    name: "Taxonomy UI Task",
    description: "Testing Spec 010 UI",
    status: "ready",
    priority: "medium",
    taskFunctionalClass: "animation",
    taskStructuralClass: "abstract_task",
    serviceConnectorType: null,
    taskType: "animation",
    taskKind: "abstract_task",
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
    customAttrs: {},
    isSkipable: false,
    suspendUntil: null,
    outputData: null,
    faultName: null,
    faultData: null,
    createdBy: "usr-admin",
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    deletedAt: null,
    archivedAt: null,
    ...overrides,
  };
}

describe("Spec 010 Phase 3: Outliner TaskStructuralMarker", () => {
  it("renders null for abstract_task, legacy 'task', or empty values", () => {
    const { container: c1 } = render(
      <TaskStructuralMarker structuralClass="abstract_task" />,
    );
    expect(c1.firstChild).toBeNull();

    const { container: c2 } = render(
      <TaskStructuralMarker structuralClass="task" />,
    );
    expect(c2.firstChild).toBeNull();

    const { container: c3 } = render(
      <TaskStructuralMarker structuralClass={null} />,
    );
    expect(c3.firstChild).toBeNull();

    const { container: c4 } = render(
      <TaskStructuralMarker structuralClass={undefined} />,
    );
    expect(c4.firstChild).toBeNull();
  });

  it("renders subtle marker badges with correct labels for all 8 specialized structural classes", () => {
    const specializedClasses = [
      "user_task",
      "manual_task",
      "service_task",
      "script_task",
      "business_rule_task",
      "send_task",
      "receive_task",
      "milestone",
    ] as const;

    for (const sc of specializedClasses) {
      const { container } = render(
        <TaskStructuralMarker structuralClass={sc} showTooltip={false} />,
      );
      const marker = container.querySelector(".realm-task-structural-marker");
      expect(marker).not.toBeNull();
      expect(marker?.getAttribute("aria-label")).toBe(
        TASK_STRUCTURAL_MARKER_LABELS[sc],
      );
      expect(marker?.querySelector("svg")).not.toBeNull();
    }
  });
});

describe("Spec 010 Phase 3: EntityIdentityBar Structural Dropdown & Connector Pill", () => {
  it("renders structural class dropdown with 'Abstract Task' default and discipline tag", () => {
    const task = makeTask({
      taskStructuralClass: "abstract_task",
      taskFunctionalClass: "rigging",
    });

    render(
      <EntityIdentityBar entity={task} editable={true} onCopyId={vi.fn()} />,
    );

    const structuralBtn = screen.getByRole("button", {
      name: "Task structural class",
    });
    expect(structuralBtn).toBeInTheDocument();
    expect(structuralBtn).toHaveTextContent(
      getTaskStructuralClassPrefLabel("abstract_task"),
    );

    const disciplineBtn = screen.getByRole("button", { name: "Discipline" });
    expect(disciplineBtn).toBeInTheDocument();
    expect(disciplineBtn).toHaveTextContent(
      getTaskFunctionalClassPrefLabel("rigging"),
    );

    // Connector pill should NOT be rendered for abstract_task
    expect(
      screen.queryByRole("button", { name: "Service connector" }),
    ).not.toBeInTheDocument();
  });

  it("renders secondary connector pill ONLY when taskStructuralClass === 'service_task'", () => {
    const serviceTask = makeTask({
      taskStructuralClass: "service_task",
      serviceConnectorType: "external_worker",
    });

    render(
      <EntityIdentityBar
        entity={serviceTask}
        editable={true}
        onCopyId={vi.fn()}
      />,
    );

    const connectorBtn = screen.getByRole("button", {
      name: "Service connector",
    });
    expect(connectorBtn).toBeInTheDocument();
    expect(connectorBtn).toHaveTextContent(
      getServiceConnectorPrefLabel("external_worker"),
    );
  });

  it("renders 'Select Connector' when service_task has null connector", () => {
    const serviceTask = makeTask({
      taskStructuralClass: "service_task",
      serviceConnectorType: null,
    });

    render(
      <EntityIdentityBar
        entity={serviceTask}
        editable={true}
        onCopyId={vi.fn()}
      />,
    );

    const connectorBtn = screen.getByRole("button", {
      name: "Service connector",
    });
    expect(connectorBtn).toBeInTheDocument();
    expect(connectorBtn).toHaveTextContent("Select Connector");
  });

  it("renders KindBadge for non-task entities without structural dropdowns", () => {
    const asset: Asset = {
      id: "ast-01",
      entityKind: "asset",
      code: "AST-01",
      name: "Hero Model",
      description: "",
      status: "published",
      assetType: "character",
      versionLabel: "v001",
      dccSoftware: null,
      usdPath: null,
      r2ObjectKey: null,
      mimeType: null,
      byteSize: null,
      checksumSha256: null,
      contextId: null,
      customAttrs: {},
      createdBy: "usr-admin",
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
      deletedAt: null,
      archivedAt: null,
    };

    render(
      <EntityIdentityBar entity={asset} editable={true} onCopyId={vi.fn()} />,
    );

    expect(
      screen.queryByRole("button", { name: "Task structural class" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Service connector" }),
    ).not.toBeInTheDocument();
  });
});

describe("Spec 010 Phase 3: useEntityDetailMutations auto-clear behavior", () => {
  it("automatically clears serviceConnectorType when switching taskStructuralClass away from service_task", async () => {
    const client = new MockRealmClient();
    const updateSpy = vi.spyOn(client, "updateEntity");

    const initialTask = makeTask({
      id: "task-srv-01",
      taskStructuralClass: "service_task",
      serviceConnectorType: "ai_agent",
    });

    const onUpdated = vi.fn();

    const { result } = renderHook(() =>
      useEntityDetailMutations({
        entity: initialTask,
        client,
        auth: TEST_AUTH,
        editable: true,
        name: initialTask.name,
        description: initialTask.description,
        setName: vi.fn(),
        setSaving: vi.fn(),
        setErrorMsg: vi.fn(),
        onUpdated,
      }),
    );

    // Switch from service_task to user_task
    await result.current.handleTaskStructuralClassChange("user_task");

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "task-srv-01",
        entityKind: "task",
        taskStructuralClass: "user_task",
        serviceConnectorType: null,
        clearServiceConnectorType: true,
      }),
      TEST_AUTH,
    );
  });

  it("updates serviceConnectorType and sets clearServiceConnectorType when null", async () => {
    const client = new MockRealmClient();
    const updateSpy = vi.spyOn(client, "updateEntity");

    const serviceTask = makeTask({
      id: "task-srv-02",
      taskStructuralClass: "service_task",
      serviceConnectorType: null,
    });

    const { result } = renderHook(() =>
      useEntityDetailMutations({
        entity: serviceTask,
        client,
        auth: TEST_AUTH,
        editable: true,
        name: serviceTask.name,
        description: serviceTask.description,
        setName: vi.fn(),
        setSaving: vi.fn(),
        setErrorMsg: vi.fn(),
        onUpdated: vi.fn(),
      }),
    );

    // Set connector to rag_vector
    await result.current.handleServiceConnectorTypeChange("rag_vector");
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "task-srv-02",
        entityKind: "task",
        serviceConnectorType: "rag_vector",
      }),
      TEST_AUTH,
    );

    // Clear connector
    await result.current.handleServiceConnectorTypeChange(null);
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "task-srv-02",
        entityKind: "task",
        serviceConnectorType: null,
        clearServiceConnectorType: true,
      }),
      TEST_AUTH,
    );
  });
});

describe("Spec 010 Phase 3: Filter Engine evaluation for serviceConnectorType", () => {
  it("evaluates serviceConnectorType = and != rules accurately", () => {
    const taskWithWorker = makeTask({
      taskStructuralClass: "service_task",
      serviceConnectorType: "external_worker",
    });
    const taskWithAi = makeTask({
      taskStructuralClass: "service_task",
      serviceConnectorType: "ai_agent",
    });
    const taskNone = makeTask({
      taskStructuralClass: "abstract_task",
      serviceConnectorType: null,
    });

    const evalCtx: TaskFilterEvalContext = {
      allTasks: [],
      relationships: [],
      now: new Date(),
    };

    expect(
      evaluateTaskFilterRule(
        taskWithWorker,
        {
          field: "serviceConnectorType",
          operator: "=",
          value: "external_worker",
        },
        evalCtx,
      ),
    ).toBe(true);

    expect(
      evaluateTaskFilterRule(
        taskWithAi,
        {
          field: "serviceConnectorType",
          operator: "=",
          value: "external_worker",
        },
        evalCtx,
      ),
    ).toBe(false);

    expect(
      evaluateTaskFilterRule(
        taskNone,
        {
          field: "serviceConnectorType",
          operator: "null",
        },
        evalCtx,
      ),
    ).toBe(true);

    expect(
      evaluateTaskFilterRule(
        taskWithWorker,
        {
          field: "serviceConnectorType",
          operator: "notNull",
        },
        evalCtx,
      ),
    ).toBe(true);
  });

  it("normalizes legacy taskKind and taskType filter rule values seamlessly", () => {
    const legacyGroup = {
      combinator: "and" as const,
      rules: [
        { field: "taskKind", operator: "=", value: "task" },
        { field: "taskType", operator: "=", value: "animation" },
      ],
    };

    const normalized = normalizeRuleGroup(legacyGroup);
    expect(normalized.rules[0]).toEqual({
      field: "taskStructuralClass",
      operator: "=",
      value: "abstract_task",
    });
    expect(normalized.rules[1]).toEqual({
      field: "taskFunctionalClass",
      operator: "=",
      value: "animation",
    });
  });
});

describe("Spec 010 Phase 3: InlineTaskComposer", () => {
  it("defaults to abstract_task and submits taskStructuralClass", async () => {
    const submitSpy = vi.fn();

    render(
      <InlineTaskComposer
        visibleFields={["taskKind"]}
        fieldOptions={[{ key: "taskKind", label: "Task Structure" }]}
        onSubmit={submitSpy}
        onCancel={vi.fn()}
      />,
    );

    const input = screen.getByPlaceholderText(/Task name\.\.\./i);
    act(() => {
      fireEvent.change(input, { target: { value: "New BPMN Task" } });
      fireEvent.keyDown(input, { key: "Enter" });
    });

    expect(submitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "New BPMN Task",
        taskStructuralClass: "abstract_task",
        taskKind: "abstract_task",
      }),
    );
  });
});
