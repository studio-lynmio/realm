import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import {
  type BpmnElementLike,
  BpmnPropertiesPanel,
} from "../src/features/workflows/BpmnPropertiesPanel";

function createMockModeler() {
  const updateProperties = vi.fn();
  const updateModdleProperties = vi.fn();
  const create = vi.fn((type: string, attrs: any) => ({
    $type: type,
    ...attrs,
  }));

  const modeling = {
    updateProperties,
    updateModdleProperties,
  };

  const moddle = {
    create,
  };

  return {
    get: vi.fn((service: string) => {
      if (service === "modeling") return modeling;
      if (service === "moddle") return moddle;
      return null;
    }),
    modeling,
    moddle,
  };
}

describe("BpmnPropertiesPanel", () => {
  it("renders empty state when no element is selected", () => {
    const mockModeler = createMockModeler();
    render(
      <BpmnPropertiesPanel selectedElement={null} modeler={mockModeler} />,
    );

    expect(
      screen.getByText(
        "Select an element in the diagram to inspect properties",
      ),
    ).toBeInTheDocument();
  });

  it("renders element ID and name for generic element and updates name", () => {
    const mockModeler = createMockModeler();
    const element: BpmnElementLike = {
      id: "StartEvent_1",
      type: "bpmn:StartEvent",
      businessObject: {
        id: "StartEvent_1",
        name: "Initial Event",
      },
    };

    render(
      <BpmnPropertiesPanel selectedElement={element} modeler={mockModeler} />,
    );

    expect(screen.getByText("Element Properties")).toBeInTheDocument();
    expect(screen.getByDisplayValue("StartEvent_1")).toBeInTheDocument();
    const nameInput = screen.getByDisplayValue("Initial Event");

    fireEvent.change(nameInput, { target: { value: "Renamed Event" } });
    expect(mockModeler.modeling.updateProperties).toHaveBeenCalledWith(
      element,
      { name: "Renamed Event" },
    );
  });

  describe("bpmn:UserTask configuration", () => {
    it("renders UserTask configuration fields and updates properties", () => {
      const mockModeler = createMockModeler();
      const element: BpmnElementLike = {
        id: "UserTask_1",
        type: "bpmn:UserTask",
        businessObject: {
          id: "UserTask_1",
          name: "Review Mesh",
          taskFunctionalClass: "modeling",
          assigneeId: "usr-01",
          isSkipable: false,
          formSchemaKey: "avatar_review_v1",
          extensionElements: {
            values: [
              {
                $type: "lynmio:Instructions",
                body: "Check topology and UV islands.",
              },
              {
                $type: "lynmio:FormSchema",
                body: '{"type":"object","properties":{"approved":{"type":"boolean"}}}',
              },
            ],
          },
        },
      };

      const participants = [
        { id: "usr-01", name: "Alice Modeler" },
        { id: "usr-02", name: "Bob Rigger" },
      ];

      render(
        <BpmnPropertiesPanel
          selectedElement={element}
          modeler={mockModeler}
          participants={participants}
        />,
      );

      expect(screen.getByText("UserTask Configuration")).toBeInTheDocument();
      expect(
        screen.getByDisplayValue("Check topology and UV islands."),
      ).toBeInTheDocument();
      expect(
        screen.getByDisplayValue(
          '{"type":"object","properties":{"approved":{"type":"boolean"}}}',
        ),
      ).toBeInTheDocument();
      expect(screen.getByDisplayValue("avatar_review_v1")).toBeInTheDocument();

      // Change formSchemaKey
      const schemaKeyInput = screen.getByDisplayValue("avatar_review_v1");
      fireEvent.change(schemaKeyInput, {
        target: { value: "avatar_review_v2" },
      });
      expect(mockModeler.modeling.updateProperties).toHaveBeenCalledWith(
        element,
        {
          formSchemaKey: "avatar_review_v2",
          "lynmio:formSchemaKey": "avatar_review_v2",
        },
      );

      // Change instructions
      const instructionsInput = screen.getByDisplayValue(
        "Check topology and UV islands.",
      );
      fireEvent.change(instructionsInput, {
        target: { value: "Updated instructions." },
      });
      expect(mockModeler.modeling.updateModdleProperties).toHaveBeenCalled();
    });

    it("displays error alert when FormSchema has invalid JSON", () => {
      const mockModeler = createMockModeler();
      const element: BpmnElementLike = {
        id: "UserTask_1",
        type: "bpmn:UserTask",
        businessObject: {
          id: "UserTask_1",
          name: "Task With Schema",
        },
      };

      const { container } = render(
        <BpmnPropertiesPanel selectedElement={element} modeler={mockModeler} />,
      );

      const textareas = screen.getAllByRole("textbox");
      const schemaTextarea = textareas[textareas.length - 1];
      expect(schemaTextarea).toBeDefined();
      if (!schemaTextarea) throw new Error("schemaTextarea missing");

      fireEvent.change(schemaTextarea, {
        target: { value: '{"brokenJson": true' },
      });

      const errorExplain = container.querySelector(
        ".ant-form-item-explain-error",
      );
      expect(errorExplain).toBeInTheDocument();
      expect(errorExplain?.textContent).toMatch(/JSON/i);
    });
  });

  describe("bpmn:ServiceTask configuration", () => {
    it("renders ServiceTask configuration fields and updates properties", () => {
      const mockModeler = createMockModeler();
      const element: BpmnElementLike = {
        id: "ServiceTask_1",
        type: "bpmn:ServiceTask",
        businessObject: {
          id: "ServiceTask_1",
          name: "Publish To Blender",
          taskFunctionalClass: "tool_dev",
          serviceConnectorType: "external_worker",
          actionKey: "dcc.publish_mesh",
          maxAttempts: 3,
          extensionElements: {
            values: [
              {
                $type: "lynmio:PayloadTemplate",
                body: '{"meshPath":"/assets/avatar.blend"}',
              },
            ],
          },
        },
      };

      render(
        <BpmnPropertiesPanel selectedElement={element} modeler={mockModeler} />,
      );

      expect(screen.getByText("ServiceTask Configuration")).toBeInTheDocument();
      expect(screen.getByDisplayValue("dcc.publish_mesh")).toBeInTheDocument();
      expect(
        screen.getByDisplayValue('{"meshPath":"/assets/avatar.blend"}'),
      ).toBeInTheDocument();

      // Update actionKey
      const actionKeyInput = screen.getByDisplayValue("dcc.publish_mesh");
      fireEvent.change(actionKeyInput, {
        target: { value: "dcc.export_fbx" },
      });
      expect(mockModeler.modeling.updateProperties).toHaveBeenCalledWith(
        element,
        {
          actionKey: "dcc.export_fbx",
          "lynmio:actionKey": "dcc.export_fbx",
        },
      );
    });

    it("displays error alert when PayloadTemplate has invalid JSON", () => {
      const mockModeler = createMockModeler();
      const element: BpmnElementLike = {
        id: "ServiceTask_1",
        type: "bpmn:ServiceTask",
        businessObject: {
          id: "ServiceTask_1",
          name: "Compute Task",
        },
      };

      const { container } = render(
        <BpmnPropertiesPanel selectedElement={element} modeler={mockModeler} />,
      );

      const textareas = screen.getAllByRole("textbox");
      const payloadTextarea = textareas[textareas.length - 1];
      expect(payloadTextarea).toBeDefined();
      if (!payloadTextarea) throw new Error("payloadTextarea missing");

      fireEvent.change(payloadTextarea, {
        target: { value: '{"invalid":' },
      });

      const errorExplain = container.querySelector(
        ".ant-form-item-explain-error",
      );
      expect(errorExplain).toBeInTheDocument();
      expect(errorExplain?.textContent).toMatch(/JSON/i);
    });
  });

  it("does not update properties when readOnly is true", () => {
    const mockModeler = createMockModeler();
    const element: BpmnElementLike = {
      id: "UserTask_RO",
      type: "bpmn:UserTask",
      businessObject: {
        id: "UserTask_RO",
        name: "Read Only Task",
      },
    };

    render(
      <BpmnPropertiesPanel
        selectedElement={element}
        modeler={mockModeler}
        readOnly
      />,
    );

    const nameInput = screen.getByDisplayValue("Read Only Task");
    fireEvent.change(nameInput, { target: { value: "Attempt Change" } });

    expect(mockModeler.modeling.updateProperties).not.toHaveBeenCalled();
  });
});
