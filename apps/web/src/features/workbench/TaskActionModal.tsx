import {
  DatePicker,
  Form,
  Input,
  Modal,
  Select,
  Switch,
  Typography,
} from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useEffect } from "react";
import type { TaskOperationDescriptor } from "../../domain/stateMachine";
import type {
  Participant,
  Task,
  TaskOperationPayload,
} from "../../domain/types";

export interface TaskActionModalProps {
  open: boolean;
  task: Task | null;
  actionDescriptor: TaskOperationDescriptor | null;
  participants?: readonly Participant[] | undefined;
  confirmLoading?: boolean | undefined;
  onCancel: () => void;
  onSubmit: (payload: TaskOperationPayload) => Promise<void> | void;
}

interface FormValues {
  targetParticipantId?: string;
  targetParticipantIds?: string[];
  suspendUntil?: Dayjs | null;
  faultName?: string;
  faultDataStr?: string;
  reason?: string;
  reviewerId?: string;
  excludeMaker?: boolean;
  outputDataStr?: string;
  reworkComment?: string;
}

function parseJsonOrNull(raw?: string): Record<string, unknown> | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return { raw: raw.trim() };
  }
}

export function TaskActionModal({
  open,
  task,
  actionDescriptor,
  participants = [],
  confirmLoading = false,
  onCancel,
  onSubmit,
}: TaskActionModalProps) {
  const [form] = Form.useForm<FormValues>();

  useEffect(() => {
    if (open) {
      form.resetFields();
      if (actionDescriptor?.key === "complete_and_request_review") {
        form.setFieldsValue({ excludeMaker: false });
      }
    }
  }, [open, actionDescriptor, form]);

  if (!task || !actionDescriptor) {
    return null;
  }

  const actionKey = actionDescriptor.key;

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      let payload: TaskOperationPayload | null = null;

      switch (actionKey) {
        case "nominate":
          payload = {
            operation: "nominate",
            targetParticipantId: values.targetParticipantId ?? "",
          };
          break;
        case "delegate":
          payload = {
            operation: "delegate",
            targetParticipantId: values.targetParticipantId ?? "",
          };
          break;
        case "forward":
          payload = {
            operation: "forward",
            targetParticipantIds: values.targetParticipantIds ?? [],
          };
          break;
        case "suspend":
          payload = {
            operation: "suspend",
            until: values.suspendUntil
              ? values.suspendUntil.toISOString()
              : null,
          };
          break;
        case "fail":
          payload = {
            operation: "fail",
            faultName: values.faultName?.trim() ?? "TASK_FAILED",
            faultData: parseJsonOrNull(values.faultDataStr),
          };
          break;
        case "protocol_error":
          payload = {
            operation: "protocol_error",
            faultName: values.faultName?.trim() ?? "PROTOCOL_ERROR",
            faultData: parseJsonOrNull(values.faultDataStr),
          };
          break;
        case "skip":
          payload = {
            operation: "skip",
            ...(values.reason?.trim() ? { reason: values.reason.trim() } : {}),
          };
          break;
        case "protocol_exit":
          payload = {
            operation: "protocol_exit",
            ...(values.reason?.trim() ? { reason: values.reason.trim() } : {}),
          };
          break;
        case "complete_and_request_review":
          payload = {
            operation: "complete_and_request_review",
            reviewerId: values.reviewerId || null,
            excludeMaker: values.excludeMaker ?? true,
            outputData: parseJsonOrNull(values.outputDataStr),
          };
          break;
        case "complete_review_reject":
          payload = {
            operation: "complete_review",
            decision: "rejected",
            ...(values.reworkComment?.trim()
              ? { comment: values.reworkComment.trim() }
              : {}),
          };
          break;
        default:
          break;
      }

      if (payload) {
        await onSubmit(payload);
      }
    } catch {
      // validation error
    }
  };

  const participantOptions = participants.map((p) => ({
    value: p.id,
    label: `${p.name} (${p.code})`,
  }));

  const getModalTitle = () => {
    switch (actionKey) {
      case "nominate":
        return `Nominate Owner — ${task.code}`;
      case "delegate":
        return `Delegate Task — ${task.code}`;
      case "forward":
        return `Forward Task — ${task.code}`;
      case "suspend":
        return `Suspend Task — ${task.code}`;
      case "fail":
        return `Fail Task — ${task.code}`;
      case "protocol_error":
        return `Trigger Protocol Error — ${task.code}`;
      case "skip":
        return `Skip Task — ${task.code}`;
      case "protocol_exit":
        return `Force Protocol Exit — ${task.code}`;
      case "complete_and_request_review":
        return `Complete & Request Review — ${task.code}`;
      case "complete_review_reject":
        return `Reject & Request Rework — ${task.code}`;
      default:
        return `${actionDescriptor.label} — ${task.code}`;
    }
  };

  return (
    <Modal
      open={open}
      title={getModalTitle()}
      okText={actionDescriptor.label}
      okButtonProps={{
        danger: actionDescriptor.group === "exception",
        type:
          actionDescriptor.group === "lifecycle" ||
          actionDescriptor.group === "review"
            ? "primary"
            : "default",
      }}
      confirmLoading={confirmLoading}
      onCancel={onCancel}
      onOk={() => void handleOk()}
      destroyOnClose
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
        {(actionKey === "nominate" || actionKey === "delegate") && (
          <Form.Item
            name="targetParticipantId"
            label="Participant"
            rules={[{ required: true, message: "Please select a participant" }]}
          >
            <Select
              showSearch
              placeholder="Select participant"
              optionFilterProp="label"
              options={participantOptions}
            />
          </Form.Item>
        )}

        {actionKey === "forward" && (
          <Form.Item
            name="targetParticipantIds"
            label="Forward To (Potential Owners)"
            rules={[
              {
                required: true,
                message: "Please select at least one participant",
              },
            ]}
          >
            <Select
              mode="multiple"
              showSearch
              placeholder="Select participants"
              optionFilterProp="label"
              options={participantOptions}
            />
          </Form.Item>
        )}

        {actionKey === "suspend" && (
          <Form.Item name="suspendUntil" label="Suspend Until (Optional)">
            <DatePicker
              showTime
              style={{ width: "100%" }}
              placeholder="Select resume time (optional)"
              disabledDate={(current) =>
                current?.isBefore(dayjs().startOf("day")) ?? false
              }
            />
          </Form.Item>
        )}

        {(actionKey === "fail" || actionKey === "protocol_error") && (
          <>
            <Form.Item
              name="faultName"
              label="Fault Name"
              rules={[{ required: true, message: "Please enter a fault name" }]}
            >
              <Input placeholder="e.g. RENDER_FAILED or TIMEOUT" />
            </Form.Item>
            <Form.Item name="faultDataStr" label="Fault Details (JSON / text)">
              <Input.TextArea
                rows={3}
                placeholder='Optional details or JSON payload, e.g. {"exitCode": 1}'
              />
            </Form.Item>
          </>
        )}

        {(actionKey === "skip" || actionKey === "protocol_exit") && (
          <Form.Item
            name="reason"
            label="Reason"
            rules={
              actionKey === "protocol_exit"
                ? [{ required: true, message: "Please enter an exit reason" }]
                : []
            }
          >
            <Input.TextArea
              rows={3}
              placeholder="Reason for skipping or exiting this task..."
            />
          </Form.Item>
        )}

        {actionKey === "complete_and_request_review" && (
          <>
            <Form.Item
              name="reviewerId"
              label="Reviewer"
              help="Leave empty to assign to the default director review pool"
            >
              <Select
                allowClear
                showSearch
                placeholder="Select specific reviewer (optional)"
                optionFilterProp="label"
                options={participantOptions}
              />
            </Form.Item>
            <Form.Item
              name="excludeMaker"
              label="Governance"
              valuePropName="checked"
            >
              <Switch />
              <Typography.Text style={{ marginLeft: 8 }} type="secondary">
                Exclude maker from reviewing (Four-Eyes Principle)
              </Typography.Text>
            </Form.Item>
            <Form.Item
              name="outputDataStr"
              label="Output Artifact / Delivery Data (JSON)"
            >
              <Input.TextArea
                rows={3}
                placeholder='e.g. {"deliveryUrl": "https://...", "version": "v1.2"}'
              />
            </Form.Item>
          </>
        )}

        {actionKey === "complete_review_reject" && (
          <Form.Item
            name="reworkComment"
            label="Rework Requirements / Feedback"
            rules={[
              {
                required: true,
                message: "Please describe what needs to be reworked",
              },
            ]}
          >
            <Input.TextArea
              rows={4}
              placeholder="Specify the issues found and requirements for the rework task..."
            />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}
