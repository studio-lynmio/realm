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

  it("2. ready with allowedScopes={['status', 'owner']} prioritizes forward humanTaskOp Start over Claim", () => {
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

    const startBtn = screen.getByRole("button", { name: "Start" });
    expect(startBtn).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
  });

  it("3. in_progress review task (approve_review + reject_review) renders Split-Button with primary Approve Review", () => {
    const reviewActions: TaskActionDescriptor[] = [
      {
        key: "approve_review",
        operation: "approve_review",
        label: "Approve Review",
        group: "review",
        color: "blue",
        iconName: "SealCheck",
        requiresInput: false,
      },
      {
        key: "reject_review",
        operation: "reject_review",
        label: "Reject & Rework",
        group: "review",
        color: "red",
        iconName: "ArrowCounterClockwise",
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

    const approveBtn = screen.getByRole("button", { name: "Approve Review" });
    expect(approveBtn).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Reject & Rework" }),
    ).toBeNull();
  });

  it("4. in_progress task without forward op (non-owner view) degrades cleanly to More Actions menu button", () => {
    const nonOwnerActions: TaskActionDescriptor[] = [
      {
        key: "delegate",
        operation: "delegate",
        label: "Delegate",
        group: "coordination",
        actionScope: "owner",
        color: "orange",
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
      name: "More actions",
    });
    expect(actionsBtn).toBeInTheDocument();
    expect(actionsBtn.textContent).toContain("More Actions");
  });

  it("5. canonical exit appears in More Actions without Protocol Error", () => {
    const exitActions: TaskActionDescriptor[] = [
      {
        key: "exit",
        operation: "exit",
        label: "Exit",
        group: "exception",
        actionScope: "status",
        color: "red",
        iconName: "Prohibit",
        requiresInput: true,
      },
    ];

    render(
      <ActionSplitButton
        status="in_progress"
        actions={exitActions}
        allowedScopes={["status"]}
        onActionSelect={vi.fn()}
      />,
    );

    const actionsBtn = screen.getByRole("button", {
      name: "More actions",
    });
    fireEvent.click(actionsBtn);

    expect(screen.getByText("Exit")).toBeInTheDocument();
    expect(screen.queryByText("Protocol Error")).not.toBeInTheDocument();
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

    // When ownerOpsScope is "always", Owner column is visible, and includeHumanTaskOps is false:
    // "owner" ops MUST be included, rendering Claim as the primary split button.
    render(
      <TaskOutlinerTable
        {...defaultCallbacks}
        groups={sampleGroups}
        visibleColumns={["name", "owner", "actions"]}
        actionsColumnConfig={{
          ownerOpsScope: "always",
          hideWhenColumnVisible: true,
          includeHumanTaskOps: false,
          includeAssignmentOps: true,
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

  it("7. Default columns (owner + status visible, source hidden) surface Paste source / Open in <App> in More Actions without duplicating Start/Suspend", () => {
    const sampleGroups: OutlinerGroup[] = [
      {
        key: "ready",
        label: "Ready",
        nodes: [
          {
            task: {
              id: "task-default-cols",
              code: "TSK-DEF-1",
              name: "Default Columns Task",
              status: "ready",
              priority: "none",
              externalLinks: [{ id: "lnk-1", url: "https://notion.so/page1" }],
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

    render(
      <TaskOutlinerTable
        {...defaultCallbacks}
        groups={sampleGroups}
        visibleColumns={[
          "name",
          "owner",
          "status",
          "priority",
          "dates",
          "actions",
        ]}
        actionsColumnConfig={{
          ownerOpsScope: "auto",
          hideWhenColumnVisible: true,
          includeHumanTaskOps: true,
          includeAssignmentOps: true,
          includeSourceOps: true,
          displayStyle: "split",
        }}
        resolveTaskExternalLinks={() => [
          {
            id: "lnk-1",
            appName: "Notion",
            displayLabel: "Notion",
            href: "https://notion.so/page1",
            isCustomScheme: false,
          },
        ]}
        onSaveTaskExternalLinks={vi.fn()}
        getTaskActions={() => [
          ...readyActions,
          {
            key: "suspend",
            operation: "suspend",
            label: "Suspend",
            group: "lifecycle",
            actionScope: "status",
            requiresInput: false,
          },
        ]}
        onTaskAction={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Open in Notion" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  it("8. Focus preset (priority, dates, actions) renders Lifecycle + Assignment + Source sections in popover", () => {
    render(
      <ActionSplitButton
        status="ready"
        actions={readyActions}
        routingActionsCol={{
          humanTaskOps: true,
          assignmentOps: true,
          sourceOps: true,
          displayStyle: "split",
        }}
        editable={true}
        onSaveLinks={vi.fn()}
        onActionSelect={vi.fn()}
      />,
    );

    const moreBtn = screen.getByRole("button", { name: "More actions" });
    fireEvent.click(moreBtn);

    expect(screen.getByText("Claim")).toBeInTheDocument();
    expect(screen.getByText("Source")).toBeInTheDocument();
    expect(screen.getByText("Paste source")).toBeInTheDocument();
  });

  it("9. Regression: suspended_reserved renders only Resume / Exit for Business Admin, never Protocol Error", () => {
    const suspendedActions: TaskActionDescriptor[] = [
      {
        key: "resume",
        operation: "resume",
        label: "Resume",
        group: "lifecycle",
        actionScope: "status",
        color: "yellow",
        iconName: "PlayCircle",
        requiresInput: false,
      },
      {
        key: "exit",
        operation: "exit",
        label: "Exit",
        group: "exception",
        actionScope: "status",
        color: "red",
        iconName: "Prohibit",
        requiresInput: true,
      },
    ];

    render(
      <ActionSplitButton
        status="suspended_reserved"
        actions={suspendedActions}
        allowedScopes={["status"]}
        onActionSelect={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Resume" })).toBeInTheDocument();
    const moreBtn = screen.getByRole("button", { name: "More actions" });
    fireEvent.click(moreBtn);
    expect(screen.getByText("Exit")).toBeInTheDocument();
    expect(screen.queryByText("Protocol Error")).toBeNull();
  });
});
