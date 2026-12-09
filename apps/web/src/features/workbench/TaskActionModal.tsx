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
import { useEffect, useRef, useState } from "react";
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

const SUSPEND_PRESETS = [
  { label: "+1h", getValue: () => dayjs().add(1, "hour") },
  { label: "+4h", getValue: () => dayjs().add(4, "hour") },
  {
    label: "Tomorrow 9:00",
    getValue: () =>
      dayjs().add(1, "day").hour(9).minute(0).second(0).millisecond(0),
  },
  { label: "+3d", getValue: () => dayjs().add(3, "day") },
  { label: "+1w", getValue: () => dayjs().add(1, "week") },
];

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
  const [calendarOpen, setCalendarOpen] = useState(false);

  const faultDataInputRef = useRef<any>(null);
  const reworkCommentInputRef = useRef<any>(null);
  const reasonInputRef = useRef<any>(null);
  const participantSelectRef = useRef<any>(null);

  useEffect(() => {
    if (open) {
      form.resetFields();
      if (actionDescriptor?.key === "complete_and_request_review") {
        form.setFieldsValue({ excludeMaker: false });
      } else if (actionDescriptor?.key === "fail") {
        form.setFieldsValue({ faultName: "TASK_FAILED" });
      } else if (actionDescriptor?.key === "protocol_error") {
        form.setFieldsValue({ faultName: "PROTOCOL_ERROR" });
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
        case "suspend_until":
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
      case "suspend_until":
        return `Suspend Until — ${task.code}`;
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
      okText={
        actionKey === "suspend_until" ? "Suspend" : actionDescriptor.label
      }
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
      afterOpenChange={(visible) => {
        if (!visible) {
          setCalendarOpen(false);
          return;
        }
        if (actionKey === "suspend" || actionKey === "suspend_until") {
          setCalendarOpen(true);
        } else {
          setTimeout(() => {
            if (actionKey === "fail" || actionKey === "protocol_error") {
              faultDataInputRef.current?.focus();
            } else if (actionKey === "complete_review_reject") {
              reworkCommentInputRef.current?.focus();
            } else if (actionKey === "skip" || actionKey === "protocol_exit") {
              reasonInputRef.current?.focus();
            } else if (
              actionKey === "nominate" ||
              actionKey === "delegate" ||
              actionKey === "forward"
            ) {
              participantSelectRef.current?.focus();
            }
          }, 50);
        }
      }}
      destroyOnClose
    >
      <Form
        form={form}
        layout="vertical"
        style={{ marginTop: 16 }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            void handleOk();
          }
        }}
      >
        {(actionKey === "nominate" || actionKey === "delegate") && (
          <Form.Item
            name="targetParticipantId"
            label="Participant"
            rules={[{ required: true, message: "Please select a participant" }]}
          >
            <Select
              ref={participantSelectRef}
              showSearch
              autoFocus
              defaultOpen
              placeholder="Select participant"
              optionFilterProp="label"
              options={participantOptions}
              onSelect={(val: string) => {
                form.setFieldValue("targetParticipantId", val);
                void handleOk();
              }}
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
              ref={participantSelectRef}
              mode="multiple"
              showSearch
              autoFocus
              defaultOpen
              placeholder="Select participants (Cmd/Ctrl+Enter to submit)"
              optionFilterProp="label"
              options={participantOptions}
            />
          </Form.Item>
        )}

        {(actionKey === "suspend" || actionKey === "suspend_until") && (
          <Form.Item
            name="suspendUntil"
            label={
              actionKey === "suspend_until"
                ? "Suspend Until"
                : "Suspend Until (Optional)"
            }
            rules={
              actionKey === "suspend_until"
                ? [{ required: true, message: "Please pick a resume time" }]
                : []
            }
          >
            <div>
              <div
                style={{
                  display: "flex",
                  gap: 6,
                  marginBottom: 8,
                  flexWrap: "wrap",
                }}
              >
                {SUSPEND_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      form.setFieldValue("suspendUntil", p.getValue());
                      setCalendarOpen(false);
                    }}
                    style={{
                      padding: "2px 8px",
                      fontSize: 12,
                      borderRadius: 4,
                      border: "1px solid rgba(255, 255, 255, 0.15)",
                      backgroundColor: "rgba(255, 255, 255, 0.06)",
                      color: "var(--text-2, #d4d4d8)",
                      cursor: "pointer",
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <DatePicker
                showTime
                autoFocus
                defaultOpen
                style={{ width: "100%" }}
                open={calendarOpen}
                onOpenChange={setCalendarOpen}
                placeholder="Select resume time"
                disabledDate={(current) =>
                  current?.isBefore(dayjs().startOf("day")) ?? false
                }
              />
            </div>
          </Form.Item>
        )}

        {(actionKey === "fail" || actionKey === "protocol_error") && (
          <>
            <Form.Item
              name="faultName"
              label="Fault Name"
              rules={[{ required: true, message: "Please enter a fault name" }]}
            >
              <Input autoFocus placeholder="e.g. RENDER_FAILED or TIMEOUT" />
            </Form.Item>
            <Form.Item name="faultDataStr" label="Fault Details (JSON / text)">
              <Input.TextArea
                ref={faultDataInputRef}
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
              ref={reasonInputRef}
              autoFocus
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
              ref={reworkCommentInputRef}
              rows={4}
              placeholder="Specify the issues found and requirements for the rework task..."
            />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}
