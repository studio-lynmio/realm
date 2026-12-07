import { useQuery } from "@tanstack/react-query";
import { Button, Popover, Select, Tooltip, Typography } from "antd";
import { useEffect, useMemo, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type { RealmEntity, Relationship, Task } from "../../domain/types";
import {
  IconAdd,
  IconCaretRight,
  IconClose,
  IconRelationships,
} from "../../ui/icons";
import { StatusGlyph } from "../../ui/status-glyph";

export interface EntityRelationsSectionProps {
  entity: RealmEntity;
  client: RealmDataClient;
  auth: AuthSessionContext;
  editable: boolean;
  allTasks: readonly Task[];
  relationships: readonly Relationship[];
  onSelectEntityId?: (id: string) => void;
  onRelationshipsChanged?: () => void;
  onError: (msg: string | null) => void;
}

export function EntityRelationsSection({
  entity,
  client,
  auth,
  editable,
  allTasks,
  relationships,
  onSelectEntityId,
  onRelationshipsChanged,
  onError,
}: EntityRelationsSectionProps) {
  const [relationsCollapsed, setRelationsCollapsed] = useState(false);
  const [relationsTab, setRelationsTab] = useState<"dependencies" | "related">(
    "dependencies",
  );
  const [addRelationOpen, setAddRelationOpen] = useState(false);
  const [depDirection, setDepDirection] = useState<"waiting_on" | "blocking">(
    "waiting_on",
  );
  const [relatedType, setRelatedType] = useState<
    "INPUT_TO" | "OUTPUT_OF" | "IN_CONTEXT" | "DERIVED_FROM" | "DELIVERED_TO"
  >("INPUT_TO");
  const [targetEntityId, setTargetEntityId] = useState<string | null>(null);
  const [relationSubmitting, setRelationSubmitting] = useState(false);

  const waitingOnRels = useMemo(
    () =>
      entity.entityKind === "task"
        ? relationships.filter(
            (r) =>
              r.relationshipType === "DEPENDS_ON" && r.sourceId === entity.id,
          )
        : [],
    [entity, relationships],
  );

  const blocksRels = useMemo(
    () =>
      entity.entityKind === "task"
        ? relationships.filter(
            (r) =>
              r.relationshipType === "DEPENDS_ON" && r.targetId === entity.id,
          )
        : [],
    [entity, relationships],
  );

  const relatedRels = useMemo(
    () =>
      relationships.filter(
        (r) =>
          (r.sourceId === entity.id || r.targetId === entity.id) &&
          r.relationshipType !== "PART_OF" &&
          r.relationshipType !== "DEPENDS_ON",
      ),
    [entity.id, relationships],
  );

  const depCount = waitingOnRels.length + blocksRels.length;
  const relCount = relatedRels.length;

  useEffect(() => {
    if (depCount === 0 && relCount > 0) {
      setRelationsTab("related");
    } else if (depCount > 0) {
      setRelationsTab("dependencies");
    }
  }, [depCount, relCount]);

  const { data: candidateEntities = [] } = useQuery<RealmEntity[]>({
    queryKey: ["all-entities-for-relations", auth.role, auth.sub],
    queryFn: () => client.listAllEntities(auth),
    enabled: addRelationOpen || depCount + relCount > 0,
  });

  const entityLookup = useMemo(() => {
    const map = new Map<string, RealmEntity>();
    for (const t of allTasks) {
      map.set(t.id, t);
    }
    for (const e of candidateEntities) {
      map.set(e.id, e);
    }
    return map;
  }, [allTasks, candidateEntities]);

  const handleAddRelation = async () => {
    if (!targetEntityId || !editable) return;
    setRelationSubmitting(true);
    onError(null);
    try {
      if (relationsTab === "dependencies") {
        const sourceId =
          depDirection === "waiting_on" ? entity.id : targetEntityId;
        const targetId =
          depDirection === "waiting_on" ? targetEntityId : entity.id;
        await client.linkEntities(sourceId, targetId, "DEPENDS_ON", auth);
      } else {
        await client.linkEntities(entity.id, targetEntityId, relatedType, auth);
      }
      setTargetEntityId(null);
      setAddRelationOpen(false);
      onRelationshipsChanged?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setRelationSubmitting(false);
    }
  };

  const handleRemoveRelation = async (relId: string) => {
    if (!editable) return;
    setRelationSubmitting(true);
    onError(null);
    try {
      await client.unlinkEntities(relId, auth);
      onRelationshipsChanged?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setRelationSubmitting(false);
    }
  };

  const candidateOptions = (
    relationsTab === "dependencies"
      ? allTasks
      : candidateEntities.length > 0
        ? candidateEntities
        : allTasks
  )
    .filter((item) => item.id !== entity.id && !item.deletedAt)
    .map((item) => ({
      value: item.id,
      label: `${item.code} · ${item.name}`,
    }));

  const addRelationPopoverContent = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        width: 280,
      }}
    >
      {entity.entityKind === "task" && (
        <div style={{ display: "flex", gap: 6 }}>
          <Button
            size="small"
            type={relationsTab === "dependencies" ? "primary" : "default"}
            onClick={() => {
              setRelationsTab("dependencies");
              setTargetEntityId(null);
            }}
          >
            Dependency
          </Button>
          <Button
            size="small"
            type={relationsTab === "related" ? "primary" : "default"}
            onClick={() => {
              setRelationsTab("related");
              setTargetEntityId(null);
            }}
          >
            Related
          </Button>
        </div>
      )}

      {relationsTab === "dependencies" ? (
        <Select
          size="small"
          value={depDirection}
          onChange={setDepDirection}
          options={[
            { value: "waiting_on", label: "Blocked by" },
            { value: "blocking", label: "Blocking" },
          ]}
        />
      ) : (
        <Select
          size="small"
          value={relatedType}
          onChange={setRelatedType}
          options={[
            { value: "INPUT_TO", label: "Input To" },
            { value: "OUTPUT_OF", label: "Output Of" },
            { value: "IN_CONTEXT", label: "In Context" },
            { value: "DERIVED_FROM", label: "Derived From" },
            { value: "DELIVERED_TO", label: "Delivered To" },
          ]}
        />
      )}

      <Select
        size="small"
        showSearch
        placeholder="Search item..."
        optionFilterProp="label"
        value={targetEntityId}
        onChange={setTargetEntityId}
        options={candidateOptions}
      />

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <Button
          size="small"
          type="primary"
          loading={relationSubmitting}
          disabled={!targetEntityId}
          onClick={() => void handleAddRelation()}
        >
          Add
        </Button>
      </div>
    </div>
  );

  const renderRelationRow = (
    relId: string,
    otherId: string,
    badgeText: string,
  ) => {
    const other = entityLookup.get(otherId);
    return (
      <div
        key={relId}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "4px 6px",
          borderRadius: 4,
          borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
        }}
      >
        <button
          type="button"
          className="realm-breadcrumb-item"
          style={{
            fontSize: "var(--fs-control)",
            color: "var(--text-2)",
            minWidth: 0,
          }}
          onClick={() => other && onSelectEntityId?.(other.id)}
        >
          <StatusGlyph status={other?.status ?? "todo"} size={14} />
          <span
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {other ? other.name : otherId.slice(0, 8)}
          </span>
        </button>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: "var(--fs-meta)", color: "var(--text-4)" }}>
            {badgeText}
          </span>
          {editable && (
            <button
              type="button"
              aria-label="Remove relation"
              className="realm-icon-btn"
              onClick={() => void handleRemoveRelation(relId)}
            >
              <IconClose size={12} />
            </button>
          )}
        </span>
      </div>
    );
  };

  return (
    <div style={depCount > 0 || relCount > 0 ? { marginTop: 10 } : undefined}>
      {depCount === 0 && relCount === 0 ? (
        editable ? (
          <Popover
            open={addRelationOpen}
            onOpenChange={(open) => {
              setAddRelationOpen(open);
              if (open && entity.entityKind !== "task") {
                setRelationsTab("related");
              }
            }}
            trigger="click"
            placement="bottomLeft"
            content={addRelationPopoverContent}
          >
            <button
              type="button"
              className="realm-add-task-btn"
              style={{
                position: "relative",
                fontSize: "var(--fs-section)",
                fontWeight: 500,
                color: "var(--text-2)",
                padding: "6px 0",
              }}
            >
              <span
                style={{
                  position: "absolute",
                  left: -24,
                  width: 20,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <IconRelationships size={15} />
              </span>
              <span>Add dependency or relation</span>
            </button>
          </Popover>
        ) : null
      ) : (
        <>
          <div
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: relationsCollapsed ? 0 : 10,
            }}
          >
            <button
              type="button"
              aria-label={
                relationsCollapsed ? "Expand relations" : "Collapse relations"
              }
              onClick={() => setRelationsCollapsed((prev) => !prev)}
              style={{
                position: "absolute",
                left: -24,
                width: 20,
                height: 20,
                border: "none",
                background: "transparent",
                color: "var(--text-3)",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 0,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  transform: relationsCollapsed
                    ? "rotate(0deg)"
                    : "rotate(90deg)",
                  transition: "transform 0.15s ease",
                }}
              >
                <IconCaretRight size={13} />
              </span>
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              {entity.entityKind === "task" && (
                <button
                  type="button"
                  className={`realm-view-tab realm-view-tab--neutral${relationsTab === "dependencies" ? " realm-view-tab--active" : ""}`}
                  style={{
                    height: 30,
                    fontSize: "var(--fs-section)",
                    fontWeight: 600,
                    gap: 8,
                    alignItems: "baseline",
                  }}
                  onClick={() => {
                    setRelationsCollapsed(false);
                    setRelationsTab("dependencies");
                  }}
                >
                  <span>Dependencies</span>
                  <span
                    style={{
                      fontSize: "var(--fs-meta)",
                      fontWeight: 500,
                      color: "var(--text-3)",
                    }}
                  >
                    {depCount}
                  </span>
                </button>
              )}
              <button
                type="button"
                className={`realm-view-tab realm-view-tab--neutral${relationsTab === "related" ? " realm-view-tab--active" : ""}`}
                style={{
                  height: 30,
                  fontSize: "var(--fs-section)",
                  fontWeight: 600,
                  gap: 8,
                  alignItems: "baseline",
                }}
                onClick={() => {
                  setRelationsCollapsed(false);
                  setRelationsTab("related");
                }}
              >
                <span>Related</span>
                <span
                  style={{
                    fontSize: "var(--fs-meta)",
                    fontWeight: 500,
                    color: "var(--text-3)",
                  }}
                >
                  {relCount}
                </span>
              </button>
            </div>

            {editable && (
              <Popover
                open={addRelationOpen}
                onOpenChange={setAddRelationOpen}
                trigger="click"
                placement="bottomRight"
                content={addRelationPopoverContent}
              >
                <Tooltip title="Add dependency or relation" placement="top">
                  <button
                    type="button"
                    aria-label="Add dependency or relation"
                    className="realm-subtle-icon-btn"
                  >
                    <IconAdd size={14} />
                  </button>
                </Tooltip>
              </Popover>
            )}
          </div>

          {!relationsCollapsed && (
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {relationsTab === "dependencies" ? (
                <>
                  {waitingOnRels.map((rel) =>
                    renderRelationRow(rel.id, rel.targetId, "Blocked by"),
                  )}
                  {blocksRels.map((rel) =>
                    renderRelationRow(rel.id, rel.sourceId, "Blocks"),
                  )}
                  {depCount === 0 && (
                    <Typography.Text
                      type="secondary"
                      style={{ fontSize: "var(--fs-meta)" }}
                    >
                      No dependencies
                    </Typography.Text>
                  )}
                </>
              ) : (
                <>
                  {relatedRels.map((rel) =>
                    renderRelationRow(
                      rel.id,
                      rel.sourceId === entity.id ? rel.targetId : rel.sourceId,
                      rel.relationshipType,
                    ),
                  )}
                  {relCount === 0 && (
                    <Typography.Text
                      type="secondary"
                      style={{ fontSize: "var(--fs-meta)" }}
                    >
                      No related items
                    </Typography.Text>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
