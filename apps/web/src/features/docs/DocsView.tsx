import { HocuspocusProvider } from "@hocuspocus/provider";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { App as AntdApp, Spin } from "antd";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Y from "yjs";
import {
  type AuthSessionContext,
  MockRealmClient,
  type RealmDataClient,
} from "../../domain/client";
import {
  buildDocTree,
  calculateDocDropSortOrder,
  type DocTreeNode,
  extractMentionedEntityIds,
  getDescendantContextIds,
  getDocBreadcrumbs,
  groupDocsByContext,
  isDescendantDoc,
} from "../../domain/docTree";
import { resolveCollabWsUrl } from "../../domain/runtimeConfig";
import type { DocumentEntity } from "../../domain/types";
import {
  BlockNoteCanvas,
  type MentionableEntity,
} from "../../ui/doc/BlockNoteCanvas";
import {
  type CollabStatus,
  DocHeaderBar,
  type LinkedEntityItem,
  type SaveStatus,
} from "../../ui/doc/DocHeaderBar";
import {
  type DocContextGroupData,
  DocPageTree,
  type DocTreeNodeData,
} from "../../ui/doc/DocPageTree";
import { useUndoOptional } from "../undo/UndoContext";

export interface DocsViewProps {
  client: RealmDataClient;
  auth: AuthSessionContext;
  contextId: string | null;
  selectedDocId: string | null;
  onSelectDocId: (docId: string | null) => void;
  onOpenEntityDetail?: (entityId: string, kind?: string) => void;
  collabWsUrl?: string | null | undefined;
}

export const DocsView: React.FC<DocsViewProps> = ({
  client,
  auth,
  contextId,
  selectedDocId,
  onSelectDocId,
  onOpenEntityDetail,
  collabWsUrl,
}) => {
  const { message } = AntdApp.useApp();
  const queryClient = useQueryClient();
  const {
    data: allDocuments = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["documents"],
    queryFn: () => client.listDocuments(undefined, auth),
  });

  const { data: allEntities = [] } = useQuery({
    queryKey: ["allEntities"],
    queryFn: () => client.listAllEntities(auth),
  });

  const { data: relationships = [], refetch: refetchRelationships } = useQuery({
    queryKey: ["relationships"],
    queryFn: () => client.listRelationships(auth),
  });

  const contexts = useMemo(() => {
    return allEntities.filter((e) => e.entityKind === "context");
  }, [allEntities]);

  const scopedContextIds = useMemo(() => {
    if (!contextId) return null;
    return getDescendantContextIds(contextId, contexts, relationships);
  }, [contextId, contexts, relationships]);

  const documents = useMemo(() => {
    if (!scopedContextIds) {
      return allDocuments;
    }
    return allDocuments.filter(
      (d) =>
        typeof d.contextId === "string" && scopedContextIds.has(d.contextId),
    );
  }, [allDocuments, scopedContextIds]);

  // Active document
  const activeDoc = useMemo(() => {
    if (!selectedDocId) {
      return documents[0] ?? null;
    }
    return (
      documents.find((d) => d.id === selectedDocId) ?? documents[0] ?? null
    );
  }, [documents, selectedDocId]);

  // Synchronize selection if none selected yet
  useEffect(() => {
    if (!selectedDocId && documents.length > 0 && documents[0]) {
      onSelectDocId(documents[0].id);
    }
  }, [selectedDocId, documents, onSelectDocId]);

  // Local editing states
  const [localTitle, setLocalTitle] = useState("");
  const [localIcon, setLocalIcon] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [searchFilter, setSearchFilter] = useState("");
  const [reloadRevision, setReloadRevision] = useState(0);
  const undo = useUndoOptional();

  const draftRef = useRef<{
    docId: string | null;
    name: string;
    icon: string | null;
    contentJson: unknown;
    contentMd: string;
    expectedUpdatedAt: string | null;
    dirty: boolean;
  }>({
    docId: null,
    name: "",
    icon: null,
    contentJson: [],
    contentMd: "",
    expectedUpdatedAt: null,
    dirty: false,
  });

  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastSyncedMentionsRef = useRef<Map<string, string[]>>(new Map());

  // Collaboration setup
  const resolvedCollabWsUrl = useMemo(() => {
    if (collabWsUrl !== undefined) {
      return collabWsUrl;
    }
    return resolveCollabWsUrl();
  }, [collabWsUrl]);

  const isCollabEnabled = Boolean(
    resolvedCollabWsUrl && !(client instanceof MockRealmClient),
  );

  const [collabStatus, setCollabStatus] = useState<CollabStatus>(
    isCollabEnabled ? "connecting" : "offline",
  );

  const [collabInstances, setCollabInstances] = useState<{
    ydoc: Y.Doc;
    provider: HocuspocusProvider;
  } | null>(null);

  const activeDocId = activeDoc?.id;

  useEffect(() => {
    if (!isCollabEnabled || !resolvedCollabWsUrl || !activeDocId) {
      setCollabStatus("offline");
      setCollabInstances(null);
      return;
    }

    const ydoc = new Y.Doc();
    const token = auth.accessToken ?? auth.role;
    const provider = new HocuspocusProvider({
      url: resolvedCollabWsUrl,
      name: `doc:${activeDocId}`,
      document: ydoc,
      token,
      onStatus: ({
        status,
      }: {
        status: "connecting" | "connected" | "disconnected";
      }) => {
        setCollabStatus(status);
      },
    });

    setCollabInstances({ ydoc, provider });

    return () => {
      provider.destroy();
      ydoc.destroy();
    };
  }, [
    isCollabEnabled,
    resolvedCollabWsUrl,
    activeDocId,
    auth.accessToken,
    auth.role,
  ]);

  const userColor = useMemo(() => {
    const identifier = auth.sub ?? auth.role ?? "user";
    const colors = [
      "#1677ff",
      "#52c41a",
      "#fa8c16",
      "#722ed1",
      "#13c2c2",
      "#eb2f96",
      "#2f54eb",
      "#fa541c",
    ];
    let hash = 0;
    for (let i = 0; i < identifier.length; i++) {
      hash = (hash << 5) - hash + identifier.charCodeAt(i);
    }
    return colors[Math.abs(hash) % colors.length]!;
  }, [auth.sub, auth.role]);

  const collaborationConfig = useMemo(() => {
    if (!collabInstances) return undefined;
    return {
      provider: collabInstances.provider,
      fragment: collabInstances.ydoc.getXmlFragment("document-store"),
      user: {
        name: auth.actorId ? auth.actorId : (auth.sub ?? auth.role),
        color: userColor,
      },
    };
  }, [collabInstances, auth.actorId, auth.sub, auth.role, userColor]);

  // Handle R2 image / file upload for BlockNote
  const handleUploadFile = useCallback(
    async (file: File): Promise<string> => {
      if (!activeDoc) {
        const err = new Error("No active document for file upload");
        message.error(err.message);
        throw err;
      }
      try {
        const res = await client.presignUpload(
          {
            ownerId: activeDoc.id,
            scope: "page",
            filename: file.name,
            contentType: file.type || "application/octet-stream",
            byteSize: file.size,
          },
          auth,
        );

        const uploadRes = await fetch(res.uploadUrl, {
          method: "PUT",
          headers: res.requiredHeaders,
          body: file,
        });

        if (!uploadRes.ok) {
          throw new Error(
            `Upload to storage failed (${uploadRes.status}): ${await uploadRes.text()}`,
          );
        }

        return res.readUrl;
      } catch (e) {
        message.error(e instanceof Error ? e.message : "Failed to upload file");
        throw e;
      }
    },
    [activeDoc, client, auth, message],
  );

  const flushDraft = useCallback(
    async (draft: typeof draftRef.current) => {
      if (!draft.dirty || !draft.docId) return;
      draft.dirty = false;
      const saveInput: {
        name: string;
        icon: string | null;
        contentJson: unknown;
        contentMd: string;
        expectedUpdatedAt?: string;
      } = {
        name: draft.name,
        icon: draft.icon,
        contentJson: draft.contentJson,
        contentMd: draft.contentMd,
      };
      if (!isCollabEnabled && draft.expectedUpdatedAt) {
        saveInput.expectedUpdatedAt = draft.expectedUpdatedAt;
      }
      try {
        await client.updateDocumentContent(draft.docId, saveInput, auth);
        void refetch();
      } catch (e) {
        console.error("Failed to flush document draft", e);
      }
    },
    [client, auth, refetch, isCollabEnabled],
  );

  // Sync local editor state when switching active document
  useEffect(() => {
    if (activeDoc && activeDoc.id !== draftRef.current.docId) {
      if (draftRef.current.dirty && draftRef.current.docId) {
        void flushDraft(draftRef.current);
      }
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      draftRef.current = {
        docId: activeDoc.id,
        name: activeDoc.name,
        icon: activeDoc.icon ?? null,
        contentJson: activeDoc.contentJson,
        contentMd: activeDoc.contentMd,
        expectedUpdatedAt: activeDoc.updatedAt,
        dirty: false,
      };
      setLocalTitle(activeDoc.name);
      setLocalIcon(activeDoc.icon ?? null);
      lastSyncedMentionsRef.current.set(
        activeDoc.id,
        extractMentionedEntityIds(activeDoc.contentJson),
      );
      setSaveStatus("saved");
    } else if (activeDoc && activeDoc.id === draftRef.current.docId) {
      draftRef.current.expectedUpdatedAt = activeDoc.updatedAt;
    }
  }, [activeDoc, flushDraft]);

  // Clean up timer and flush draft on unmount
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      if (draftRef.current.dirty && draftRef.current.docId) {
        void flushDraft(draftRef.current);
      }
    };
  }, [flushDraft]);

  // Debounced auto-save execution
  const executeSave = useCallback(
    async (options?: { force?: boolean }) => {
      const draft = draftRef.current;
      const docId = draft.docId;
      if (!docId) return;

      setSaveStatus("saving");
      const saveInput: {
        name: string;
        icon: string | null;
        contentJson: unknown;
        contentMd: string;
        expectedUpdatedAt?: string;
      } = {
        name: draft.name,
        icon: draft.icon,
        contentJson: draft.contentJson,
        contentMd: draft.contentMd,
      };
      if (!options?.force && !isCollabEnabled && draft.expectedUpdatedAt) {
        saveInput.expectedUpdatedAt = draft.expectedUpdatedAt;
      }

      try {
        const updated = await client.updateDocumentContent(
          docId,
          saveInput,
          auth,
        );
        if (draftRef.current.docId === docId) {
          draftRef.current.expectedUpdatedAt = updated.updatedAt;
          draftRef.current.dirty = false;
        }

        // Extract and sync @mentions
        const mentionedIds = extractMentionedEntityIds(draft.contentJson);
        const previousMentions = lastSyncedMentionsRef.current.get(docId) ?? [];
        const hasMentionsChanged =
          mentionedIds.length !== previousMentions.length ||
          mentionedIds.some((id) => !previousMentions.includes(id));

        if (hasMentionsChanged) {
          try {
            await client.syncDocumentMentions(docId, mentionedIds, auth);
            lastSyncedMentionsRef.current.set(docId, mentionedIds);
            void refetchRelationships();
          } catch (e) {
            console.error("Failed to sync document mentions", e);
          }
        }

        setSaveStatus("saved");
        void refetch();
      } catch (err: unknown) {
        const msg = String(err);
        if (msg.includes("40001") || msg.toLowerCase().includes("conflict")) {
          setSaveStatus("conflict");
        } else {
          setSaveStatus("unsaved");
        }
      }
    },
    [client, auth, refetch, refetchRelationships, isCollabEnabled],
  );

  const scheduleSave = useCallback(() => {
    setSaveStatus("unsaved");
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      void executeSave();
    }, 1200);
  }, [executeSave]);

  const handleTitleChange = (nextTitle: string) => {
    setLocalTitle(nextTitle);
    draftRef.current.name = nextTitle;
    draftRef.current.dirty = true;
    scheduleSave();
  };

  const handleIconChange = (nextIcon: string) => {
    setLocalIcon(nextIcon);
    draftRef.current.icon = nextIcon;
    draftRef.current.dirty = true;
    scheduleSave();
  };

  const handleContentChange = (contentJson: unknown, contentMd: string) => {
    draftRef.current.contentJson = contentJson;
    draftRef.current.contentMd = contentMd;
    draftRef.current.dirty = true;
    scheduleSave();
  };

  const handleResolveConflict = async (action: "reload" | "overwrite") => {
    if (action === "reload") {
      const res = await refetch();
      const freshDocs = res.data ?? [];
      const freshDoc = freshDocs.find((d) => d.id === activeDoc?.id);
      if (freshDoc) {
        draftRef.current = {
          docId: freshDoc.id,
          name: freshDoc.name,
          icon: freshDoc.icon ?? null,
          contentJson: freshDoc.contentJson,
          contentMd: freshDoc.contentMd,
          expectedUpdatedAt: freshDoc.updatedAt,
          dirty: false,
        };
        setLocalTitle(freshDoc.name);
        setLocalIcon(freshDoc.icon ?? null);
      }
      setReloadRevision((rev) => rev + 1);
      setSaveStatus("saved");
    } else {
      await executeSave({ force: true });
    }
  };

  const handleCreateDoc = async (
    parentDocId?: string | null,
    overrideContextId?: string | null,
  ) => {
    try {
      let targetContextId = overrideContextId ?? contextId;
      if (parentDocId) {
        const parentDoc = allDocuments.find((d) => d.id === parentDocId);
        if (parentDoc) {
          targetContextId = parentDoc.contextId ?? null;
        }
      }
      const created = await client.createDocument(
        {
          name: "Untitled",
          parentDocId: parentDocId ?? null,
          contextId: targetContextId,
          docType: "page",
        },
        auth,
      );
      await refetch();
      onSelectDocId(created.id);
    } catch (e) {
      message.error(
        e instanceof Error ? e.message : "Failed to create document",
      );
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    const targetDoc = documents.find((d) => d.id === docId);
    const docName = targetDoc?.name || "Document";
    try {
      await client.deleteEntity(docId, auth);
      await refetch();
      void queryClient.invalidateQueries({ queryKey: ["trash"] });
      if (activeDoc?.id === docId) {
        const remaining = documents.filter((d) => d.id !== docId);
        onSelectDocId(remaining[0]?.id ?? null);
      }
      if (undo && !undo.isApplying) {
        undo.pushUndo(
          {
            category: "delete",
            label: `Delete document "${docName}"`,
            undo: async () => {
              await client.restoreEntity(docId, false, auth);
              await refetch();
              void queryClient.invalidateQueries({ queryKey: ["trash"] });
              onSelectDocId(docId);
            },
            redo: async () => {
              await client.deleteEntity(docId, auth);
              await refetch();
              void queryClient.invalidateQueries({ queryKey: ["trash"] });
            },
          },
          {
            showToast: true,
            toastTitle: `Deleted document "${docName}"`,
          },
        );
      }
    } catch (e) {
      message.error(
        e instanceof Error ? e.message : "Failed to delete document",
      );
    }
  };

  const handleRenameDoc = async (docId: string, newTitle: string) => {
    const targetDoc = documents.find((d) => d.id === docId);
    const oldTitle = targetDoc?.name ?? "";
    try {
      if (docId === activeDoc?.id) {
        setLocalTitle(newTitle);
        draftRef.current.name = newTitle;
        draftRef.current.dirty = false;
        await executeSave({ force: true });
      } else {
        await client.updateDocumentContent(docId, { name: newTitle }, auth);
        await refetch();
      }
      if (oldTitle && oldTitle !== newTitle && undo && !undo.isApplying) {
        undo.pushUndo(
          {
            category: "update",
            label: `Rename document "${oldTitle}" to "${newTitle}"`,
            undo: async () => {
              await client.updateDocumentContent(
                docId,
                { name: oldTitle },
                auth,
              );
              await refetch();
              if (activeDoc?.id === docId) {
                setLocalTitle(oldTitle);
                draftRef.current.name = oldTitle;
              }
            },
            redo: async () => {
              await client.updateDocumentContent(
                docId,
                { name: newTitle },
                auth,
              );
              await refetch();
              if (activeDoc?.id === docId) {
                setLocalTitle(newTitle);
                draftRef.current.name = newTitle;
              }
            },
          },
          {
            showToast: true,
            toastTitle: `Renamed to "${newTitle}"`,
          },
        );
      }
    } catch (e) {
      message.error(
        e instanceof Error ? e.message : "Failed to rename document",
      );
    }
  };

  const handleMoveDoc = async (
    sourceDocId: string,
    targetParentId: string | null,
    dropPosition: number,
  ) => {
    if (
      targetParentId &&
      isDescendantDoc(sourceDocId, targetParentId, documents)
    ) {
      return;
    }
    const targetDoc = documents.find((d) => d.id === sourceDocId);
    const oldParentId = targetDoc?.parentDocId ?? null;
    const oldSortOrder = targetDoc?.sortOrder ?? 0;
    const nextSortOrder = calculateDocDropSortOrder(
      documents,
      sourceDocId,
      targetParentId,
      dropPosition,
    );
    try {
      await client.moveDocument(
        sourceDocId,
        targetParentId,
        nextSortOrder,
        auth,
      );
      await refetch();
      if (undo && !undo.isApplying) {
        undo.pushUndo(
          {
            category: "move",
            label: `Move document "${targetDoc?.name ?? ""}"`,
            undo: async () => {
              await client.moveDocument(
                sourceDocId,
                oldParentId,
                oldSortOrder,
                auth,
              );
              await refetch();
            },
            redo: async () => {
              await client.moveDocument(
                sourceDocId,
                targetParentId,
                nextSortOrder,
                auth,
              );
              await refetch();
            },
          },
          {
            showToast: true,
            toastTitle: "Moved document",
          },
        );
      }
    } catch (e) {
      message.error(e instanceof Error ? e.message : "Failed to move document");
    }
  };

  const contextMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of contexts) {
      map.set(c.id, c.name);
    }
    return map;
  }, [contexts]);

  const toTreeNodeData = useCallback(
    (node: DocTreeNode): DocTreeNodeData => {
      return {
        key: node.doc.id,
        title: node.doc.name,
        icon: node.doc.icon ?? null,
        docType: node.doc.docType,
        contextId: node.doc.contextId ?? null,
        contextName: node.doc.contextId
          ? (contextMap.get(node.doc.contextId) ?? null)
          : "Global",
        children: node.children.map(toTreeNodeData),
      };
    },
    [contextMap],
  );

  // Convert doc tree to UI TreeData
  const treeData = useMemo(() => {
    const filteredDocs = searchFilter.trim()
      ? documents.filter((d) =>
          d.name.toLowerCase().includes(searchFilter.trim().toLowerCase()),
        )
      : documents;

    const rawTree = buildDocTree(filteredDocs);
    return rawTree.map(toTreeNodeData);
  }, [documents, searchFilter, toTreeNodeData]);

  const contextGroups = useMemo<DocContextGroupData[]>(() => {
    const filteredDocs = searchFilter.trim()
      ? documents.filter((d) =>
          d.name.toLowerCase().includes(searchFilter.trim().toLowerCase()),
        )
      : documents;

    const rawGroups = groupDocsByContext(filteredDocs, contexts, contextId);

    return rawGroups.map((g) => ({
      key: g.contextId ?? "__no_context__",
      contextId: g.contextId,
      contextName: g.contextName,
      totalCount: g.totalCount,
      treeData: g.treeNodes.map(toTreeNodeData),
    }));
  }, [documents, contexts, contextId, searchFilter, toTreeNodeData]);

  // Breadcrumbs for active doc
  const breadcrumbs = useMemo(() => {
    if (!activeDoc) return [];
    return getDocBreadcrumbs(activeDoc.id, documents).map((d) => ({
      id: d.id,
      title: d.name,
    }));
  }, [activeDoc, documents]);

  // Linked relationships for active doc
  const linkedDocRelationships = useMemo(() => {
    if (!activeDoc) return [];
    return relationships.filter(
      (r) => r.relationshipType === "DOCUMENTS" && r.sourceId === activeDoc.id,
    );
  }, [relationships, activeDoc]);

  const linkedEntities = useMemo<LinkedEntityItem[]>(() => {
    if (!activeDoc) return [];
    const entityMap = new Map(allEntities.map((e) => [e.id, e]));
    const result: LinkedEntityItem[] = [];
    for (const r of linkedDocRelationships) {
      const ent = entityMap.get(r.targetId);
      if (ent) {
        result.push({
          id: ent.id,
          kind: ent.entityKind,
          name: ent.name,
          code: "code" in ent && typeof ent.code === "string" ? ent.code : null,
          status: ent.status,
          icon:
            ent.entityKind === "document"
              ? ((ent as DocumentEntity).icon ?? null)
              : null,
        });
      }
    }
    return result;
  }, [linkedDocRelationships, allEntities, activeDoc]);

  const availableEntities = useMemo<LinkedEntityItem[]>(() => {
    if (!activeDoc) return [];
    const linkedIds = new Set(linkedDocRelationships.map((r) => r.targetId));
    return allEntities
      .filter((e) => e.id !== activeDoc.id && !linkedIds.has(e.id))
      .map((ent) => ({
        id: ent.id,
        kind: ent.entityKind,
        name: ent.name,
        code: "code" in ent && typeof ent.code === "string" ? ent.code : null,
        status: ent.status,
        icon:
          ent.entityKind === "document"
            ? ((ent as DocumentEntity).icon ?? null)
            : null,
      }));
  }, [allEntities, activeDoc, linkedDocRelationships]);

  const mentionableEntities = useMemo<MentionableEntity[]>(() => {
    if (!activeDoc) return [];
    return allEntities
      .filter((e) => e.id !== activeDoc.id)
      .map((ent) => ({
        id: ent.id,
        kind: ent.entityKind,
        name: ent.name,
        code: "code" in ent && typeof ent.code === "string" ? ent.code : null,
        status: ent.status,
        icon:
          ent.entityKind === "document"
            ? ((ent as DocumentEntity).icon ?? null)
            : null,
      }));
  }, [allEntities, activeDoc]);

  const handleLinkEntity = async (targetId: string) => {
    if (!activeDoc) return;
    try {
      await client.linkEntities(activeDoc.id, targetId, "DOCUMENTS", auth);
      void refetchRelationships();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "Failed to link entity");
    }
  };

  const handleUnlinkEntity = async (targetId: string) => {
    if (!activeDoc) return;
    const rel = linkedDocRelationships.find((r) => r.targetId === targetId);
    if (!rel) return;
    try {
      await client.unlinkEntities(rel.id, auth);
      void refetchRelationships();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "Failed to unlink entity");
    }
  };

  const handleOpenEntityDetail = useCallback(
    (entityId: string, kind?: string) => {
      if (kind === "document") {
        onSelectDocId(entityId);
        return;
      }
      onOpenEntityDetail?.(entityId, kind);
    },
    [onSelectDocId, onOpenEntityDetail],
  );

  if (isLoading && documents.length === 0) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "calc(100vh - 96px)",
          minHeight: 560,
          backgroundColor: "#0c0c0c",
        }}
      >
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flex: 1,
        height: "100%",
        width: "100%",
        backgroundColor: "#141414",
        overflow: "hidden",
      }}
    >
      {/* Nested Pages Tree Sidebar */}
      <div
        style={{
          width: 260,
          minWidth: 200,
          maxWidth: 360,
          height: "100%",
          backgroundColor: "#141414",
        }}
      >
        <DocPageTree
          treeData={treeData}
          contextGroups={contextGroups}
          activeContextId={contextId}
          selectedDocId={activeDoc?.id ?? null}
          onSelectDoc={(id) => onSelectDocId(id)}
          onCreateDoc={handleCreateDoc}
          onDeleteDoc={handleDeleteDoc}
          onRenameDoc={handleRenameDoc}
          onMoveDoc={handleMoveDoc}
          searchValue={searchFilter}
          onSearchChange={setSearchFilter}
        />
      </div>

      {/* Editor Main Canvas */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          height: "100%",
          overflow: "hidden",
          backgroundColor: "#0c0c0c",
          borderTopLeftRadius: 10,
          boxShadow: "-1px 0 0 rgba(255, 255, 255, 0.04)",
        }}
      >
        {activeDoc ? (
          <>
            <DocHeaderBar
              title={localTitle}
              icon={localIcon}
              docType={activeDoc.docType}
              updatedAt={activeDoc.updatedAt}
              saveStatus={saveStatus}
              collabStatus={collabStatus}
              breadcrumbs={breadcrumbs}
              linkedEntities={linkedEntities}
              availableEntities={availableEntities}
              onTitleChange={handleTitleChange}
              onIconChange={handleIconChange}
              onNavigateBreadcrumb={(id) => onSelectDocId(id)}
              onResolveConflict={handleResolveConflict}
              onLinkEntity={handleLinkEntity}
              onUnlinkEntity={handleUnlinkEntity}
              onOpenEntityDetail={handleOpenEntityDetail}
            />
            <BlockNoteCanvas
              key={`${activeDoc.id}-${reloadRevision}`}
              docId={activeDoc.id}
              initialContentJson={activeDoc.contentJson}
              initialContentMd={activeDoc.contentMd}
              onChange={handleContentChange}
              mentionableEntities={mentionableEntities}
              onOpenEntityDetail={handleOpenEntityDetail}
              collaboration={collaborationConfig}
              uploadFile={handleUploadFile}
              resolveFileUrl={(url) => client.resolveMediaUrl(url, auth)}
            />
          </>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              height: "100%",
              color: "#555555",
            }}
          >
            No document selected. Select or create a document to start writing.
          </div>
        )}
      </div>
    </div>
  );
};
