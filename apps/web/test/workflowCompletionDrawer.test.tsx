import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { WorkflowTaskBinding } from "../src/domain/bpmn/types";
import { WorkflowTaskCompletionDrawer } from "../src/features/workflows/WorkflowTaskCompletionDrawer";

describe("WorkflowTaskCompletionDrawer", () => {
  const mockTask = {
    id: "tsk-001",
    name: "Model Avatar High-Poly",
    status: "in_progress",
  };

  const mockBinding: WorkflowTaskBinding = {
    id: "bind-001",
    instanceId: "inst-001",
    bpmnElementId: "UserTask_ModelMesh",
    realmTaskId: "tsk-001",
    spiffTaskId: "spiff-tsk-001",
    formSchema: {
      type: "object",
      required: ["approved", "reviewer_notes"],
      properties: {
        approved: {
          type: "boolean",
          title: "Approved for Rigging",
          default: false,
        },
        reviewer_notes: {
          type: "string",
          title: "Reviewer Notes",
          format: "textarea",
        },
        subdivision_level: {
          type: "integer",
          title: "Subdivision Level",
          default: 2,
        },
        verdict: {
          type: "string",
          title: "Quality Verdict",
          enum: ["passed", "needs_revision", "rejected"],
          default: "passed",
        },
      },
    },
    bindingStatus: "active",
  };

  it("renders dynamic form fields from binding formSchema", () => {
    const handleClose = vi.fn();
    const handleSubmit = vi.fn();

    render(
      <WorkflowTaskCompletionDrawer
        open
        onClose={handleClose}
        task={mockTask}
        binding={mockBinding}
        onSubmit={handleSubmit}
      />,
    );

    expect(screen.getAllByText("Complete Task").length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.getByText("Model Avatar High-Poly")).toBeInTheDocument();
    expect(screen.getByText("UserTask_ModelMesh")).toBeInTheDocument();

    // Check fields
    expect(screen.getByText("Approved for Rigging")).toBeInTheDocument();
    expect(screen.getByText("Reviewer Notes")).toBeInTheDocument();
    expect(screen.getByText("Subdivision Level")).toBeInTheDocument();
    expect(screen.getByText("Quality Verdict")).toBeInTheDocument();
  });

  it("validates required fields and calls onSubmit with structured payload", async () => {
    const handleClose = vi.fn();
    const handleSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <WorkflowTaskCompletionDrawer
        open
        onClose={handleClose}
        task={mockTask}
        binding={mockBinding}
        onSubmit={handleSubmit}
      />,
    );

    // Attempt to submit without filling required notes
    const submitBtn = screen.getByRole("button", {
      name: "Complete Task",
    });
    fireEvent.click(submitBtn);

    // Form should not have submitted yet
    expect(handleSubmit).not.toHaveBeenCalled();

    // Fill in required textarea
    const notesInput = screen.getByPlaceholderText("Enter Reviewer Notes");
    fireEvent.change(notesInput, {
      target: { value: "Topology looks clean, ready for rigging." },
    });

    // Toggle switch
    const switchBtn = screen.getByRole("switch");
    fireEvent.click(switchBtn);

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          approved: true,
          reviewer_notes: "Topology looks clean, ready for rigging.",
          subdivision_level: 2,
        }),
      );
    });

    expect(handleClose).toHaveBeenCalled();
  });

  it("falls back to raw JSON mode when binding has no formSchema properties", async () => {
    const handleClose = vi.fn();
    const handleSubmit = vi.fn().mockResolvedValue(undefined);

    const bindingNoSchema: WorkflowTaskBinding = {
      id: "bind-002",
      instanceId: "inst-002",
      bpmnElementId: "UserTask_Manual",
      realmTaskId: "tsk-002",
      spiffTaskId: "spiff-tsk-002",
      formSchema: null,
      bindingStatus: "active",
    };

    render(
      <WorkflowTaskCompletionDrawer
        open
        onClose={handleClose}
        task={mockTask}
        binding={bindingNoSchema}
        onSubmit={handleSubmit}
      />,
    );

    expect(
      screen.getByText("No Dynamic Form Schema Bound"),
    ).toBeInTheDocument();

    const jsonTextarea = screen.getByRole("textbox");

    // Invalid JSON
    fireEvent.change(jsonTextarea, { target: { value: '{"bad":' } });
    const submitBtn = screen.getByRole("button", {
      name: "Complete Task",
    });
    fireEvent.click(submitBtn);

    expect(screen.getByText("Invalid JSON syntax")).toBeInTheDocument();
    expect(handleSubmit).not.toHaveBeenCalled();

    // Valid JSON
    fireEvent.change(jsonTextarea, {
      target: { value: '{"score": 95, "signoff": true}' },
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(handleSubmit).toHaveBeenCalledWith({
        score: 95,
        signoff: true,
      });
    });

    expect(handleClose).toHaveBeenCalled();
  });
});
