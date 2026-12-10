import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ActionSplitButton } from "../src/ui/outliner/ActionSplitButton";
import type {
  OutlinerGroup,
  TaskActionDescriptor,
} from "../src/ui/outliner/outlinerTypes";
import { TaskOutlinerTable } from "../src/ui/outliner/TaskOutlinerTable";

describe("ActionSplitButton Primary Forward Fallback & Scope Rules", () => {
  const readyActions: TaskActionDescriptor[] = [
    {
      key: "claim",
      operation: "claim",
      label: "Claim",
      group: "secondary",
      actionScope: "owner",
      color: "blue",
      iconName: "HandPalm",
      requiresInput: false,
    },
    {
      key: "start",
      operation: "start",
      label: "Start",
      group: "lifecycle",
      color: "yellow",
      iconName: "Play",
      requiresInput: false,
    },
  ];

  it("1. ready with allowedScopes={['status']} renders Split-Button with primary Start", () => {
    render(
      <ActionSplitButton
        status="ready"
        actions={readyActions}
        allowedScopes={["status"]}
        onActionSelect={vi.fn()}
      />,
    );

    const splitWrapper = screen.getByTestId("status-operation-split-button");
    expect(splitWrapper).toBeInTheDocument();

    const startBtn = screen.getByRole("button", { name: "Start" });
    expect(startBtn).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
  });

  it("2. ready with allowedScopes={['status', 'owner']} renders Split-Button with primary Claim", () => {
    render(
      <ActionSplitButton
        status="ready"
        actions={readyActions}
        allowedScopes={["status", "owner"]}
        onActionSelect={vi.fn()}
      />,
    );

    const splitWrapper = screen.getByTestId("status-operation-split-button");
    expect(splitWrapper).toBeInTheDocument();

    const claimBtn = screen.getByRole("button", { name: "Claim" });
    expect(claimBtn).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  it("3. in_progress review task (complete_review_approve + complete_review_reject) renders Split-Button with primary Approve", () => {
    const reviewActions: TaskActionDescriptor[] = [
      {
        key: "complete_review_approve",
        operation: "complete",
        label: "Approve",
        group: "review",
        color: "green",
        iconName: "CheckCircle",
        requiresInput: false,
      },
      {
        key: "complete_review_reject",
        operation: "complete",
        label: "Reject",
        group: "review",
        color: "red",
        iconName: "XCircle",
        requiresInput: true,
      },
    ];

    render(
      <ActionSplitButton
        status="in_progress"
        actions={reviewActions}
        allowedScopes={["status"]}
        onActionSelect={vi.fn()}
      />,
    );

    const splitWrapper = screen.getByTestId("status-operation-split-button");
    expect(splitWrapper).toBeInTheDocument();

    const approveBtn = screen.getByRole("button", { name: "Approve" });
    expect(approveBtn).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  });

  it("4. in_progress task without complete/Approve (non-owner view) degrades cleanly to Actions menu button", () => {
    const nonOwnerActions: TaskActionDescriptor[] = [
      {
        key: "delegate",
        operation: "delegate",
        label: "Delegate",
        group: "secondary",
        color: "magenta",
        iconName: "UserSwitch",
        requiresInput: true,
      },
      {
        key: "suspend",
        operation: "suspend",
        label: "Suspend",
        group: "lifecycle",
        color: "brown",
        iconName: "Pause",
        requiresInput: false,
      },
    ];

    render(
      <ActionSplitButton
        status="in_progress"
        actions={nonOwnerActions}
        allowedScopes={["status"]}
        onActionSelect={vi.fn()}
      />,
    );

    expect(
      screen.queryByTestId("status-operation-split-button"),
    ).not.toBeInTheDocument();
    const actionsBtn = screen.getByRole("button", {
      name: "Task status actions",
    });
    expect(actionsBtn).toBeInTheDocument();
    expect(actionsBtn.textContent).toContain("Actions");
  });

  it("5. protocol_exit appears when 'protocol' is in allowedScopes, while hideProtocolError={true} hides protocol_error", () => {
    const protocolActions: TaskActionDescriptor[] = [
      {
        key: "protocol_exit",
        operation: "protocol_exit",
        label: "Exit",
        group: "coordination",
        actionScope: "protocol",
        color: "red",
        iconName: "Prohibit",
        requiresInput: false,
      },
      {
        key: "protocol_error",
        operation: "protocol_error",
        label: "Fault",
        group: "coordination",
        actionScope: "protocol",
        color: "red",
        iconName: "WarningOctagon",
        requiresInput: false,
      },
    ];

    render(
      <ActionSplitButton
        status="in_progress"
        actions={protocolActions}
        allowedScopes={["status", "protocol"]}
        hideProtocolError={true}
        onActionSelect={vi.fn()}
      />,
    );

    const actionsBtn = screen.getByRole("button", {
      name: "Task status actions",
    });
    fireEvent.click(actionsBtn);

    expect(screen.getByText("Exit")).toBeInTheDocument();
    expect(screen.queryByText("Fault")).not.toBeInTheDocument();
  });

  it("6. ownerOpsScope: 'always' includes 'owner' ops even when hideWhenColumnVisible: true and Owner column is visible", () => {
    const sampleGroups: OutlinerGroup[] = [
      {
        key: "ready",
        label: "Ready",
        nodes: [
          {
            task: {
              id: "task-ready-test",
              code: "TSK-001",
              name: "Ready Task",
              status: "ready",
              priority: "none",
            },
            depth: 0,
            totalDescendants: 0,
            doneDescendants: 0,
            subRows: [],
          },
        ],
      },
    ];

    const defaultCallbacks = {
      onOpenDetail: vi.fn(),
      onFocusTask: vi.fn(),
      onRenameTask: vi.fn(),
      onCreateSubtask: vi.fn(),
      onTransitionStatus: vi.fn(),
      onChangePriority: vi.fn(),
    };

    // When ownerOpsScope is "always", Owner column is visible, and hideWhenColumnVisible is true:
    // "owner" ops MUST be included, rendering Claim as the primary split button instead of Start.
    render(
      <TaskOutlinerTable
        {...defaultCallbacks}
        groups={sampleGroups}
        visibleColumns={["name", "owner", "actions"]}
        actionsColumnConfig={{
          ownerOpsScope: "always",
          hideWhenColumnVisible: true,
          includeHumanTaskOps: true,
          includeOwnerOps: true,
          includeSourceOps: true,
          displayStyle: "split",
        }}
        getTaskActions={() => readyActions}
        onTaskAction={vi.fn()}
      />,
    );

    const claimBtn = screen.getByRole("button", { name: "Claim" });
    expect(claimBtn).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });
});
