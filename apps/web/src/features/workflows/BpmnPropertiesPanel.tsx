import {
  Alert,
  Card,
  Empty,
  Form,
  Input,
  InputNumber,
  Select,
  Switch,
  Tag,
  Typography,
} from "antd";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import {
  getServiceConnectorPrefLabel,
  getTaskFunctionalClassPrefLabel,
  SERVICE_CONNECTOR_GROUPS,
  TASK_FUNCTIONAL_CLASSES,
} from "../../domain/taskTaxonomy";

const { Text } = Typography;

export interface BpmnElementLike {
  id: string;
  type: string;
  businessObject?: any;
}

export interface BpmnPropertiesPanelProps {
  selectedElement: BpmnElementLike | null | undefined;
  modeler: any;
  participants?:
    | Array<{
        id: string;
        name?: string | null | undefined;
        code?: string | null | undefined;
      }>
    | undefined;
  readOnly?: boolean | undefined;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
}

function getBoProperty(bo: any, propName: string): any {
  if (!bo) return undefined;
  if (typeof bo.get === "function") {
    return bo.get(propName) ?? bo.get(`lynmio:${propName}`);
  }
  return bo[propName] ?? bo[`lynmio:${propName}`];
}

function getExtensionBody(
  bo: any,
  tag: "lynmio:Instructions" | "lynmio:FormSchema" | "lynmio:PayloadTemplate",
): string {
  if (!bo) return "";
  const values = bo.extensionElements?.values;
  if (!Array.isArray(values)) return "";
  const match = values.find(
    (v: any) => v.$type === tag || v.$type === tag.replace("lynmio:", ""),
  );
  return match?.body ?? "";
}

function setExtensionBody(
  modeler: any,
  element: BpmnElementLike,
  tag: "lynmio:Instructions" | "lynmio:FormSchema" | "lynmio:PayloadTemplate",
  text: string,
) {
  if (!modeler || !element) return;
  const modeling = modeler.get("modeling");
  const moddle = modeler.get("moddle");
  const bo = element.businessObject;
  if (!bo || !modeling || !moddle) return;

  let extensionElements = bo.extensionElements;
  if (!extensionElements) {
    extensionElements = moddle.create("bpmn:ExtensionElements", { values: [] });
    modeling.updateModdleProperties(element, bo, { extensionElements });
  }

  const existingValues: any[] = extensionElements.values
    ? [...extensionElements.values]
    : [];
  const filtered = existingValues.filter(
    (v: any) => v.$type !== tag && v.$type !== tag.replace("lynmio:", ""),
  );

  const trimmed = text.trim();
  if (trimmed !== "") {
    const item = moddle.create(tag, { body: text });
    filtered.push(item);
  }

  modeling.updateModdleProperties(element, extensionElements, {
    values: filtered,
  });
}

export const BpmnPropertiesPanel: React.FC<BpmnPropertiesPanelProps> = ({
  selectedElement,
  modeler,
  participants,
  readOnly = false,
  className,
  style,
}) => {
  const bo = selectedElement?.businessObject;
  const elementType = selectedElement?.type ?? "";
  const isUserTask = elementType === "bpmn:UserTask";
  const isServiceTask = elementType === "bpmn:ServiceTask";

  // Name & ID
  const elementId = selectedElement?.id ?? bo?.id ?? "";
  const elementName = bo?.name ?? "";

  // UserTask attributes
  const userTaskFunctionalClass =
    getBoProperty(bo, "hasTaskFunctionalClass") ?? "modeling";
  const userAssigneeId = getBoProperty(bo, "assigneeId") ?? undefined;
  const userIsSkipable = Boolean(getBoProperty(bo, "isSkipable"));
  const userFormSchemaKey = getBoProperty(bo, "formSchemaKey") ?? "";

  // ServiceTask attributes
  const serviceTaskFunctionalClass =
    getBoProperty(bo, "hasTaskFunctionalClass") ?? "tool_dev";
  const serviceImplementation =
    getBoProperty(bo, "hasServiceTaskImplementation") ?? "external_worker";
  const actionKey = getBoProperty(bo, "actionKey") ?? "";
  const maxAttempts = Number(getBoProperty(bo, "maxAttempts") ?? 3);

  // Extension elements local buffers & validation states
  const [instructionsText, setInstructionsText] = useState("");
  const [formSchemaText, setFormSchemaText] = useState("");
  const [formSchemaError, setFormSchemaError] = useState<string | null>(null);

  const [payloadTemplateText, setPayloadTemplateText] = useState("");
  const [payloadTemplateError, setPayloadTemplateError] = useState<
    string | null
  >(null);

  // Sync state whenever selected element changes
  useEffect(() => {
    if (!selectedElement) {
      setInstructionsText("");
      setFormSchemaText("");
      setFormSchemaError(null);
      setPayloadTemplateText("");
      setPayloadTemplateError(null);
      return;
    }

    if (isUserTask) {
      setInstructionsText(getExtensionBody(bo, "lynmio:Instructions"));
      const rawSchema = getExtensionBody(bo, "lynmio:FormSchema");
      setFormSchemaText(rawSchema);
      setFormSchemaError(null);
    } else if (isServiceTask) {
      const rawPayload = getExtensionBody(bo, "lynmio:PayloadTemplate");
      setPayloadTemplateText(rawPayload);
      setPayloadTemplateError(null);
    }
  }, [selectedElement, isUserTask, isServiceTask, bo]);

  // Options
  const functionalClassOptions = useMemo(
    () =>
      TASK_FUNCTIONAL_CLASSES.map((cls) => ({
        label: getTaskFunctionalClassPrefLabel(cls),
        value: cls,
      })),
    [],
  );

  const connectorGroupOptions = useMemo(
    () =>
      Object.entries(SERVICE_CONNECTOR_GROUPS).map(
        ([groupName, connectorTypes]) => ({
          label: groupName,
          options: connectorTypes.map((type) => ({
            label: getServiceConnectorPrefLabel(type),
            value: type,
          })),
        }),
      ),
    [],
  );

  const participantOptions = useMemo(
    () =>
      (participants ?? []).map((p) => ({
        label: p.name || p.code || p.id,
        value: p.id,
      })),
    [participants],
  );

  if (!selectedElement) {
    return (
      <div
        className={className}
        style={{
          padding: 24,
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          ...style,
        }}
      >
        <Empty
          description="Select an element in the diagram to inspect properties"
          image={Empty.PRESENTED_IMAGE_SIMPLE}
        />
      </div>
    );
  }

  const handleUpdateProperty = (propName: string, value: any) => {
    if (readOnly || !modeler || !selectedElement) return;
    const modeling = modeler.get("modeling");
    if (!modeling) return;
    modeling.updateProperties(selectedElement, {
      [propName]: value,
      [`lynmio:${propName}`]: value,
    });
  };

  const handleNameChange = (val: string) => {
    if (readOnly || !modeler || !selectedElement) return;
    const modeling = modeler.get("modeling");
    if (!modeling) return;
    modeling.updateProperties(selectedElement, { name: val });
  };

  const handleInstructionsChange = (val: string) => {
    setInstructionsText(val);
    if (!readOnly && modeler && selectedElement) {
      setExtensionBody(modeler, selectedElement, "lynmio:Instructions", val);
    }
  };

  const handleFormSchemaChange = (val: string) => {
    setFormSchemaText(val);
    if (val.trim() === "") {
      setFormSchemaError(null);
      if (!readOnly && modeler && selectedElement) {
        setExtensionBody(modeler, selectedElement, "lynmio:FormSchema", "");
      }
      return;
    }

    try {
      JSON.parse(val);
      setFormSchemaError(null);
      if (!readOnly && modeler && selectedElement) {
        setExtensionBody(modeler, selectedElement, "lynmio:FormSchema", val);
      }
    } catch (err: any) {
      setFormSchemaError(err?.message ?? "Invalid JSON");
    }
  };

  const handlePayloadTemplateChange = (val: string) => {
    setPayloadTemplateText(val);
    if (val.trim() === "") {
      setPayloadTemplateError(null);
      if (!readOnly && modeler && selectedElement) {
        setExtensionBody(
          modeler,
          selectedElement,
          "lynmio:PayloadTemplate",
          "",
        );
      }
      return;
    }

    try {
      JSON.parse(val);
      setPayloadTemplateError(null);
      if (!readOnly && modeler && selectedElement) {
        setExtensionBody(
          modeler,
          selectedElement,
          "lynmio:PayloadTemplate",
          val,
        );
      }
    } catch (err: any) {
      setPayloadTemplateError(err?.message ?? "Invalid JSON");
    }
  };

  return (
    <div
      className={className}
      style={{
        padding: "16px",
        overflowY: "auto",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 16,
        ...style,
      }}
    >
      <Card
        size="small"
        title={
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text strong>Element Properties</Text>
            <Tag
              color={isUserTask ? "blue" : isServiceTask ? "purple" : "default"}
            >
              {elementType.replace("bpmn:", "")}
            </Tag>
          </div>
        }
      >
        <Form layout="vertical" disabled={readOnly} size="small">
          <Form.Item label="Element ID">
            <Input value={elementId} disabled />
          </Form.Item>

          <Form.Item label="Name">
            <Input
              value={elementName}
              placeholder="e.g. Inspect Avatar Mesh"
              onChange={(e) => handleNameChange(e.target.value)}
            />
          </Form.Item>
        </Form>
      </Card>

      {isUserTask && (
        <Card size="small" title={<Text strong>UserTask Configuration</Text>}>
          <Form layout="vertical" disabled={readOnly} size="small">
            <Form.Item label="Functional Discipline (lynmio:hasTaskFunctionalClass)">
              <Select
                value={userTaskFunctionalClass}
                options={functionalClassOptions}
                onChange={(val) =>
                  handleUpdateProperty("hasTaskFunctionalClass", val)
                }
                showSearch
                filterOption={(input, option) =>
                  (option?.label ?? "")
                    .toLowerCase()
                    .includes(input.toLowerCase())
                }
              />
            </Form.Item>

            <Form.Item label="Assignee (lynmio:assigneeId)">
              <Select
                value={userAssigneeId}
                options={participantOptions}
                allowClear
                placeholder="Unassigned (Claimable)"
                onChange={(val) =>
                  handleUpdateProperty("assigneeId", val ?? null)
                }
                showSearch
                filterOption={(input, option) =>
                  (option?.label ?? "")
                    .toLowerCase()
                    .includes(input.toLowerCase())
                }
              />
            </Form.Item>

            <Form.Item
              label="Skipable (lynmio:isSkipable)"
              valuePropName="checked"
            >
              <Switch
                checked={userIsSkipable}
                onChange={(checked) =>
                  handleUpdateProperty("isSkipable", checked)
                }
              />
            </Form.Item>

            <Form.Item label="Form Schema Key (lynmio:formSchemaKey)">
              <Input
                value={userFormSchemaKey}
                placeholder="e.g. avatar_mesh_review_v1"
                onChange={(e) =>
                  handleUpdateProperty("formSchemaKey", e.target.value)
                }
              />
            </Form.Item>

            <Form.Item label="Instructions (<lynmio:Instructions>)">
              <Input.TextArea
                rows={4}
                value={instructionsText}
                placeholder="Markdown instructions for human performer..."
                onChange={(e) => handleInstructionsChange(e.target.value)}
              />
            </Form.Item>

            <Form.Item
              label="Form Schema (<lynmio:FormSchema>)"
              validateStatus={formSchemaError ? "error" : ""}
              help={formSchemaError}
            >
              <Input.TextArea
                rows={6}
                value={formSchemaText}
                placeholder='{\n  "type": "object",\n  "properties": {\n    "working_now": { "type": "boolean" }\n  }\n}'
                style={{ fontFamily: "monospace", fontSize: 12 }}
                onChange={(e) => handleFormSchemaChange(e.target.value)}
              />
            </Form.Item>
          </Form>
        </Card>
      )}

      {isServiceTask && (
        <Card
          size="small"
          title={<Text strong>ServiceTask Configuration</Text>}
        >
          <Form layout="vertical" disabled={readOnly} size="small">
            <Form.Item label="Functional Discipline (lynmio:hasTaskFunctionalClass)">
              <Select
                value={serviceTaskFunctionalClass}
                options={functionalClassOptions}
                onChange={(val) =>
                  handleUpdateProperty("hasTaskFunctionalClass", val)
                }
                showSearch
                filterOption={(input, option) =>
                  (option?.label ?? "")
                    .toLowerCase()
                    .includes(input.toLowerCase())
                }
              />
            </Form.Item>

            <Form.Item label="Service Implementation (lynmio:hasServiceTaskImplementation)">
              <Select
                value={serviceImplementation}
                options={connectorGroupOptions}
                onChange={(val) =>
                  handleUpdateProperty("hasServiceTaskImplementation", val)
                }
              />
            </Form.Item>

            <Form.Item label="Action Key (lynmio:actionKey)">
              <Input
                value={actionKey}
                placeholder="e.g. dcc.inspect_avatar_mesh"
                onChange={(e) =>
                  handleUpdateProperty("actionKey", e.target.value)
                }
              />
            </Form.Item>

            <Form.Item label="Max Attempts (lynmio:maxAttempts)">
              <InputNumber
                min={1}
                max={10}
                value={maxAttempts}
                onChange={(val) =>
                  handleUpdateProperty("maxAttempts", val ? Number(val) : 3)
                }
                style={{ width: "100%" }}
              />
            </Form.Item>

            <Form.Item
              label="Payload Template (<lynmio:PayloadTemplate>)"
              validateStatus={payloadTemplateError ? "error" : ""}
              help={payloadTemplateError}
            >
              <Input.TextArea
                rows={6}
                value={payloadTemplateText}
                placeholder='{\n  "mesh_path": "{{ asset.usdPath }}",\n  "tolerance_mm": 5.0\n}'
                style={{ fontFamily: "monospace", fontSize: 12 }}
                onChange={(e) => handlePayloadTemplateChange(e.target.value)}
              />
            </Form.Item>
          </Form>
        </Card>
      )}
    </div>
  );
};
