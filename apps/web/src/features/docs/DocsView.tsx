import { useQuery } from "@tanstack/react-query";
import { Spin } from "antd";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import {
  buildDocTree,
  type DocTreeNode,
  getDocBreadcrumbs,
  isDescendantDoc,
} from "../../domain/docTree";
import type { DocumentEntity } from "../../domain/types";
import { BlockNoteCanvas } from "../../ui/doc/BlockNoteCanvas";
import { DocHeaderBar, type SaveStatus } from "../../ui/doc/DocHeaderBar";
import { DocPageTree, type DocTreeNodeData } from "../../ui/doc/DocPageTree";

export interface DocsViewProps {
  client: RealmDataClient;
  auth: AuthSessionContext;
  contextId: string | null;
  selectedDocId: string | null;
  onSelectDocId: (docId: string | null) => void;
}

export const DocsView: React.FC<DocsViewProps> = ({
  client,
  auth,
  contextId,
  selectedDocId,
  onSelectDocId,
}) => {
  const {
    data: documents = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["documents", contextId],
    queryFn: () => client.listDocuments(contextId, auth),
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
  const [localContentJson, setLocalContentJson] = useState<unknown>([]);
  const [localContentMd, setLocalContentMd] = useState("");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [searchFilter, setSearchFilter] = useState("");

  const activeDocIdRef = useRef<string | null>(null);
  const activeDocUpdatedAtRef = useRef<string | null>(null);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Sync local editor state when switching active document
  useEffect(() => {
    if (activeDoc && activeDoc.id !== activeDocIdRef.current) {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      activeDocIdRef.current = activeDoc.id;
      activeDocUpdatedAtRef.current = activeDoc.updatedAt;
      setLocalTitle(activeDoc.name);
      setLocalIcon(activeDoc.icon ?? null);
      setLocalContentJson(activeDoc.contentJson);
      setLocalContentMd(activeDoc.contentMd);
      setSaveStatus("saved");
    } else if (activeDoc && activeDoc.id === activeDocIdRef.current) {
      activeDocUpdatedAtRef.current = activeDoc.updatedAt;
    }
  }, [activeDoc]);

  // Debounced auto-save execution
  const executeSave = useCallback(
    async (patch: {
      name?: string;
      icon?: string | null;
      contentJson?: unknown;
      contentMd?: string;
      force?: boolean;
    }) => {
      const docId = activeDocIdRef.current;
      if (!docId) return;

      setSaveStatus("saving");
      const saveInput: {
        name: string;
        icon: string | null;
        contentJson: unknown;
        contentMd: string;
        expectedUpdatedAt?: string;
      } = {
        name: patch.name ?? localTitle,
        icon: patch.icon !== undefined ? patch.icon : localIcon,
        contentJson: patch.contentJson ?? localContentJson,
        contentMd: patch.contentMd ?? localContentMd,
      };
      if (!patch.force && activeDocUpdatedAtRef.current) {
        saveInput.expectedUpdatedAt = activeDocUpdatedAtRef.current;
      }

      try {
        const updated = await client.updateDocumentContent(
          docId,
          saveInput,
          auth,
        );
        activeDocUpdatedAtRef.current = updated.updatedAt;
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
    [
      client,
      auth,
      localTitle,
      localIcon,
      localContentJson,
      localContentMd,
      refetch,
    ],
  );

  const scheduleSave = useCallback(
    (patch: {
      name?: string;
      icon?: string | null;
      contentJson?: unknown;
      contentMd?: string;
    }) => {
      setSaveStatus("unsaved");
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      saveTimeoutRef.current = setTimeout(() => {
        void executeSave(patch);
      }, 1200);
    },
    [executeSave],
  );

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, []);

  const handleTitleChange = (nextTitle: string) => {
    setLocalTitle(nextTitle);
    scheduleSave({ name: nextTitle });
  };

  const handleIconChange = (nextIcon: string) => {
    setLocalIcon(nextIcon);
    scheduleSave({ icon: nextIcon });
  };

  const handleContentChange = (contentJson: unknown, contentMd: string) => {
    setLocalContentJson(contentJson);
    setLocalContentMd(contentMd);
    scheduleSave({ contentJson, contentMd });
  };

  const handleResolveConflict = async (action: "reload" | "overwrite") => {
    if (action === "reload") {
      await refetch();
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
        await executeSave({ name: newTitle });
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
    try {
      await client.moveDocument(
        sourceDocId,
        targetParentId,
        dropPosition * 10,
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
              onTitleChange={handleTitleChange}
              onIconChange={handleIconChange}
              onNavigateBreadcrumb={(id) => onSelectDocId(id)}
              onResolveConflict={handleResolveConflict}
            />
            <BlockNoteCanvas
              key={activeDoc.id}
              docId={activeDoc.id}
              initialContentJson={activeDoc.contentJson}
              onChange={handleContentChange}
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
