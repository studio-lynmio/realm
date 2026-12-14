import { useQuery } from "@tanstack/react-query";
import { Alert, App as AntdApp, Input } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type ExternalLinkRule,
  loadExternalLinkRules,
  type ResolvedExternalLink,
  resolveExternalLink,
  saveExternalLinkRules,
} from "../../domain/externalLinks";
import {
  canEditEntity,
  evaluateAvailableTaskOperations,
} from "../../domain/stateMachine";
import type {
  Context,
  Participant,
  ProvActivity,
  RealmEntity,
  Task,
} from "../../domain/types";
import {
  DEFAULT_ACTIONS_COLUMN_CONFIG,
  DEFAULT_STATUS_COLUMN_CONFIG,
} from "../../domain/viewSettings";
import type { TaskActionDescriptor } from "../../ui/outliner/outlinerTypes";
import { TaskActionModal } from "../workbench/TaskActionModal";
import { useTaskTransitionRules } from "../workbench/useTaskTransitionRules";
import { WorkflowTaskCompletionDrawer } from "../workflows";
import { EntityAttachmentsSection } from "./EntityAttachmentsSection";
import { EntityDetailHeader } from "./EntityDetailHeader";
import {
  type DetailContainerMode,
  EntityDetailShell,
  readStoredDetailMode,
} from "./EntityDetailShell";
import { EntityExtraPropertiesSection } from "./EntityExtraPropertiesSection";
import { EntityIdentityBar } from "./EntityIdentityBar";
import { EntityNotesSection } from "./EntityNotesSection";
import { EntityPropertyGrid } from "./EntityPropertyGrid";
import { EntityRelationsSection } from "./EntityRelationsSection";
import { EntityFloatingRail, EntityRightPanelContent } from "./EntityRightRail";
import { EntitySubtasksSection } from "./EntitySubtasksSection";
import {
  useEntityDetailActions,
  useEntityDetailBreadcrumbs,
  useEntityDetailContextToggle,
  useEntityDetailDependencies,
  useEntityDetailLayout,
} from "./useEntityDetailActions";
import { useEntityDetailMutations } from "./useEntityDetailMutations";

export type { EntityDetailViewProps } from "./useEntityDetailActions";
export type { DetailContainerMode };
export { readStoredDetailMode };

import type { EntityDetailViewProps } from "./useEntityDetailActions";

export function EntityDetailView(props: EntityDetailViewProps) {
  const {
    entity,
    client,
    auth,
    allTasks = [],
    relationships = [],
    containerMode: controlledContainerMode,
    onContainerModeChange,
    onClose,
    onUpdated,
    onSelectEntityId,
    onSelectContext,
    onFocusTask,
    onCopyCode,
    onOpenInNewTab,
    onCopyLink,
    onCopyMarkdownLink,
    onDeleteEntity,
    onMoveTask,
    onTransitionTaskStatus,
    onRelationshipsChanged,
    onNavigateToDocument,
  } = props;

  const { modal, message } = AntdApp.useApp();
  const [name, setName] = useState(() => entity?.name ?? "");
  const [description, setDescription] = useState(
    () => entity?.description ?? "",
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [externalLinkRules, setExternalLinkRules] = useState<
    ExternalLinkRule[]
  >(() => loadExternalLinkRules());

  useEffect(() => {
    setName(entity?.name ?? "");
    setDescription(entity?.description ?? "");
    setErrorMsg(null);
  }, [entity?.name, entity?.description]);

  const { data: contextEntitiesRaw = [] } = useQuery<RealmEntity[]>({
    queryKey: ["entities", "context", auth.role, auth.sub],
    queryFn: () => client.listEntities("context", auth),
    enabled: Boolean(entity),
  });

  const allContexts = useMemo<Context[]>(
    () =>
      contextEntitiesRaw.filter(
        (e): e is Context => e.entityKind === "context" && !e.deletedAt,
      ),
    [contextEntitiesRaw],
  );

  const {
    taskSubtree,
    parentBreadcrumbs,
    attachedContextIds,
    contextBreadcrumb,
    contextBreadcrumbs,
  } = useEntityDetailBreadcrumbs({
    entity,
    allTasks,
    relationships,
    allContexts,
  });

  const taskById = useMemo(
    () => new Map(allTasks.map((t) => [t.id, t])),
    [allTasks],
  );
  const entityRelationships = useMemo(
    () =>
      entity
        ? relationships.filter(
            (r) => r.sourceId === entity.id || r.targetId === entity.id,
          )
        : [],
    [entity, relationships],
  );

  const { waitingOnTasks, blockingTasks } = useEntityDetailDependencies({
    entity,
    relationships,
    taskById,
  });

  const { data: provActivities = [] } = useQuery<ProvActivity[]>({
    queryKey: ["prov", entity?.id ?? "none", auth.role, auth.sub],
    queryFn: () =>
      entity ? client.listProvActivities(entity.id, auth) : Promise.resolve([]),
    enabled: Boolean(entity),
  });

  const { data: participants = [] } = useQuery<Participant[]>({
    queryKey: ["participants", auth.role, auth.sub],
    queryFn: async () =>
      (await client.listEntities("participant", auth)).filter(
        (e): e is Participant => e.entityKind === "participant",
      ),
  });

  const participantNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of participants) {
      map.set(p.id, p.name || p.code || p.id);
    }
    return map;
  }, [participants]);

  const getTaskOwnerLabel = useCallback(
    (task: Task) =>
      task.assigneeId
        ? (participantNameById.get(task.assigneeId) ??
          task.assigneeId.slice(0, 8))
        : null,
    [participantNameById],
  );

  const editable = entity
    ? canEditEntity({
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        entity,
      })
    : false;

  const {
    runEntityUpdate,
    handleAutoSaveName,
    handleAutoSaveDescription,
    handleTransition,
    handlePriorityChange,
    handleTaskFunctionalClassChange,
    handleTaskStructuralClassChange,
    handleServiceConnectorTypeChange,
    handleScheduleChange,
  } = useEntityDetailMutations({
    entity,
    client,
    auth,
    editable,
    name,
    description,
    setName,
    setSaving,
    setErrorMsg,
    onUpdated,
  });

  const transitionRules = useTaskTransitionRules(client, auth);

  const currentTaskActions: readonly TaskActionDescriptor[] = useMemo(() => {
    if (entity?.entityKind !== "task") return [];
    return evaluateAvailableTaskOperations(transitionRules, {
      task: entity,
      role: auth.role,
      sub: auth.sub,
      actorId: auth.actorId,
      relationships,
    });
  }, [entity, auth, relationships, transitionRules]);

  const {
    actionModalState,
    setActionModalState,
    workflowCompleteState,
    setWorkflowCompleteState,
    handleTaskAction,
    handleExecuteModalAction,
    handleWorkflowCompleteSubmit,
  } = useEntityDetailActions({
    entityId: entity?.id,
    auth,
    client,
    relationships,
    allTasks,
    runEntityUpdate,
    onTransitionTaskStatus,
    setErrorMsg,
    message,
  });

  const handleToggleContext = useEntityDetailContextToggle({
    entity,
    attachedContextIds,
    relationships,
    client,
    auth,
    runEntityUpdate,
    onRelationshipsChanged,
  });

  const {
    containerMode,
    rightCollapsed,
    rightTab,
    setRightTab,
    toggleContainerMode,
    toggleRightCollapsed,
    handleCopyId,
    handlePopOutNewTab,
    statusMenuItems,
    priorityMenuItems,
    moreMenuItems,
  } = useEntityDetailLayout({
    entity,
    editable,
    auth,
    controlledContainerMode,
    onContainerModeChange,
    onCopyCode,
    onOpenInNewTab,
    onCopyLink,
    onCopyMarkdownLink,
    onFocusTask,
    onClose,
    onDeleteEntity,
    client,
    runEntityUpdate,
    handleTransition,
    handlePriorityChange,
    modal,
    message,
  });

  if (!entity) return null;

  const subtaskGroups =
    entity.entityKind === "task" && taskSubtree?.subRows
      ? [{ key: "subtasks", label: "Subtasks", nodes: taskSubtree.subRows }]
      : [];

  const headerTitle = (
    <EntityDetailHeader
      entity={entity}
      editable={editable}
      contextBreadcrumb={contextBreadcrumb}
      contextBreadcrumbs={contextBreadcrumbs}
      attachedContextIds={attachedContextIds}
      allContexts={allContexts}
      parentBreadcrumbs={parentBreadcrumbs}
      allTasks={allTasks}
      relationships={relationships}
      moreMenuItems={moreMenuItems}
      containerMode={containerMode}
      onToggleContainerMode={toggleContainerMode}
      {...(onSelectEntityId ? { onSelectEntityId } : {})}
      {...(onSelectContext ? { onSelectContext } : {})}
      onToggleContext={handleToggleContext}
      onChangeContext={(nextContextId) =>
        runEntityUpdate(() =>
          client.updateEntity(
            {
              id: entity.id,
              entityKind: entity.entityKind,
              contextId: nextContextId,
            },
            auth,
          ),
        )
      }
      {...(onMoveTask ? { onMoveTask } : {})}
      {...(onFocusTask ? { onFocusTask } : {})}
      onPopOutNewTab={handlePopOutNewTab}
      onClose={onClose}
    />
  );

  const leftWorkspace = (
    <div
      style={
        containerMode === "modal"
          ? {
              height: "100%",
              overflowY: "auto",
              padding: "20px 28px",
              display: "flex",
              alignItems: "flex-start",
              gap: 12,
              backgroundColor: "#111111",
            }
          : { minWidth: 0 }
      }
    >
      <div
        style={{
          flex: 1,
          minWidth: 0,
          maxWidth: 1020,
          width: "100%",
          margin: "0 auto",
          padding: "8px 32px 24px",
        }}
      >
        {errorMsg && (
          <Alert
            type="error"
            showIcon
            title={errorMsg}
            style={{ marginBottom: 16 }}
          />
        )}

        <EntityIdentityBar
          entity={entity}
          editable={editable}
          onChangeTaskStructuralClass={handleTaskStructuralClassChange}
          onChangeServiceConnectorType={handleServiceConnectorTypeChange}
          onChangeTaskFunctionalClass={handleTaskFunctionalClassChange}
          {...(entity.entityKind === "task"
            ? {
                onToggleSkipable: (next: boolean) =>
                  runEntityUpdate(() =>
                    client.updateEntity(
                      { id: entity.id, entityKind: "task", isSkipable: next },
                      auth,
                    ),
                  ),
              }
            : {})}
          onCopyId={handleCopyId}
        />

        <Input
          aria-label="Entity name"
          variant="borderless"
          value={name}
          disabled={!editable || saving}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void handleAutoSaveName()}
          onPressEnter={() => void handleAutoSaveName()}
          style={{
            fontSize: "var(--fs-title)",
            fontWeight: 700,
            color: "var(--text-1)",
            padding: "2px 0",
            marginBottom: 4,
          }}
        />

        <div style={{ marginBottom: 12 }}>
          <Input.TextArea
            aria-label="Entity description"
            variant="borderless"
            rows={1}
            autoSize={{ minRows: 1, maxRows: 8 }}
            value={description}
            placeholder="Add description..."
            disabled={!editable || saving}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => void handleAutoSaveDescription()}
            style={{
              fontSize: "var(--fs-body)",
              color: "var(--text-body)",
              padding: "2px 0",
              transition: "none",
            }}
          />
        </div>

        <EntityPropertyGrid
          entity={entity}
          editable={editable}
          saving={saving}
          statusMenuItems={statusMenuItems}
          priorityMenuItems={priorityMenuItems}
          waitingOnTasks={waitingOnTasks}
          blockingTasks={blockingTasks}
          onScheduleChange={handleScheduleChange}
          externalLinkRules={externalLinkRules}
          onSaveExternalLinks={(nextLinks) =>
            runEntityUpdate(() =>
              client.setEntityExternalLinks(entity.id, nextLinks, auth),
            )
          }
          onSaveExternalLinkRules={(nextRules) => {
            setExternalLinkRules(nextRules);
            saveExternalLinkRules(nextRules);
          }}
          onNotifySuccess={(msg) => void message.success(msg)}
          {...(entity.entityKind === "task"
            ? {
                taskActions: currentTaskActions,
                onTaskActionSelect: (key: string) => {
                  void handleTaskAction(entity as Task, key);
                },
              }
            : {})}
          {...(onSelectEntityId ? { onSelectEntityId } : {})}
        />

        <EntityExtraPropertiesSection
          entity={entity}
          client={client}
          editable={
            editable &&
            entity.entityKind !== "participant" &&
            entity.entityKind !== "document"
          }
          saving={saving}
          onSaveExtraProperties={(nextExtra) =>
            runEntityUpdate(() =>
              client.updateEntity(
                {
                  id: entity.id,
                  entityKind: entity.entityKind,
                  extraProperties: nextExtra,
                },
                auth,
              ),
            )
          }
        />

        <div
          style={{
            paddingTop: 4,
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            {entity.entityKind === "task" && (
              <EntitySubtasksSection
                entity={entity}
                auth={auth}
                relationships={relationships}
                subtaskGroups={subtaskGroups}
                totalDescendants={taskSubtree?.totalDescendants ?? 0}
                composerVisibleFields={props.composerVisibleFields ?? []}
                composerFieldOptions={props.composerFieldOptions ?? []}
                dimFinalized={props.dimFinalized}
                ownerDisplayMode={props.ownerDisplayMode}
                showActionTooltips={props.showActionTooltips}
                defaultContextId={
                  props.defaultContextId ??
                  (entity.entityKind === "task" ? entity.contextId : null)
                }
                contextOptions={props.contextOptions}
                getTaskOwnerLabel={getTaskOwnerLabel}
                getTaskActions={(t) =>
                  evaluateAvailableTaskOperations(transitionRules, {
                    task: t,
                    role: auth.role,
                    sub: auth.sub,
                    actorId: auth.actorId,
                    relationships,
                  })
                }
                onTaskAction={handleTaskAction}
                onChangeComposerFields={props.onChangeComposerFields}
                taskTypeOptions={props.taskTypeOptions}
                onSelectEntityId={onSelectEntityId}
                onFocusTask={onFocusTask}
                onClose={onClose}
                onCopyLink={onCopyLink}
                onCopyMarkdownLink={onCopyMarkdownLink}
                onCopyCode={onCopyCode}
                externalLinkRules={externalLinkRules}
                onSaveExternalLinkRules={(nextRules) => {
                  setExternalLinkRules([...nextRules]);
                  saveExternalLinkRules([...nextRules]);
                }}
                resolveTaskExternalLinks={(t) =>
                  (t.externalLinks ?? [])
                    .map((l) => resolveExternalLink(l, externalLinkRules))
                    .filter((x): x is ResolvedExternalLink => x !== null)
                }
                resolveCandidateExternalLink={(url) =>
                  resolveExternalLink({ id: "preview", url }, externalLinkRules)
                }
                onSaveTaskExternalLinks={async (t, nextLinks) => {
                  const updated = await client.setEntityExternalLinks(
                    t.id,
                    nextLinks,
                    auth,
                  );
                  onUpdated(updated);
                }}
                actionsColumnConfig={DEFAULT_ACTIONS_COLUMN_CONFIG}
                statusColumnConfig={DEFAULT_STATUS_COLUMN_CONFIG}
                onOpenInNewTab={onOpenInNewTab}
                onOpenInDrawer={props.onOpenInDrawer}
                onToggleArchive={props.onToggleArchive}
                onDeleteEntity={onDeleteEntity}
                onRenameTask={props.onRenameTask}
                onCreateSubtask={props.onCreateSubtask}
                onTransitionTaskStatus={onTransitionTaskStatus}
                onChangeTaskPriority={props.onChangeTaskPriority}
                onMoveTask={onMoveTask}
              />
            )}

            <EntityRelationsSection
              entity={entity}
              client={client}
              auth={auth}
              editable={editable}
              allTasks={allTasks}
              relationships={relationships}
              {...(onSelectEntityId ? { onSelectEntityId } : {})}
              {...(onRelationshipsChanged ? { onRelationshipsChanged } : {})}
              onError={setErrorMsg}
            />

            <EntityAttachmentsSection
              entity={entity}
              client={client}
              auth={auth}
              editable={editable}
              onUpdateEntity={onUpdated}
              {...(onNavigateToDocument ? { onNavigateToDocument } : {})}
              {...(onRelationshipsChanged ? { onRelationshipsChanged } : {})}
            />
          </div>

          <EntityNotesSection
            entityId={entity.id}
            notes={entity.notes ?? ""}
            editable={editable}
            onSaveNotes={async (nextNotes) => {
              const updated = await client.setEntityNotes(
                entity.id,
                nextNotes,
                auth,
              );
              onUpdated(updated);
            }}
          />
        </div>
      </div>
      {containerMode === "modal" && (
        <EntityFloatingRail
          rightCollapsed={rightCollapsed}
          rightTab={rightTab}
          onToggleRightCollapsed={toggleRightCollapsed}
          onSelectRightTab={setRightTab}
        />
      )}
    </div>
  );

  return (
    <>
      <EntityDetailShell
        containerMode={containerMode}
        rightCollapsed={rightCollapsed}
        rightTab={rightTab}
        onSelectRightTab={setRightTab}
        headerTitle={headerTitle}
        leftWorkspace={leftWorkspace}
        rightPanelContent={
          <EntityRightPanelContent
            entity={entity}
            rightTab={rightTab}
            provActivities={provActivities}
            entityRelationships={entityRelationships}
            taskById={taskById}
            {...(onSelectEntityId ? { onSelectEntityId } : {})}
          />
        }
        onClose={onClose}
      />
      {actionModalState && (
        <TaskActionModal
          task={actionModalState.task}
          actionDescriptor={actionModalState.action}
          open={Boolean(actionModalState)}
          participants={participants}
          onCancel={() => setActionModalState(null)}
          onSubmit={(payload) =>
            handleExecuteModalAction(actionModalState.task.id, payload)
          }
        />
      )}
      <WorkflowTaskCompletionDrawer
        open={workflowCompleteState !== null}
        onClose={() => setWorkflowCompleteState(null)}
        task={workflowCompleteState?.task ?? null}
        binding={workflowCompleteState?.binding ?? null}
        onSubmit={handleWorkflowCompleteSubmit}
      />
    </>
  );
}
