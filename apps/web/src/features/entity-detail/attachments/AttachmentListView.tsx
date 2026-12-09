import { File, FileText, Trash } from "@phosphor-icons/react";
import { Button } from "antd";
import {
  type EntityAttachmentItem,
  type EntityAttachmentKind,
  formatAttachmentSize,
} from "./attachmentTypes";

export interface AttachmentListViewProps {
  attachments: EntityAttachmentItem[];
  editable?: boolean | undefined;
  onOpenPage?:
    | ((docId: string, contextId?: string | null | undefined) => void)
    | undefined;
  onDeleteAttachment?:
    | ((id: string, kind: EntityAttachmentKind) => void)
    | undefined;
}

export function AttachmentListView({
  attachments,
  editable = true,
  onOpenPage,
  onDeleteAttachment,
}: AttachmentListViewProps) {
  return (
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
                    att.docId && onOpenPage?.(att.docId, att.contextId)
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
                    ? formatAttachmentSize(att.byteSize)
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
                    att.docId && onOpenPage?.(att.docId, att.contextId)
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
                    onDeleteAttachment?.(att.id, isPage ? "page" : "file")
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
  );
}
