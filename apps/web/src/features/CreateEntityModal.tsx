import { Alert, Form, Input, Modal, Select, Tag } from "antd";
import { useEffect, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../domain/client";
import {
  ASSET_TYPES,
  type AssetType,
  CONTEXT_TYPES,
  type ContextType,
  TASK_TYPES,
  type TaskType,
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
  client: RealmDataClient;
  auth: AuthSessionContext;
  onCancel: () => void;
  onCreated: () => Promise<void> | void;
}

const KIND_TITLE: Record<CoreKind, string> = {
  asset: "新建 Asset",
  task: "新建 Task",
  context: "新建 Context",
};

function getSubtypeOptions(kind: CoreKind): readonly string[] {
  switch (kind) {
    case "asset":
      return ASSET_TYPES;
    case "task":
      return TASK_TYPES;
    case "context":
      return CONTEXT_TYPES;
  }
}

export function CreateEntityModal({
  open,
  kind,
  parentTask,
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
            taskType: values.subtype as TaskType,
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
      ? `新建子任务 (${parentTask.code})`
      : KIND_TITLE[kind];

  return (
    <Modal
      open={open}
      title={modalTitle}
      okText="创建"
      cancelText="取消"
      confirmLoading={submitting}
      onCancel={onCancel}
      onOk={() => void handleOk()}
      destroyOnHidden
    >
      {kind === "task" && parentTask && (
        <div style={{ marginBottom: 12 }}>
          <Tag color="blue">
            父任务：{parentTask.code} · {parentTask.name}
          </Tag>
        </div>
      )}
      {errorMsg && (
        <Alert
          type="error"
          showIcon
          message={errorMsg}
          style={{ marginBottom: 16 }}
        />
      )}
      <Form form={form} layout="vertical">
        <Form.Item
          name="code"
          label="Code"
          rules={[{ required: true, message: "请输入唯一 Code（如 CHR-NEW）" }]}
        >
          <Input placeholder="例如 CHR-MOUSE" />
        </Form.Item>
        <Form.Item
          name="name"
          label="名称"
          rules={[{ required: true, message: "请输入实体名称" }]}
        >
          <Input placeholder="例如 小老鼠角色" />
        </Form.Item>
        <Form.Item
          name="subtype"
          label="子类型"
          rules={[{ required: true, message: "请选择子类型" }]}
        >
          <Select
            options={subtypeOptions.map((opt) => ({ label: opt, value: opt }))}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
