import type React from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type { TaskOperationDescriptor } from "../../domain/stateMachine";
import type {
  Context,
  Participant,
  Task,
  TaskOperationPayload,
  ViewConfigRecord,
} from "../../domain/types";
import type { ViewOptions } from "../../domain/viewSettings";
import {
  type CoreKind,
  CreateEntityModal,
  type ParentTaskRef,
} from "../CreateEntityModal";
import { BatchImportModal } from "./BatchImportModal";
import { TaskActionModal } from "./TaskActionModal";
import {
  type ContextSyncCandidate,
  PasteViewOptionsModal,
  PullViewOptionsModal,
  PushViewOptionsModal,
} from "./ViewSettingsSyncModal";

export interface WorkbenchModalsProps {
  client: RealmDataClient;
  auth: AuthSessionContext;
  // Create Entity
  createOpen: boolean;
  createKindOverride: "task" | "asset" | "context" | null;
  activeKind: CoreKind;
  createParentTask: ParentTaskRef | null;
  createParentContextId: string | null;
  onCloseCreate: () => void;
  onCreatedEntity: () => Promise<void>;
  // Batch Import
  batchImportOpen: boolean;
  onCloseBatchImport: () => void;
  contexts?: readonly Context[];
  activeContextId?: string | null;
  onBatchImportSuccess?: (() => void) | undefined;
  // Task Action
  taskActionModalState?:
    | {
        open: boolean;
        task: Task | null;
        actionDescriptor: TaskOperationDescriptor | null;
      }
    | undefined;
  participants?: readonly Participant[] | undefined;
  onCloseTaskActionModal?: (() => void) | undefined;
  onExecuteTaskOperation?: (
    taskId: string,
    payload: TaskOperationPayload,
  ) => void;
  // View Options Modals
  pasteModalOpen: boolean;
  onClosePasteModal: () => void;
  currentViewOptions: ViewOptions;
  onApplyPasteOptions: (opts: ViewOptions) => void;
  pushModalOpen: boolean;
  onClosePushModal: () => void;
  childCandidates: ContextSyncCandidate[];
  viewConfigs: ViewConfigRecord[];
  onPushViewOptions: (
    targetScopeKeys: string[],
    syncColumnPreset: boolean,
  ) => Promise<void>;
  pullModalOpen: boolean;
  onClosePullModal: () => void;
  ancestorCandidates: ContextSyncCandidate[];
  onPullViewOptions: (
    sourceScopeKey: string,
    syncColumnPreset: boolean,
  ) => Promise<void>;
}

export function WorkbenchModals({
  client,
  auth,
  createOpen,
  createKindOverride,
  activeKind,
  createParentTask,
  createParentContextId,
  onCloseCreate,
  onCreatedEntity,
  batchImportOpen,
  onCloseBatchImport,
  contexts = [],
  activeContextId,
  onBatchImportSuccess,
  taskActionModalState,
  participants,
  onCloseTaskActionModal,
  onExecuteTaskOperation,
  pasteModalOpen,
  onClosePasteModal,
  currentViewOptions,
  onApplyPasteOptions,
  pushModalOpen,
  onClosePushModal,
  childCandidates,
  viewConfigs,
  onPushViewOptions,
  pullModalOpen,
  onClosePullModal,
  ancestorCandidates,
  onPullViewOptions,
}: WorkbenchModalsProps) {
  return (
    <>
      <CreateEntityModal
        open={createOpen}
        kind={createKindOverride ?? activeKind}
        parentTask={createParentTask}
        initialParentContextId={createParentContextId}
        client={client}
        auth={auth}
        onCancel={onCloseCreate}
        onCreated={onCreatedEntity}
      />

      <BatchImportModal
        open={batchImportOpen}
        onClose={onCloseBatchImport}
        client={client}
        auth={auth}
        contexts={contexts}
        activeContextId={activeContextId}
        onSuccess={onBatchImportSuccess}
      />

      {taskActionModalState?.open &&
        taskActionModalState.task &&
        taskActionModalState.actionDescriptor && (
          <TaskActionModal
            open={taskActionModalState.open}
            task={taskActionModalState.task}
            actionDescriptor={taskActionModalState.actionDescriptor}
            participants={participants}
            onCancel={() => onCloseTaskActionModal?.()}
            onSubmit={(payload) => {
              if (taskActionModalState.task && onExecuteTaskOperation) {
                onExecuteTaskOperation(taskActionModalState.task.id, payload);
              }
              onCloseTaskActionModal?.();
            }}
          />
        )}

      <PasteViewOptionsModal
        open={pasteModalOpen}
        onClose={onClosePasteModal}
        currentOptions={currentViewOptions}
        onApply={onApplyPasteOptions}
      />

      <PushViewOptionsModal
        open={pushModalOpen}
        onClose={onClosePushModal}
        currentOptions={currentViewOptions}
        childCandidates={childCandidates}
        viewConfigs={viewConfigs}
        onPush={onPushViewOptions}
      />

      <PullViewOptionsModal
        open={pullModalOpen}
        onClose={onClosePullModal}
        currentOptions={currentViewOptions}
        ancestorCandidates={ancestorCandidates}
        viewConfigs={viewConfigs}
        onPull={onPullViewOptions}
      />
    </>
  );
}
