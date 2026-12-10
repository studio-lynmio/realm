import {
  Alert,
  Button,
  Card,
  Drawer,
  Form,
  Input,
  InputNumber,
  message,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from "antd";
import type React from "react";
import { useEffect, useState } from "react";
import type { WorkflowTaskBinding } from "../../domain/bpmn/types";
import type { Task } from "../../domain/types";

const { Text, Paragraph } = Typography;

export interface WorkflowTaskCompletionDrawerProps {
  open: boolean;
  onClose: () => void;
  task?:
    | Task
    | {
        id: string;
        name: string;
        status?: string | undefined;
        [key: string]: unknown;
      }
    | null
    | undefined;
  binding?: WorkflowTaskBinding | null | undefined;
  onSubmit: (outputData: Record<string, unknown>) => Promise<void> | void;
  loading?: boolean | undefined;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
}

interface JsonSchemaProperty {
  type?: string | undefined;
  title?: string | undefined;
  description?: string | undefined;
  default?: any;
  enum?: string[] | undefined;
  minimum?: number | undefined;
  maximum?: number | undefined;
  format?: string | undefined;
  items?: { type?: string | undefined } | undefined;
  properties?: Record<string, JsonSchemaProperty> | undefined;
}

interface JsonSchema {
  type?: string | undefined;
  title?: string | undefined;
  description?: string | undefined;
  required?: string[] | undefined;
  properties?: Record<string, JsonSchemaProperty> | undefined;
}

function formatLabel(key: string): string {
  return key.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

export const WorkflowTaskCompletionDrawer: React.FC<
  WorkflowTaskCompletionDrawerProps
> = ({
  open,
  onClose,
  task,
  binding,
  onSubmit,
  loading = false,
  className,
  style,
}) => {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [rawJsonPayload, setRawJsonPayload] = useState("{}");
  const [rawJsonError, setRawJsonError] = useState<string | null>(null);

  // Parse schema from binding if available
  const schema: JsonSchema | null =
    binding?.formSchema && typeof binding.formSchema === "object"
      ? (binding.formSchema as JsonSchema)
      : null;

  const hasProperties =
    schema?.properties && Object.keys(schema.properties).length > 0;

  // Initialize defaults when opened
  useEffect(() => {
    if (!open) return;

    if (hasProperties && schema?.properties) {
      const initialValues: Record<string, any> = {};
      for (const [key, prop] of Object.entries(schema.properties)) {
        if (prop.default !== undefined) {
          initialValues[key] = prop.default;
        } else if (prop.type === "boolean") {
          initialValues[key] = false;
        }
      }
      form.setFieldsValue(initialValues);
    } else {
      setRawJsonPayload("{}");
      setRawJsonError(null);
    }
  }, [open, hasProperties, schema, form.setFieldsValue]);

  const handleFinish = async () => {
    if (hasProperties && schema?.properties) {
      try {
        const values = await form.validateFields();
        // Convert any JSON string inputs for object properties
        const payload: Record<string, unknown> = { ...values };
        for (const [key, prop] of Object.entries(schema.properties)) {
          if (prop.type === "object" && typeof values[key] === "string") {
            try {
              payload[key] = JSON.parse(values[key]);
            } catch {
              // keep as string
            }
          }
        }

        setSubmitting(true);
        await onSubmit(payload);
        message.success("HumanTask completed successfully");
        onClose();
      } catch (err: any) {
        if (err?.errorFields) {
          // validation error
          return;
        }
        message.error(`Completion failed: ${err?.message ?? "unknown error"}`);
      } finally {
        setSubmitting(false);
      }
    } else {
      // Raw JSON submission
      try {
        const parsed = JSON.parse(rawJsonPayload);
        setSubmitting(true);
        await onSubmit(parsed);
        message.success("HumanTask completed successfully");
        onClose();
      } catch (err: any) {
        if (err instanceof SyntaxError) {
          setRawJsonError("Invalid JSON syntax");
        } else {
          message.error(
            `Completion failed: ${err?.message ?? "unknown error"}`,
          );
        }
      } finally {
        setSubmitting(false);
      }
    }
  };

  const renderField = (key: string, prop: JsonSchemaProperty) => {
    const isRequired = schema?.required?.includes(key);
    const label = prop.title ?? formatLabel(key);
    const rules = isRequired
      ? [{ required: true, message: `${label} is required` }]
      : [];

    if (prop.enum && prop.enum.length > 0) {
      return (
        <Form.Item
          key={key}
          name={key}
          label={label}
          rules={rules}
          help={prop.description}
        >
          <Select
            options={prop.enum.map((opt) => ({ label: opt, value: opt }))}
            placeholder={`Select ${label}`}
          />
        </Form.Item>
      );
    }

    if (prop.type === "boolean") {
      return (
        <Form.Item
          key={key}
          name={key}
          label={label}
          valuePropName="checked"
          help={prop.description}
        >
          <Switch />
        </Form.Item>
      );
    }

    if (prop.type === "number" || prop.type === "integer") {
      return (
        <Form.Item
          key={key}
          name={key}
          label={label}
          rules={rules}
          help={prop.description}
        >
          <InputNumber
            style={{ width: "100%" }}
            {...(prop.minimum !== undefined ? { min: prop.minimum } : {})}
            {...(prop.maximum !== undefined ? { max: prop.maximum } : {})}
            placeholder={`Enter ${label}`}
          />
        </Form.Item>
      );
    }

    if (prop.type === "array") {
      return (
        <Form.Item
          key={key}
          name={key}
          label={label}
          rules={rules}
          help={prop.description}
        >
          <Select
            mode="tags"
            placeholder={`Enter items for ${label}`}
            style={{ width: "100%" }}
          />
        </Form.Item>
      );
    }

    if (prop.type === "object") {
      return (
        <Form.Item
          key={key}
          name={key}
          label={label}
          rules={rules}
          help={prop.description ?? "Enter valid JSON object"}
        >
          <Input.TextArea
            rows={4}
            placeholder='{\n  "key": "value"\n}'
            style={{ fontFamily: "monospace", fontSize: 12 }}
          />
        </Form.Item>
      );
    }

    // Default: string
    if (
      prop.format === "textarea" ||
      (prop.description && prop.description.length > 50)
    ) {
      return (
        <Form.Item
          key={key}
          name={key}
          label={label}
          rules={rules}
          help={prop.description}
        >
          <Input.TextArea rows={3} placeholder={`Enter ${label}`} />
        </Form.Item>
      );
    }

    return (
      <Form.Item
        key={key}
        name={key}
        label={label}
        rules={rules}
        help={prop.description}
      >
        <Input placeholder={`Enter ${label}`} />
      </Form.Item>
    );
  };

  return (
    <Drawer
      title={
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span>Complete Task</span>
          {task?.status && <Tag color="blue">{task.status}</Tag>}
        </div>
      }
      open={open}
      onClose={onClose}
      width={520}
      {...(className !== undefined ? { className } : {})}
      {...(style !== undefined ? { style } : {})}
      destroyOnClose
      extra={
        <Space>
          <Button onClick={onClose} disabled={submitting || loading}>
            Cancel
          </Button>
          <Button
            type="primary"
            onClick={handleFinish}
            loading={submitting || loading}
          >
            Complete Task
          </Button>
        </Space>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Task Overview Card */}
        <Card
          size="small"
          style={{
            background: "#161616",
            borderColor: "rgba(255, 255, 255, 0.08)",
          }}
        >
          <Space orientation="vertical" size="small" style={{ width: "100%" }}>
            <div>
              <Text strong style={{ fontSize: 15 }}>
                {task?.name ?? "Workflow Task"}
              </Text>
            </div>
            {binding && (
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Node: <code>{binding.bpmnElementId}</code>
                </Text>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Binding: <Tag>{binding.bindingStatus}</Tag>
                </Text>
              </div>
            )}
            {schema?.description && (
              <Paragraph
                type="secondary"
                style={{ margin: "4px 0 0 0", fontSize: 13 }}
              >
                {schema.description}
              </Paragraph>
            )}
          </Space>
        </Card>

        {/* Dynamic Form Schema or Raw JSON */}
        {hasProperties && schema?.properties ? (
          <div>
            {schema.title && (
              <div style={{ marginBottom: 12 }}>
                <Text strong>{schema.title}</Text>
              </div>
            )}
            <Form form={form} layout="vertical">
              {Object.entries(schema.properties).map(([key, prop]) =>
                renderField(key, prop),
              )}
            </Form>
          </div>
        ) : (
          <div>
            <Alert
              message="No Dynamic Form Schema Bound"
              description="This task does not specify a structured JSON Schema. You can complete it by supplying output data directly as JSON."
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
            />
            <Form layout="vertical">
              <Form.Item
                label="Output Data (JSON)"
                validateStatus={rawJsonError ? "error" : ""}
                help={rawJsonError}
              >
                <Input.TextArea
                  rows={8}
                  value={rawJsonPayload}
                  onChange={(e) => {
                    const text = e.target.value;
                    setRawJsonPayload(text);
                    if (text.trim() === "") {
                      setRawJsonError(null);
                      return;
                    }
                    try {
                      JSON.parse(text);
                      setRawJsonError(null);
                    } catch {
                      setRawJsonError("Invalid JSON syntax");
                    }
                  }}
                  style={{ fontFamily: "monospace", fontSize: 12 }}
                />
              </Form.Item>
            </Form>
          </div>
        )}
      </div>
    </Drawer>
  );
};
