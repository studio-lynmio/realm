import { File, Paperclip, Trash } from "@phosphor-icons/react";
import { Button, Image, Modal, message, Progress, Spin, Tooltip } from "antd";
import { type ChangeEvent, type DragEvent, useRef, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type { RealmEntity } from "../../domain/types";
import { DetailActionRow, DetailSectionHeader } from "../../ui/DetailSection";
import { IconAdd } from "../../ui/icons";

export interface EntityAttachmentItem {
  id: string;
  name: string;
  url: string;
  contentType: string;
  byteSize: number;
  uploadedAt: string;
}

export interface EntityAttachmentsSectionProps {
  entity: RealmEntity;
  client: RealmDataClient;
  auth: AuthSessionContext;
  editable?: boolean | undefined;
  onUpdateEntity?: ((entity: RealmEntity) => void) | undefined;
}

export function EntityAttachmentsSection({
  entity,
  client,
  auth,
  editable = true,
  onUpdateEntity,
}: EntityAttachmentsSectionProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Extract attachments from entity.customAttrs.attachments
  const attachments: EntityAttachmentItem[] = Array.isArray(
    entity.customAttrs?.attachments,
  )
    ? (entity.customAttrs.attachments as EntityAttachmentItem[])
    : [];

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
      if (presign.uploadUrl.startsWith("mock://")) {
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

  const handleDeleteAttachment = (attachmentId: string) => {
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

  if (attachments.length === 0) {
    if (!editable) {
      return null;
    }

    return (
      <div>
        <input
          ref={fileInputRef}
          type="file"
          style={{ display: "none" }}
          onChange={handleFileInputChange}
        />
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
          onClick={triggerFilePicker}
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
          editable ? (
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
              <Tooltip title="Attach file" placement="top">
                <button
                  type="button"
                  aria-label="Attach file"
                  className="realm-subtle-icon-btn"
                  disabled={isUploading}
                  onClick={triggerFilePicker}
                >
                  <IconAdd size={14} />
                </button>
              </Tooltip>
            </span>
          ) : null
        }
      />

      {/* Attachment Cards Grid */}
      {!collapsed && (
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
            const isImage = att.contentType.startsWith("image/");
            const isVideo = att.contentType.startsWith("video/");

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
                  {isImage ? (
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
                  ) : isVideo ? (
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
                        onClick={() => handleDeleteAttachment(att.id)}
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
                    <span>{formatSize(att.byteSize)}</span>
                    <a
                      href={att.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "var(--accent, #a78bfa)" }}
                    >
                      Open
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
