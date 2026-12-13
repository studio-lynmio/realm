import {
  Alert,
  Button,
  Form,
  Modal,
  message,
  Progress,
  Radio,
  Select,
  Table,
  Tabs,
  Typography,
} from "antd";
import TextArea from "antd/es/input/TextArea";
import { useMemo, useState } from "react";
import {
  type BatchImportResult,
  parseBatchImport,
} from "../../domain/batchImport";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import {
  toTaskFunctionalClassIri,
  toTaskTypeIri,
} from "../../domain/taskTaxonomy";
import type { Context, EntityKind, RealmEntity } from "../../domain/types";

export interface BatchImportModalProps {
  open: boolean;
  onClose: () => void;
  client: RealmDataClient;
  auth: AuthSessionContext;
  contexts?: readonly Context[] | undefined;
  activeContextId?: string | null | undefined;
  onSuccess?: (() => void) | undefined;
}

export function BatchImportModal({
  open,
  onClose,
  client,
  auth,
  contexts = [],
  activeContextId,
  onSuccess,
}: BatchImportModalProps) {
  const [inputText, setInputText] = useState("");
  const [defaultKind, setDefaultKind] = useState<EntityKind>("task");
  const [targetContextId, setTargetContextId] = useState<string | null>(
    activeContextId || null,
  );
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<number | null>(null);

  const parseResult: BatchImportResult = useMemo(() => {
    return parseBatchImport(inputText, defaultKind);
  }, [inputText, defaultKind]);

  const handleExecuteImport = async () => {
    if (parseResult.rows.length === 0) {
      message.warning("No valid entities to import.");
      return;
    }

    try {
      setIsImporting(true);
      const total = parseResult.rows.length;
      let completed = 0;
      const createdByCode = new Map<string, string>(); // code -> id

      let rowIdx = 0;
      for (const row of parseResult.rows) {
        rowIdx++;
        let created: RealmEntity;
        const code =
          row.code ||
          `${row.entityKind.slice(0, 3).toUpperCase()}-${Date.now().toString(36)}-${rowIdx}`;

        if (row.entityKind === "task") {
          created = await client.createTask(
            {
              code,
              name: row.name,
              taskFunctionalClass:
                (row.taskFunctionalClass as any) || "modeling",
              taskStructuralClass:
                (row.taskStructuralClass as any) || "abstract_task",
              hasTaskType: toTaskTypeIri(
                row.taskStructuralClass || "abstract_task",
              ),
              hasTaskFunctionalClass: toTaskFunctionalClassIri(
                row.taskFunctionalClass || "modeling",
              ),
              priority: row.priority || "medium",
              contextId: targetContextId || null,
              estimatedHours: row.estimatedHours ?? null,
              dueAt: row.dueAt ?? null,
              deferUntil: row.deferUntil ?? null,
            },
            auth,
          );
        } else if (row.entityKind === "asset") {
          created = await client.createAsset(
            {
              code,
              name: row.name,
              assetType: (row.assetType as any) || "model",
              contextId: targetContextId || null,
            },
            auth,
          );
        } else {
          created = await client.createContext(
            {
              code,
              name: row.name,
              contextType: (row.contextType as any) || "project",
            },
            auth,
          );
        }

        if (row.code) {
          createdByCode.set(row.code, created.id);
        }

        // Link parent task if PART_OF relationship specified
        if (row.parentCode && createdByCode.has(row.parentCode)) {
          const parentId = createdByCode.get(row.parentCode);
          if (parentId) {
            try {
              await client.linkEntities(created.id, parentId, "PART_OF", auth);
            } catch {
              // Ignore subtask link failure
            }
          }
        }

        // Link target context if specified
        const finalCtxId =
          (row.contextCode && createdByCode.get(row.contextCode)) ||
          targetContextId;
        if (finalCtxId && row.entityKind !== "context") {
          try {
            await client.linkEntities(
              created.id,
              finalCtxId,
              "IN_CONTEXT",
              auth,
            );
          } catch {
            // Ignore context link failure
          }
        }

        completed++;
        setImportProgress(Math.round((completed / total) * 100));
      }

      message.success(`Successfully imported ${completed} entities.`);
      setInputText("");
      onSuccess?.();
      onClose();
    } catch (err) {
      console.error("Batch import error:", err);
      message.error(
        err instanceof Error ? err.message : "Failed to execute batch import",
      );
    } finally {
      setIsImporting(false);
      setImportProgress(null);
    }
  };

  const columns = [
    {
      title: "#",
      dataIndex: "index",
      key: "index",
      width: 48,
    },
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
    },
    {
      title: "Kind",
      dataIndex: "entityKind",
      key: "entityKind",
      width: 80,
    },
    {
      title: "Type",
      key: "type",
      width: 100,
      render: (_: unknown, r: (typeof parseResult.rows)[0]) =>
        r.taskFunctionalClass || r.assetType || r.contextType || "—",
    },
    {
      title: "Priority",
      dataIndex: "priority",
      key: "priority",
      width: 80,
    },
    {
      title: "Due / Est",
      key: "dates",
      width: 120,
      render: (_: unknown, r: (typeof parseResult.rows)[0]) => (
        <span>
          {r.dueAt ? r.dueAt.substring(0, 10) : "—"}
          {r.estimatedHours ? ` (${r.estimatedHours}h)` : ""}
        </span>
      ),
    },
  ];

  return (
    <Modal
      title="Batch Import Entities"
      open={open}
      onCancel={onClose}
      width={720}
      footer={[
        <Button key="cancel" onClick={onClose} disabled={isImporting}>
          Cancel
        </Button>,
        <Button
          key="import"
          type="primary"
          onClick={handleExecuteImport}
          loading={isImporting}
          disabled={parseResult.rows.length === 0}
        >
          Import ({parseResult.summary.validCount} valid)
        </Button>,
      ]}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Default Kind:{" "}
            </Typography.Text>
            <Radio.Group
              size="small"
              value={defaultKind}
              onChange={(e) => setDefaultKind(e.target.value)}
              options={[
                { label: "Task", value: "task" },
                { label: "Asset", value: "asset" },
                { label: "Context", value: "context" },
              ]}
            />
          </div>

          {contexts.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Target Context:
              </Typography.Text>
              <Select
                size="small"
                allowClear
                placeholder="None"
                value={targetContextId}
                onChange={setTargetContextId}
                style={{ width: 180 }}
                options={contexts.map((c) => ({
                  label: c.name,
                  value: c.id,
                }))}
              />
            </div>
          )}
        </div>

        <Tabs
          defaultActiveKey="input"
          items={[
            {
              key: "input",
              label: "Paste CSV / JSON",
              children: (
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 8 }}
                >
                  <TextArea
                    rows={8}
                    placeholder={`Paste RFC-4180 CSV or JSON array:\nname,taskFunctionalClass,taskStructuralClass,priority,estimatedHours,dueAt\n"Task 1",modeling,abstract_task,high,4,2026-12-15\n"Task 2",conform_finish,milestone,urgent,8,2026-12-20`}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    style={{ fontFamily: "monospace", fontSize: 12 }}
                  />
                  <div style={{ fontSize: 11, color: "var(--text-3)" }}>
                    Supported CSV headers: name (required), code,
                    taskFunctionalClass, taskStructuralClass, priority,
                    estimatedHours, dueAt, deferUntil, description, parentCode,
                    contextCode.
                  </div>
                </div>
              ),
            },
            {
              key: "preview",
              label: `Preview (${parseResult.summary.validCount})`,
              children: (
                <Table
                  size="small"
                  rowKey="index"
                  dataSource={parseResult.rows}
                  columns={columns}
                  pagination={{ pageSize: 5 }}
                />
              ),
            },
            ...(parseResult.errors.length > 0
              ? [
                  {
                    key: "errors",
                    label: `Errors (${parseResult.errors.length})`,
                    children: (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          maxHeight: 200,
                          overflowY: "auto",
                        }}
                      >
                        {parseResult.errors.map((err) => (
                          <Alert
                            key={`${err.rowIndex}-${err.message}`}
                            type="error"
                            showIcon
                            message={`Row ${err.rowIndex}: ${err.message}`}
                          />
                        ))}
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />

        {isImporting && importProgress !== null && (
          <Progress percent={importProgress} status="active" />
        )}
      </div>
    </Modal>
  );
}
