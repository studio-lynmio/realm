import { Alert, Form, Input, Modal, Select, Tag } from "antd";
import { useEffect, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../domain/client";
import {
  ASSET_TYPES,
  type AssetType,
  CONTEXT_TYPES,
  type ContextType,
  TASK_FUNCTIONAL_CLASSES,
  type TaskFunctionalClass,
} from "../domain/types";

export type CoreKind = "asset" | "task" | "context";

export interface ParentTaskRef {
  id: string;
  code: string;
  name: string;
}

export interface CreateEntityModalProps {
  open: boolean;
  kind: CoreKind;
  parentTask?: ParentTaskRef | null;
  initialParentContextId?: string | null;
  client: RealmDataClient;
  auth: AuthSessionContext;
  onCancel: () => void;
  onCreated: () => Promise<void> | void;
}

const KIND_TITLE: Record<CoreKind, string> = {
  asset: "New Asset",
  task: "New Task",
  context: "New Context",
};

function getSubtypeOptions(kind: CoreKind): readonly string[] {
  switch (kind) {
    case "asset":
      return ASSET_TYPES;
    case "task":
      return TASK_FUNCTIONAL_CLASSES;
    case "context":
      return CONTEXT_TYPES;
  }
}

export function CreateEntityModal({
  open,
  kind,
  parentTask,
  initialParentContextId = null,
  client,
  auth,
  onCancel,
  onCreated,
}: CreateEntityModalProps) {
  const [form] = Form.useForm<{
    code: string;
    name: string;
    subtype: string;
  }>();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const subtypeOptions = getSubtypeOptions(kind);

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      form.setFieldsValue({
        code: "",
        name: "",
        subtype: subtypeOptions[0] ?? "",
      });
    }
  }, [open, form, subtypeOptions]);

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      setErrorMsg(null);

      const code = values.code.trim();
      const name = values.name.trim();

      if (kind === "asset") {
        await client.createAsset(
          {
            code,
            name,
            assetType: values.subtype as AssetType,
          },
          auth,
        );
      } else if (kind === "task") {
        await client.createTask(
          {
            code,
            name,
            hasTaskFunctionalClass: values.subtype
              ? `https://lynmio.com/ontology/${values.subtype}`
              : null,
            hasTaskType: "https://lynmio.com/ontology/abstract_task",
            parentTaskId: parentTask?.id ?? null,
          },
          auth,
        );
      } else {
        await client.createContext(
          {
            code,
            name,
            contextType: values.subtype as ContextType,
            ...(initialParentContextId
              ? { parentContextId: initialParentContextId }
              : {}),
          },
          auth,
        );
      }

      await onCreated();
      onCancel();
    } catch (err) {
      if (err && typeof err === "object" && "errorFields" in err) {
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const modalTitle =
    kind === "task" && parentTask
      ? `New Subtask (${parentTask.code})`
      : kind === "context" && initialParentContextId
        ? "New Sub-context"
        : KIND_TITLE[kind];

  return (
    <Modal
      open={open}
      transitionName=""
      maskTransitionName=""
      title={modalTitle}
      okText="Create"
      cancelText="Cancel"
      confirmLoading={submitting}
      onCancel={onCancel}
      onOk={() => void handleOk()}
      destroyOnHidden
    >
      {kind === "task" && parentTask && (
        <div style={{ marginBottom: 12 }}>
          <Tag color="blue">
            Parent: {parentTask.code} · {parentTask.name}
          </Tag>
        </div>
      )}
      {errorMsg && (
        <Alert
          type="error"
          showIcon
          title={errorMsg}
          style={{ marginBottom: 16 }}
        />
      )}
      <Form form={form} layout="vertical">
        <Form.Item
          name="code"
          label="Code"
          rules={[
            {
              required: true,
              message: "Please enter a unique code (e.g. CHR-NEW)",
            },
          ]}
        >
          <Input placeholder="e.g. CHR-MOUSE" />
        </Form.Item>
        <Form.Item
          name="name"
          label="Name"
          rules={[{ required: true, message: "Please enter a name" }]}
        >
          <Input placeholder="e.g. Mouse Character" />
        </Form.Item>
        <Form.Item
          name="subtype"
          label="Subtype"
          rules={[{ required: true, message: "Please select a subtype" }]}
        >
          <Select
            options={subtypeOptions.map((opt) => ({ label: opt, value: opt }))}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
