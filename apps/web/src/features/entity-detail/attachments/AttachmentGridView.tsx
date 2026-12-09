import { File, FileText, Trash } from "@phosphor-icons/react";
import { Button, Image } from "antd";
import {
  type EntityAttachmentItem,
  type EntityAttachmentKind,
  formatAttachmentSize,
} from "./attachmentTypes";

export interface AttachmentGridViewProps {
  attachments: EntityAttachmentItem[];
  editable?: boolean | undefined;
  onOpenPage?:
    | ((docId: string, contextId?: string | null | undefined) => void)
    | undefined;
  onDeleteAttachment?:
    | ((id: string, kind: EntityAttachmentKind) => void)
    | undefined;
}

export function AttachmentGridView({
  attachments,
  editable = true,
  onOpenPage,
  onDeleteAttachment,
}: AttachmentGridViewProps) {
  return (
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
                  att.docId && onOpenPage?.(att.docId, att.contextId)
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
                    onClick={() => onDeleteAttachment?.(att.id, "page")}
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
                    onClick={() => onDeleteAttachment?.(att.id, "file")}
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
                    ? formatAttachmentSize(att.byteSize)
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
  );
}
