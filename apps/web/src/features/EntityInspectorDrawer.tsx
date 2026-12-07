import {
  Alert,
  Button,
  Descriptions,
  Divider,
  Drawer,
  Input,
  Space,
  Typography,
} from "antd";
import { useEffect, useMemo, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../domain/client";
import { canEditEntity, getAllowedNextStatuses } from "../domain/stateMachine";
import { getSubtreeForTask, type TaskTreeNode } from "../domain/taskTree";
import {
  getEntitySubtype,
  type RealmEntity,
  type Relationship,
  type Task,
} from "../domain/types";
import { KindBadge, StatusTag } from "../ui/StatusTag";

export interface EntityInspectorDrawerProps {
  entity: RealmEntity | null;
  client: RealmDataClient;
  auth: AuthSessionContext;
  allTasks?: readonly Task[];
  relationships?: readonly Relationship[];
  onClose: () => void;
  onUpdated: (updated: RealmEntity) => void;
  onSelectEntityId?: (id: string) => void;
  onFocusTask?: (taskId: string) => void;
  onAddSubtask?: (parentTask: Task) => void;
}

function SubtaskTreeList({
  nodes,
  depth,
  onSelectEntityId,
  onAddSubtask,
}: {
  nodes: readonly TaskTreeNode[];
  depth: number;
  onSelectEntityId?: ((id: string) => void) | undefined;
  onAddSubtask?: ((parentTask: Task) => void) | undefined;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {nodes.map((node) => (
        <div key={node.task.id}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingLeft: depth * 16,
              gap: 8,
            }}
          >
            <Space size={6} style={{ minWidth: 0 }}>
              <Button
                type="link"
                size="small"
                style={{ padding: 0, height: "auto" }}
                onClick={() => onSelectEntityId?.(node.task.id)}
              >
                {node.task.code} · {node.task.name}
              </Button>
              <StatusTag status={node.task.status} />
            </Space>
            {onAddSubtask && (
              <Button
                size="small"
                type="text"
                onClick={() => onAddSubtask(node.task)}
              >
                + Subtask
              </Button>
            )}
          </div>
          {node.children && node.children.length > 0 && (
            <div style={{ marginTop: 4 }}>
              <SubtaskTreeList
                nodes={node.children}
                depth={depth + 1}
                onSelectEntityId={onSelectEntityId}
                onAddSubtask={onAddSubtask}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function EntityInspectorDrawer({
  entity,
  client,
  auth,
  allTasks = [],
  relationships = [],
  onClose,
  onUpdated,
  onSelectEntityId,
  onFocusTask,
  onAddSubtask,
}: EntityInspectorDrawerProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (entity) {
      setName(entity.name);
      setDescription(entity.description);
      setErrorMsg(null);
    }
  }, [entity]);

  const taskSubtree = useMemo(() => {
    if (!entity || entity.entityKind !== "task") {
      return null;
    }
    return getSubtreeForTask(entity.id, allTasks, relationships);
  }, [entity, allTasks, relationships]);

  if (!entity) {
    return <Drawer open={false} onClose={onClose} title="实体检查器" />;
  }

  const transitionCtx = {
    role: auth.role,
    sub: auth.sub,
    actorId: auth.actorId,
    entity,
  };
  const editable = canEditEntity(transitionCtx);
  const nextStatuses = getAllowedNextStatuses(transitionCtx);

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await client.updateEntity(
        {
          id: entity.id,
          entityKind: entity.entityKind,
          name: name.trim() || entity.name,
          description,
        },
        auth,
      );
      onUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleTransition = async (toStatus: string) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await client.transitionEntityStatus(
        entity.id,
        toStatus,
        `UI transition to ${toStatus}`,
        auth,
      );
      onUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open
      width={460}
      onClose={onClose}
      title={
        <Space>
          <span>{entity.code}</span>
          <KindBadge kind={entity.entityKind} />
          <StatusTag status={entity.status} />
        </Space>
      }
    >
      {errorMsg && (
        <Alert
          type="error"
          showIcon
          message={errorMsg}
          style={{ marginBottom: 16 }}
        />
      )}

      <Descriptions column={1} size="small" bordered>
        <Descriptions.Item label="ID">{entity.id}</Descriptions.Item>
        <Descriptions.Item label="Subtype">
          {getEntitySubtype(entity)}
        </Descriptions.Item>
        <Descriptions.Item label="Created By">
          {entity.createdBy}
        </Descriptions.Item>
        <Descriptions.Item label="Updated At">
          {entity.updatedAt}
        </Descriptions.Item>
      </Descriptions>

      <Divider />

      <Space direction="vertical" style={{ width: "100%" }} size="middle">
        <div>
          <Typography.Text strong>名称</Typography.Text>
          <Input
            aria-label="实体名称"
            value={name}
            disabled={!editable || saving}
            onChange={(e) => setName(e.target.value)}
            style={{ marginTop: 4 }}
          />
        </div>

        <div>
          <Typography.Text strong>描述</Typography.Text>
          <Input.TextArea
            aria-label="实体描述"
            rows={3}
            value={description}
            disabled={!editable || saving}
            onChange={(e) => setDescription(e.target.value)}
            style={{ marginTop: 4 }}
          />
        </div>

        <Button
          type="primary"
          disabled={!editable}
          loading={saving}
          onClick={() => void handleSave()}
        >
          保存基础字段
        </Button>
      </Space>

      <Divider />

      <Typography.Text strong>状态流转</Typography.Text>
      <div style={{ marginTop: 8 }}>
        {nextStatuses.length === 0 ? (
          <Typography.Text type="secondary">
            当前角色无可用状态流转
          </Typography.Text>
        ) : (
          <Space wrap>
            {nextStatuses.map((status) => (
              <Button
                key={status}
                size="small"
                loading={saving}
                onClick={() => void handleTransition(status)}
              >
                → {status}
              </Button>
            ))}
          </Space>
        )}
      </div>

      {entity.entityKind === "task" && (
        <>
          <Divider />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 8,
            }}
          >
            <Typography.Text strong>
              Subtasks ({taskSubtree?.doneDescendants ?? 0}/
              {taskSubtree?.totalDescendants ?? 0})
            </Typography.Text>
            <Space size={4}>
              {onFocusTask && (
                <Button
                  size="small"
                  onClick={() => {
                    onFocusTask(entity.id);
                    onClose();
                  }}
                >
                  聚焦
                </Button>
              )}
              {onAddSubtask && (
                <Button
                  size="small"
                  type="primary"
                  onClick={() => onAddSubtask(entity)}
                >
                  + Subtask
                </Button>
              )}
            </Space>
          </div>
          {taskSubtree?.children && taskSubtree.children.length > 0 ? (
            <SubtaskTreeList
              nodes={taskSubtree.children}
              depth={0}
              onSelectEntityId={onSelectEntityId}
              onAddSubtask={onAddSubtask}
            />
          ) : (
            <Typography.Text type="secondary">暂无子任务</Typography.Text>
          )}
        </>
      )}
    </Drawer>
  );
}
