import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { TaskActionDescriptor } from "../src/ui/outliner/outlinerTypes";
import { TaskStatusActionPopover } from "../src/ui/outliner/TaskStatusActionPopover";

describe("TaskStatusActionPopover AntD Dropdown Unification", () => {
  const mockActions: TaskActionDescriptor[] = [
    {
      key: "start",
      operation: "start",
      label: "Start",
      group: "lifecycle",
      color: "yellow",
      iconName: "Play",
      targetStatusLabel: "In Progress",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription: "Start the execution of the task.",
      requiresInput: false,
    },
    {
      key: "delegate",
      operation: "delegate",
      label: "Delegate",
      group: "secondary",
      color: "magenta",
      iconName: "UserSwitch",
      targetStatusLabel: "Ready",
      specSection: "WS-HumanTask 1.1 · §7.1.1",
      specDescription: "Delegate the task to another person.",
      requiresInput: true,
    },
    {
      key: "protocol_exit",
      operation: "protocol_exit",
      label: "Protocol Exit",
      group: "coordination",
      color: "red",
      iconName: "Prohibit",
      targetStatusLabel: "Exited",
      specSection: "WS-HumanTask 1.1 · §8",
      specDescription: "Exit the task via coordination protocol.",
      requiresInput: false,
    },
    {
      key: "protocol_error",
      operation: "protocol_error",
      label: "Protocol Error",
      group: "coordination",
      color: "red",
      iconName: "WarningOctagon",
      targetStatusLabel: "Error",
      specSection: "WS-HumanTask 1.1 · §8",
      specDescription: "Signal a protocol error.",
      requiresInput: false,
    },
  ];

  it("renders a full-cell .realm-cell-trigger button with no inline style overrides and no CaretDown chevron", () => {
    const { container } = render(
      <TaskStatusActionPopover
        status="ready"
        actions={mockActions}
        onActionSelect={vi.fn()}
      />,
    );

    const button = container.querySelector("button.realm-cell-trigger");
    expect(button).not.toBeNull();
    expect(button?.getAttribute("style")).toBeNull();
    expect(container.querySelector("svg.caret-down")).toBeNull();
  });

  it("renders non-interactive span for terminal states or empty actions", () => {
    const { container: terminalContainer } = render(
      <TaskStatusActionPopover
        status="completed"
        isTerminal={true}
        actions={mockActions}
        onActionSelect={vi.fn()}
      />,
    );
    expect(
      terminalContainer.querySelector("button.realm-cell-trigger"),
    ).toBeNull();
    const span = terminalContainer.querySelector("span");
    expect(span?.getAttribute("style")).toContain("min-height: 32px");

    const { container: emptyContainer } = render(
      <TaskStatusActionPopover
        status="ready"
        actions={[]}
        onActionSelect={vi.fn()}
      />,
    );
    expect(
      emptyContainer.querySelector("button.realm-cell-trigger"),
    ).toBeNull();
  });

  it("opens Dropdown and groups into Participant Operations and Coordination Protocol", () => {
    render(
      <TaskStatusActionPopover
        status="ready"
        actions={mockActions}
        onActionSelect={vi.fn()}
      />,
    );

    const button = screen.getByRole("button", { name: "Task status actions" });
    fireEvent.click(button);

    // Group titles
    expect(screen.getByText("Participant Operations")).toBeDefined();
    expect(screen.getByText("Coordination Protocol")).toBeDefined();

    // Items
    expect(screen.getByText("Start")).toBeDefined();
    expect(screen.getByText("Delegate")).toBeDefined();
    expect(screen.getByText("Protocol Exit")).toBeDefined();
    expect(screen.getByText("Protocol Error")).toBeDefined();

    // Target status hints
    expect(screen.getByText("→ In Progress")).toBeDefined();
    expect(screen.getByText("→ Ready")).toBeDefined();
    expect(screen.getByText("→ Exited")).toBeDefined();
    expect(screen.getByText("→ Error")).toBeDefined();
  });

  it("hides protocol_error when hideProtocolError is true", () => {
    render(
      <TaskStatusActionPopover
        status="ready"
        actions={mockActions}
        onActionSelect={vi.fn()}
        hideProtocolError={true}
      />,
    );

    const button = screen.getByRole("button", { name: "Task status actions" });
    fireEvent.click(button);

    expect(screen.getByText("Protocol Exit")).toBeDefined();
    expect(screen.queryByText("Protocol Error")).toBeNull();
  });

  it("calls onActionSelect when an action item is clicked", () => {
    const onSelect = vi.fn();
    render(
      <TaskStatusActionPopover
        status="ready"
        actions={mockActions}
        onActionSelect={onSelect}
      />,
    );

    const button = screen.getByRole("button", { name: "Task status actions" });
    fireEvent.click(button);

    const startItem = screen.getByText("Start");
    fireEvent.click(startItem);

    expect(onSelect).toHaveBeenCalledWith("start");
  });
});
