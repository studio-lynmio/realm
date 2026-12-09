import {
  ArrowSquareOut,
  File,
  FilePlus,
  FileText,
  LinkSimple,
  List,
  Paperclip,
  SquaresFour,
  Trash,
} from "@phosphor-icons/react";
import {
  Button,
  Dropdown,
  Image,
  Input,
  type MenuProps,
  Modal,
  message,
  Progress,
  Segmented,
  Select,
  Spin,
  Tooltip,
} from "antd";
import { type ChangeEvent, type DragEvent, useRef, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type { DocumentEntity, RealmEntity } from "../../domain/types";
import { DetailActionRow, DetailSectionHeader } from "../../ui/DetailSection";
import { IconAdd } from "../../ui/icons";
import { clearLocalDraft, readLocalDraft } from "./EntityNotesSection";

export type EntityAttachmentKind = "file" | "page" | "ayon" | "p4d";

export interface EntityAttachmentItem {
  id: string;
  kind?: EntityAttachmentKind | undefined; // 默认 "file"
  name: string;
  // file 类型字段（page 类型可留空或省略）
  url?: string | undefined;
  contentType?: string | undefined;
  byteSize?: number | undefined;
  // page 类型字段
  docId?: string | undefined;
  contextId?: string | null | undefined;
  docCode?: string | undefined;
  uploadedAt: string;
}

export interface EntityAttachmentsSectionProps {
  entity: RealmEntity;
  client: RealmDataClient;
  auth: AuthSessionContext;
  editable?: boolean | undefined;
  onUpdateEntity?: ((entity: RealmEntity) => void) | undefined;
  onNavigateToDocument?:
    | ((docId: string, docContextId?: string | null) => void)
    | undefined;
  onRelationshipsChanged?: (() => void) | undefined;
}

export function EntityAttachmentsSection({
  entity,
  client,
  auth,
  editable = true,
  onUpdateEntity,
  onNavigateToDocument,
  onRelationshipsChanged,
}: EntityAttachmentsSectionProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [, setMenuOpenTick] = useState(0);

  // New Page modal state
  const [isNewPageModalOpen, setIsNewPageModalOpen] = useState(false);
  const [newPageTitle, setNewPageTitle] = useState("");
  const [isCreatingPage, setIsCreatingPage] = useState(false);

  // Link Page modal state
  const [isLinkPageModalOpen, setIsLinkPageModalOpen] = useState(false);
  const [availablePages, setAvailablePages] = useState<DocumentEntity[]>([]);
  const [isLoadingPages, setIsLoadingPages] = useState(false);
  const [selectedLinkDocId, setSelectedLinkDocId] = useState<string | null>(
    null,
  );
  const [isLinkingPage, setIsLinkingPage] = useState(false);

  // Note promotion state
  const [isPromotingNote, setIsPromotingNote] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Extract attachments from entity.customAttrs.attachments
  const attachments: EntityAttachmentItem[] = Array.isArray(
    entity.customAttrs?.attachments,
  )
    ? (entity.customAttrs.attachments as EntityAttachmentItem[])
    : [];

  // Check notes from entity.notes or local draft
  const pendingLocalDraft = readLocalDraft(entity.id);
  const effectiveNotes = (
    pendingLocalDraft !== null ? pendingLocalDraft : (entity.notes ?? "")
  ).trim();
  const hasNotesToPromote = effectiveNotes.length > 0;

  const handleUploadFile = async (file: File) => {
    if (!client.presignUpload) {
      message.error("Uploads not supported by data client.");
      return;
    }

    try {
      setIsUploading(true);
      setUploadProgress(10);

      const presign = await client.presignUpload(
        {
          ownerId: auth.actorId || entity.id,
          scope: "attachment",
          filename: file.name,
          contentType: file.type || "application/octet-stream",
          byteSize: file.size,
        },
        auth,
      );

      setUploadProgress(40);

      // Upload payload via PUT
      if (
        presign.uploadUrl.startsWith("mock://") ||
        presign.uploadUrl.startsWith("https://mock-r2.local/")
      ) {
        // Mock client instant complete
        setUploadProgress(100);
      } else {
        const uploadRes = await fetch(presign.uploadUrl, {
          method: "PUT",
          headers: presign.requiredHeaders,
          body: file,
        });

        if (!uploadRes.ok) {
          throw new Error(`Upload failed with status ${uploadRes.status}`);
        }
        setUploadProgress(100);
      }

      const newAttachment: EntityAttachmentItem = {
        id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        kind: "file",
        name: file.name,
        url: presign.readUrl,
        contentType: file.type || "application/octet-stream",
        byteSize: file.size,
        uploadedAt: new Date().toISOString(),
      };

      const nextAttachments = [...attachments, newAttachment];
      const nextCustomAttrs = {
        ...entity.customAttrs,
        attachments: nextAttachments,
      };

      const updated = await client.updateEntity(
        {
          id: entity.id,
          entityKind: entity.entityKind,
          customAttrs: nextCustomAttrs,
        },
        auth,
      );

      onUpdateEntity?.(updated);
      message.success(`Uploaded ${file.name}`);
    } catch (err) {
      console.error("Upload error:", err);
      message.error(
        err instanceof Error ? err.message : "Failed to upload file",
      );
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
    }
  };

  const handleDeleteAttachment = (
    attachmentId: string,
    kind: EntityAttachmentKind = "file",
  ) => {
    if (kind === "page") {
      Modal.confirm({
        title: "Unlink Page",
        content:
          "This removes the link from this item without deleting the Page.",
        okText: "Unlink",
        okType: "danger",
        onOk: async () => {
          const nextAttachments = attachments.filter(
            (a) => a.id !== attachmentId,
          );
          const nextCustomAttrs = {
            ...entity.customAttrs,
            attachments: nextAttachments,
          };
          const updated = await client.updateEntity(
            {
              id: entity.id,
              entityKind: entity.entityKind,
              customAttrs: nextCustomAttrs,
            },
            auth,
          );
          onUpdateEntity?.(updated);
          message.success("Unlinked Page");
        },
      });
      return;
    }

    Modal.confirm({
      title: "Delete Attachment",
      content: "Are you sure you want to remove this attachment?",
      okText: "Delete",
      okType: "danger",
      onOk: async () => {
        const nextAttachments = attachments.filter(
          (a) => a.id !== attachmentId,
        );
        const nextCustomAttrs = {
          ...entity.customAttrs,
          attachments: nextAttachments,
        };
        const updated = await client.updateEntity(
          {
            id: entity.id,
            entityKind: entity.entityKind,
            customAttrs: nextCustomAttrs,
          },
          auth,
        );
        onUpdateEntity?.(updated);
        message.success("Attachment deleted");
      },
    });
  };

  const handleOpenNewPageModal = () => {
    setNewPageTitle(`${entity.name} - Page`);
    setIsNewPageModalOpen(true);
  };

  const handleConfirmCreateNewPage = async () => {
    const title = newPageTitle.trim() || `${entity.name} - Page`;
    setIsCreatingPage(true);
    try {
      const targetContextId =
        entity.entityKind === "context"
          ? entity.id
          : "contextId" in entity
            ? (entity.contextId ?? null)
            : null;

      const newDoc = await client.createDocument(
        {
          name: title,
          contextId: targetContextId,
        },
        auth,
      );

      try {
        await client.linkEntities(newDoc.id, entity.id, "DOCUMENTS", auth);
        onRelationshipsChanged?.();
      } catch {
        // optional best-effort relationship
      }

      const newAttachment: EntityAttachmentItem = {
        id: `att_page_${newDoc.id}_${Date.now()}`,
        kind: "page",
        name: newDoc.name,
        docId: newDoc.id,
        contextId: newDoc.contextId ?? null,
        docCode: newDoc.code,
        uploadedAt: new Date().toISOString(),
      };

      const nextAttachments = [...attachments, newAttachment];
      const nextCustomAttrs = {
        ...entity.customAttrs,
        attachments: nextAttachments,
      };

      const updated = await client.updateEntity(
        {
          id: entity.id,
          entityKind: entity.entityKind,
          customAttrs: nextCustomAttrs,
        },
        auth,
      );

      onUpdateEntity?.(updated);
      setIsNewPageModalOpen(false);
      message.success("Created Page");
      onNavigateToDocument?.(newDoc.id, newDoc.contextId);
    } catch (err) {
      console.error("Create page error:", err);
      message.error(
        err instanceof Error ? err.message : "Failed to create Page",
      );
    } finally {
      setIsCreatingPage(false);
    }
  };

  const handleOpenLinkPageModal = async () => {
    setSelectedLinkDocId(null);
    setIsLinkPageModalOpen(true);
    setIsLoadingPages(true);
    try {
      // Pitfall 4: pass undefined to list across all contexts
      const docs = await client.listDocuments(undefined, auth);
      const linkedDocIds = new Set(
        attachments
          .filter((a) => a.kind === "page" && a.docId)
          .map((a) => a.docId),
      );
      const candidates = docs.filter(
        (d) => !d.deletedAt && !linkedDocIds.has(d.id),
      );
      setAvailablePages(candidates);
    } catch (err) {
      console.error("Failed to list documents:", err);
      message.error("Failed to load Pages list");
    } finally {
      setIsLoadingPages(false);
    }
  };

  const handleConfirmLinkPage = async () => {
    if (!selectedLinkDocId) return;
    const targetDoc = availablePages.find((d) => d.id === selectedLinkDocId);
    if (!targetDoc) return;

    setIsLinkingPage(true);
    try {
      try {
        await client.linkEntities(targetDoc.id, entity.id, "DOCUMENTS", auth);
        onRelationshipsChanged?.();
      } catch {
        // optional best-effort relationship
      }

      const newAttachment: EntityAttachmentItem = {
        id: `att_page_${targetDoc.id}_${Date.now()}`,
        kind: "page",
        name: targetDoc.name,
        docId: targetDoc.id,
        contextId: targetDoc.contextId ?? null,
        docCode: targetDoc.code,
        uploadedAt: new Date().toISOString(),
      };

      const nextAttachments = [...attachments, newAttachment];
      const nextCustomAttrs = {
        ...entity.customAttrs,
        attachments: nextAttachments,
      };

      const updated = await client.updateEntity(
        {
          id: entity.id,
          entityKind: entity.entityKind,
          customAttrs: nextCustomAttrs,
        },
        auth,
      );

      onUpdateEntity?.(updated);
      message.success("Linked Page");
      setIsLinkPageModalOpen(false);
    } catch (err) {
      console.error("Link page error:", err);
      message.error(err instanceof Error ? err.message : "Failed to link Page");
    } finally {
      setIsLinkingPage(false);
    }
  };

  const handlePromoteNotesToPage = async () => {
    if (!hasNotesToPromote || isPromotingNote) return;
    setIsPromotingNote(true);
    try {
      // 1. Flush draft if local draft differs from entity.notes
      const draft = readLocalDraft(entity.id);
      if (draft !== null && draft !== (entity.notes ?? "")) {
        await client.setEntityNotes(entity.id, draft, auth);
      }

      // 2. Promote note to document
      const newDoc = await client.promoteEntityNotesToDocument(entity.id, auth);

      // 3. Clear local draft immediately
      clearLocalDraft(entity.id);

      // 4. Invalidate/notify relationship changes (promoteEntityNotesToDocument already links newDoc -> entity)
      onRelationshipsChanged?.();

      // 5. Append to customAttrs.attachments
      const newAttachment: EntityAttachmentItem = {
        id: `att_page_${newDoc.id}_${Date.now()}`,
        kind: "page",
        name: newDoc.name,
        docId: newDoc.id,
        contextId: newDoc.contextId ?? null,
        docCode: newDoc.code,
        uploadedAt: new Date().toISOString(),
      };

      const nextAttachments = [...attachments, newAttachment];
      const nextCustomAttrs = {
        ...entity.customAttrs,
        attachments: nextAttachments,
      };

      const updated = await client.updateEntity(
        {
          id: entity.id,
          entityKind: entity.entityKind,
          customAttrs: nextCustomAttrs,
        },
        auth,
      );

      onUpdateEntity?.({
        ...updated,
        notes: "",
      });

      message.success("Promoted note to Page");
      onNavigateToDocument?.(newDoc.id, newDoc.contextId);
    } catch (err) {
      console.error("Promote note error:", err);
      message.error(
        err instanceof Error ? err.message : "Failed to promote note to Page",
      );
    } finally {
      setIsPromotingNote(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLElement>) => {
    if (!editable) return;
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (!editable) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (file) {
        void handleUploadFile(file);
      }
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      if (file) {
        void handleUploadFile(file);
      }
      e.target.value = "";
    }
  };

  const formatSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const triggerFilePicker = () => {
    if (!editable || isUploading) return;
    fileInputRef.current?.click();
  };

  const dropdownMenuItems: NonNullable<MenuProps["items"]> = [
    {
      key: "upload-file",
      icon: <Paperclip size={14} weight="bold" />,
      label: "Upload file",
      onClick: () => triggerFilePicker(),
    },
    {
      key: "new-page",
      icon: <FilePlus size={14} />,
      label: "New Page",
      onClick: () => handleOpenNewPageModal(),
    },
    {
      key: "link-page",
      icon: <LinkSimple size={14} />,
      label: "Link Page",
      onClick: () => {
        void handleOpenLinkPageModal();
      },
    },
    {
      key: "promote-notes",
      icon: <ArrowSquareOut size={14} />,
      label: "Note → Page",
      disabled: !hasNotesToPromote || isPromotingNote,
      ...(hasNotesToPromote ? {} : { title: "No notes to promote" }),
      onClick: () => {
        if (hasNotesToPromote && !isPromotingNote) {
          void handlePromoteNotesToPage();
        }
      },
    },
    { type: "divider" },
    {
      key: "ayon",
      disabled: true,
      label: (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <span style={{ color: "var(--text-4)" }}>AYON</span>
          <span
            style={{
              fontSize: 10,
              padding: "1px 5px",
              borderRadius: 3,
              backgroundColor: "rgba(255, 255, 255, 0.06)",
              color: "var(--text-4)",
            }}
          >
            Soon
          </span>
        </div>
      ),
    },
    {
      key: "p4d",
      disabled: true,
      label: (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <span style={{ color: "var(--text-4)" }}>Perforce (P4D)</span>
          <span
            style={{
              fontSize: 10,
              padding: "1px 5px",
              borderRadius: 3,
              backgroundColor: "rgba(255, 255, 255, 0.06)",
              color: "var(--text-4)",
            }}
          >
            Soon
          </span>
        </div>
      ),
    },
  ];

  const dropdownMenu: MenuProps = { items: dropdownMenuItems };

  const renderModals = () => (
    <>
      <Modal
        title="New Page"
        open={isNewPageModalOpen}
        onOk={handleConfirmCreateNewPage}
        onCancel={() => setIsNewPageModalOpen(false)}
        confirmLoading={isCreatingPage}
        okText="Create & Open"
        destroyOnHidden
      >
        <div style={{ marginTop: 12 }}>
          <Input
            placeholder="Page title"
            value={newPageTitle}
            onChange={(e) => setNewPageTitle(e.target.value)}
            onPressEnter={handleConfirmCreateNewPage}
            autoFocus
          />
        </div>
      </Modal>

      <Modal
        title="Link Page"
        open={isLinkPageModalOpen}
        onOk={handleConfirmLinkPage}
        onCancel={() => setIsLinkPageModalOpen(false)}
        confirmLoading={isLinkingPage}
        okText="Link Page"
        okButtonProps={{ disabled: !selectedLinkDocId }}
        destroyOnHidden
      >
        <div style={{ marginTop: 12 }}>
          <Select
            showSearch
            style={{ width: "100%" }}
            placeholder="Select a Page to link..."
            loading={isLoadingPages}
            value={selectedLinkDocId}
            onChange={(val) => setSelectedLinkDocId(val)}
            filterOption={(input, option) =>
              (option?.label ?? "").toLowerCase().includes(input.toLowerCase())
            }
            options={availablePages.map((p) => ({
              value: p.id,
              label: `${p.name} (${p.code})`,
            }))}
          />
        </div>
      </Modal>
    </>
  );

  if (attachments.length === 0) {
    if (!editable) {
      return null;
    }

    return (
      <div style={{ marginTop: 4 }}>
        <input
          ref={fileInputRef}
          type="file"
          style={{ display: "none" }}
          onChange={handleFileInputChange}
        />
        <Dropdown
          menu={dropdownMenu}
          trigger={["click"]}
          onOpenChange={(open) => {
            if (open) {
              setMenuOpenTick((n) => n + 1);
            }
          }}
        >
          <div>
            <DetailActionRow
              icon={
                isUploading ? (
                  <Spin size="small" />
                ) : (
                  <Paperclip size={15} weight="bold" />
                )
              }
              label={
                isUploading ? (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <span>Uploading attachment…</span>
                    {uploadProgress !== null && (
                      <span style={{ width: 96 }}>
                        <Progress
                          percent={uploadProgress}
                          size="small"
                          showInfo={false}
                        />
                      </span>
                    )}
                  </span>
                ) : isDragging ? (
                  "Drop file to attach"
                ) : (
                  "Attach file"
                )
              }
              disabled={isUploading}
              onClick={() => {
                // Handled by Dropdown trigger
              }}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              style={
                isDragging
                  ? {
                      backgroundColor: "var(--accent-subtle)",
                      outline: "1px dashed var(--accent)",
                      outlineOffset: -1,
                      color: "var(--text-1)",
                    }
                  : undefined
              }
            />
          </div>
        </Dropdown>
        {renderModals()}
      </div>
    );
  }

  return (
    <section
      aria-label="Attachments"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={
        isDragging
          ? {
              borderRadius: 6,
              backgroundColor: "var(--accent-subtle)",
              outline: "1px dashed var(--accent)",
              outlineOffset: 2,
            }
          : undefined
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        style={{ display: "none" }}
        onChange={handleFileInputChange}
      />

      <DetailSectionHeader
        collapsed={collapsed}
        onToggle={() => setCollapsed((prev) => !prev)}
        toggleAriaLabel={
          collapsed ? "Expand attachments" : "Collapse attachments"
        }
        title={
          <span
            style={{
              display: "inline-flex",
              alignItems: "baseline",
              gap: 8,
              fontSize: "var(--fs-section)",
              fontWeight: 600,
              color: "var(--text-1)",
            }}
          >
            <span>Attachments</span>
            <span
              style={{
                fontSize: "var(--fs-meta)",
                fontWeight: 500,
                color: "var(--text-3)",
              }}
            >
              {attachments.length}
            </span>
          </span>
        }
        extra={
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            {isUploading && (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: "var(--fs-meta)",
                  color: "var(--text-4)",
                }}
              >
                <Spin size="small" />
                <span>Uploading…</span>
              </span>
            )}
            <Segmented<"grid" | "list">
              size="small"
              value={viewMode}
              onChange={(val) => setViewMode(val)}
              options={[
                {
                  value: "grid",
                  icon: <SquaresFour size={14} />,
                  title: "Grid view",
                },
                {
                  value: "list",
                  icon: <List size={14} />,
                  title: "List view",
                },
              ]}
            />
            {editable && (
              <Dropdown
                menu={dropdownMenu}
                trigger={["click"]}
                onOpenChange={(open) => {
                  if (open) {
                    setMenuOpenTick((n) => n + 1);
                  }
                }}
              >
                <Tooltip title="Attach..." placement="top">
                  <button
                    type="button"
                    aria-label="Add attachment"
                    className="realm-subtle-icon-btn"
                    disabled={isUploading}
                  >
                    <IconAdd size={14} />
                  </button>
                </Tooltip>
              </Dropdown>
            )}
          </span>
        }
      />

      {/* Attachment Content (Grid or List) */}
      {!collapsed && viewMode === "grid" && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
            gap: 10,
            marginTop: 6,
            paddingLeft: "var(--detail-content-indent)",
          }}
        >
          {attachments.map((att) => {
            const isPage = att.kind === "page";
            const isImage =
              !isPage && (att.contentType?.startsWith("image/") ?? false);
            const isVideo =
              !isPage && (att.contentType?.startsWith("video/") ?? false);

            if (isPage) {
              return (
                <div
                  key={att.id}
                  style={{
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    borderRadius: 6,
                    overflow: "hidden",
                    backgroundColor: "rgba(255, 255, 255, 0.02)",
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      att.docId &&
                      onNavigateToDocument?.(att.docId, att.contextId)
                    }
                    style={{
                      all: "unset",
                      display: "flex",
                      flexDirection: "column",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                    title={`Open page: ${att.name}`}
                  >
                    <div
                      style={{
                        height: 100,
                        backgroundColor: "#141416",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                        position: "relative",
                        borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
                      }}
                    >
                      <FileText
                        size={36}
                        color="var(--accent, #a78bfa)"
                        weight="duotone"
                      />
                    </div>
                    <div
                      style={{
                        padding: "8px 10px 4px 10px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 2,
                      }}
                    >
                      <span
                        title={att.name}
                        style={{
                          fontSize: 12,
                          fontWeight: 500,
                          color: "var(--text-1)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {att.name}
                      </span>
                    </div>
                  </button>

                  <div
                    style={{
                      padding: "0 10px 8px 10px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: 11,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 10,
                        color: "var(--text-4)",
                        backgroundColor: "rgba(255, 255, 255, 0.06)",
                        padding: "1px 5px",
                        borderRadius: 3,
                      }}
                    >
                      {att.docCode || "Page"}
                    </span>
                    {editable && (
                      <Button
                        type="text"
                        size="small"
                        danger
                        icon={<Trash size={12} />}
                        onClick={() => handleDeleteAttachment(att.id, "page")}
                        style={{ padding: "0 4px", height: 20 }}
                        title="Unlink Page"
                      />
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={att.id}
                style={{
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  borderRadius: 6,
                  overflow: "hidden",
                  backgroundColor: "rgba(255, 255, 255, 0.02)",
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                {/* Media Preview Thumbnail */}
                <div
                  style={{
                    height: 100,
                    backgroundColor: "#111",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                    position: "relative",
                  }}
                >
                  {isImage && att.url ? (
                    <Image
                      src={att.url}
                      alt={att.name}
                      style={{
                        width: "100%",
                        height: 100,
                        objectFit: "cover",
                      }}
                      fallback="https://placehold.co/180x100/18181b/a1a1aa?text=Image"
                    />
                  ) : isVideo && att.url ? (
                    <video
                      src={att.url}
                      controls={false}
                      style={{
                        width: "100%",
                        height: 100,
                        objectFit: "cover",
                      }}
                    >
                      <track kind="captions" />
                    </video>
                  ) : (
                    <File size={32} color="var(--text-4)" />
                  )}
                </div>

                {/* Card Meta & Actions */}
                <div
                  style={{
                    padding: "8px 10px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                    }}
                  >
                    <span
                      title={att.name}
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        color: "var(--text-1)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        flex: 1,
                      }}
                    >
                      {att.name}
                    </span>
                    {editable && (
                      <Button
                        type="text"
                        size="small"
                        danger
                        icon={<Trash size={12} />}
                        onClick={() => handleDeleteAttachment(att.id, "file")}
                        style={{ padding: "0 4px", height: 20 }}
                        title="Delete attachment"
                      />
                    )}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: 11,
                      color: "var(--text-4)",
                    }}
                  >
                    <span>
                      {att.byteSize !== undefined
                        ? formatSize(att.byteSize)
                        : ""}
                    </span>
                    {att.url && (
                      <a
                        href={att.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: "var(--accent, #a78bfa)" }}
                      >
                        Open
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!collapsed && viewMode === "list" && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            marginTop: 6,
            paddingLeft: "var(--detail-content-indent)",
          }}
        >
          {attachments.map((att) => {
            const isPage = att.kind === "page";
            const isImage =
              !isPage && (att.contentType?.startsWith("image/") ?? false);
            const isVideo =
              !isPage && (att.contentType?.startsWith("video/") ?? false);

            return (
              <div
                key={att.id}
                style={{
                  height: 36,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0 10px",
                  borderRadius: 4,
                  border: "1px solid rgba(255, 255, 255, 0.06)",
                  backgroundColor: "rgba(255, 255, 255, 0.02)",
                  gap: 12,
                }}
              >
                {/* Left: Icon + Name */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    minWidth: 0,
                    flex: 1,
                  }}
                >
                  {isPage ? (
                    <FileText size={16} color="var(--accent, #a78bfa)" />
                  ) : isImage && att.url ? (
                    <span
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 2,
                        overflow: "hidden",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: "#111",
                        flexShrink: 0,
                      }}
                    >
                      <img
                        src={att.url}
                        alt={att.name}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                        }}
                      />
                    </span>
                  ) : isVideo ? (
                    <File size={16} color="var(--text-4)" />
                  ) : (
                    <File size={16} color="var(--text-4)" />
                  )}

                  {isPage ? (
                    <button
                      type="button"
                      onClick={() =>
                        att.docId &&
                        onNavigateToDocument?.(att.docId, att.contextId)
                      }
                      style={{
                        all: "unset",
                        fontSize: 12,
                        fontWeight: 500,
                        color: "var(--text-1)",
                        cursor: "pointer",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      title={`Open page: ${att.name}`}
                    >
                      {att.name}
                    </button>
                  ) : (
                    <span
                      title={att.name}
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        color: "var(--text-1)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {att.name}
                    </span>
                  )}
                </div>

                {/* Right: Meta & Actions */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    flexShrink: 0,
                  }}
                >
                  {isPage ? (
                    <span
                      style={{
                        fontSize: 10,
                        color: "var(--text-4)",
                        backgroundColor: "rgba(255, 255, 255, 0.06)",
                        padding: "1px 5px",
                        borderRadius: 3,
                      }}
                    >
                      {att.docCode || "Page"}
                    </span>
                  ) : (
                    <span style={{ fontSize: 11, color: "var(--text-4)" }}>
                      {att.byteSize !== undefined
                        ? formatSize(att.byteSize)
                        : ""}
                    </span>
                  )}

                  {!isPage && att.url && (
                    <a
                      href={att.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontSize: 11,
                        color: "var(--accent, #a78bfa)",
                        textDecoration: "none",
                      }}
                    >
                      Open
                    </a>
                  )}

                  {isPage && (
                    <button
                      type="button"
                      onClick={() =>
                        att.docId &&
                        onNavigateToDocument?.(att.docId, att.contextId)
                      }
                      style={{
                        all: "unset",
                        fontSize: 11,
                        color: "var(--accent, #a78bfa)",
                        cursor: "pointer",
                      }}
                    >
                      Open
                    </button>
                  )}

                  {editable && (
                    <Button
                      type="text"
                      size="small"
                      danger
                      icon={<Trash size={12} />}
                      onClick={() =>
                        handleDeleteAttachment(att.id, isPage ? "page" : "file")
                      }
                      style={{ padding: "0 4px", height: 20 }}
                      title={isPage ? "Unlink Page" : "Delete attachment"}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {renderModals()}
    </section>
  );
}
