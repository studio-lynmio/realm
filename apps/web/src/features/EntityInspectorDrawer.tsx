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
import { useEffect, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../domain/client";
import { canEditEntity, getAllowedNextStatuses } from "../domain/stateMachine";
import { getEntitySubtype, type RealmEntity } from "../domain/types";
import { KindBadge, StatusTag } from "../ui/StatusTag";

export interface EntityInspectorDrawerProps {
  entity: RealmEntity | null;
  client: RealmDataClient;
  auth: AuthSessionContext;
  onClose: () => void;
  onUpdated: (updated: RealmEntity) => void;
}

export function EntityInspectorDrawer({
  entity,
  client,
  auth,
  onClose,
  onUpdated,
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
      width={440}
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
    </Drawer>
  );
}
