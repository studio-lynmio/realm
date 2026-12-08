import { useQuery } from "@tanstack/react-query";
import { Spin } from "antd";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import {
  buildDocTree,
  calculateDocDropSortOrder,
  type DocTreeNode,
  extractMentionedEntityIds,
  getDocBreadcrumbs,
  isDescendantDoc,
} from "../../domain/docTree";
import type { DocumentEntity } from "../../domain/types";
import {
  BlockNoteCanvas,
  type MentionableEntity,
} from "../../ui/doc/BlockNoteCanvas";
import {
  DocHeaderBar,
  type LinkedEntityItem,
  type SaveStatus,
} from "../../ui/doc/DocHeaderBar";
import { DocPageTree, type DocTreeNodeData } from "../../ui/doc/DocPageTree";

export interface DocsViewProps {
  client: RealmDataClient;
  auth: AuthSessionContext;
  contextId: string | null;
  selectedDocId: string | null;
  onSelectDocId: (docId: string | null) => void;
  onOpenEntityDetail?: (entityId: string, kind?: string) => void;
}

export const DocsView: React.FC<DocsViewProps> = ({
  client,
  auth,
  contextId,
  selectedDocId,
  onSelectDocId,
  onOpenEntityDetail,
}) => {
  const {
    data: documents = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["documents", contextId],
    queryFn: () => client.listDocuments(contextId, auth),
  });

  const { data: allEntities = [] } = useQuery({
    queryKey: ["allEntities"],
    queryFn: () => client.listAllEntities(auth),
  });

  const { data: relationships = [], refetch: refetchRelationships } = useQuery({
    queryKey: ["relationships"],
    queryFn: () => client.listRelationships(auth),
  });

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
      if (draft.expectedUpdatedAt) {
        saveInput.expectedUpdatedAt = draft.expectedUpdatedAt;
      }
      try {
        await client.updateDocumentContent(draft.docId, saveInput, auth);
        void refetch();
      } catch (e) {
        console.error("Failed to flush document draft", e);
      }
    },
    [client, auth, refetch],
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
      if (!options?.force && draft.expectedUpdatedAt) {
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
    [client, auth, refetch, refetchRelationships],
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

  const handleCreateDoc = async (parentDocId?: string | null) => {
    try {
      const created = await client.createDocument(
        {
          name: "Untitled",
          parentDocId: parentDocId ?? null,
          contextId,
          docType: "page",
        },
        auth,
      );
      await refetch();
      onSelectDocId(created.id);
    } catch (e) {
      console.error("Failed to create document", e);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    try {
      await client.deleteEntity(docId, auth);
      await refetch();
      if (activeDoc?.id === docId) {
        const remaining = documents.filter((d) => d.id !== docId);
        onSelectDocId(remaining[0]?.id ?? null);
      }
    } catch (e) {
      console.error("Failed to delete document", e);
    }
  };

  const handleRenameDoc = async (docId: string, newTitle: string) => {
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
    } catch (e) {
      console.error("Failed to rename document", e);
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
    } catch (e) {
      console.error("Failed to move document", e);
    }
  };

  // Convert doc tree to UI TreeData
  const treeData = useMemo(() => {
    const filteredDocs = searchFilter.trim()
      ? documents.filter((d) =>
          d.name.toLowerCase().includes(searchFilter.trim().toLowerCase()),
        )
      : documents;

    const rawTree = buildDocTree(filteredDocs);

    function toTreeNodeData(node: DocTreeNode): DocTreeNodeData {
      return {
        key: node.doc.id,
        title: node.doc.name,
        icon: node.doc.icon ?? null,
        docType: node.doc.docType,
        children: node.children.map(toTreeNodeData),
      };
    }

    return rawTree.map(toTreeNodeData);
  }, [documents, searchFilter]);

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
      console.error("Failed to link entity", e);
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
      console.error("Failed to unlink entity", e);
    }
  };

  if (isLoading && documents.length === 0) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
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
        height: "100%",
        width: "100%",
        backgroundColor: "#0c0c0c",
        overflow: "hidden",
      }}
    >
      {/* Nested Pages Tree Sidebar */}
      <div style={{ width: 260, minWidth: 200, maxWidth: 360, height: "100%" }}>
        <DocPageTree
          treeData={treeData}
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
              breadcrumbs={breadcrumbs}
              linkedEntities={linkedEntities}
              availableEntities={availableEntities}
              onTitleChange={handleTitleChange}
              onIconChange={handleIconChange}
              onNavigateBreadcrumb={(id) => onSelectDocId(id)}
              onResolveConflict={handleResolveConflict}
              onLinkEntity={handleLinkEntity}
              onUnlinkEntity={handleUnlinkEntity}
              onOpenEntityDetail={onOpenEntityDetail}
            />
            <BlockNoteCanvas
              key={`${activeDoc.id}-${reloadRevision}`}
              docId={activeDoc.id}
              initialContentJson={activeDoc.contentJson}
              onChange={handleContentChange}
              mentionableEntities={mentionableEntities}
              onOpenEntityDetail={onOpenEntityDetail}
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
