import { Input } from "antd";
import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { DetailActionRow, DetailSectionHeader } from "../../ui/DetailSection";
import { IconMarkdown } from "../../ui/icons";

export interface EntityNotesSectionProps {
  notes: string;
  editable: boolean;
  onSaveNotes: (nextNotes: string) => Promise<void> | void;
}

export function EntityNotesSection({
  notes,
  editable,
  onSaveNotes,
}: EntityNotesSectionProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [draft, setDraft] = useState(notes);

  useEffect(() => {
    if (!isEditing) {
      setDraft(notes);
    }
  }, [notes, isEditing]);

  const trimmed = notes.trim();
  if (!trimmed && !isEditing) {
    if (!editable) {
      return null;
    }
    return (
      <DetailActionRow
        icon={<IconMarkdown size={15} />}
        label="Add note"
        onClick={() => {
          setDraft(notes);
          setCollapsed(false);
          setIsEditing(true);
        }}
      />
    );
  }

  const commit = () => {
    setIsEditing(false);
    if (draft !== notes) {
      void onSaveNotes(draft);
    }
  };

  return (
    <div>
      <DetailSectionHeader
        title="Notes"
        collapsed={collapsed}
        onToggle={() => setCollapsed((prev) => !prev)}
        toggleAriaLabel={collapsed ? "Expand notes" : "Collapse notes"}
        extra={
          editable ? (
            <button
              type="button"
              className="realm-breadcrumb-item"
              style={{ fontSize: "var(--fs-meta)", color: "var(--text-3)" }}
              onClick={() => {
                if (isEditing) {
                  commit();
                } else {
                  setDraft(notes);
                  setCollapsed(false);
                  setIsEditing(true);
                }
              }}
            >
              {isEditing ? "Done" : "Edit"}
            </button>
          ) : null
        }
      />

      {!collapsed &&
        (isEditing ? (
          <div style={{ paddingLeft: "var(--detail-content-indent)" }}>
            <Input.TextArea
              autoFocus
              autoSize={{ minRows: 4, maxRows: 20 }}
              aria-label="Entity Markdown notes"
              placeholder="Write Markdown notes..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setDraft(notes);
                  setIsEditing(false);
                } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  commit();
                }
              }}
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "var(--fs-pill)",
                lineHeight: "20px",
                color: "var(--text-1)",
                backgroundColor: "#161616",
                borderColor: "rgba(255, 255, 255, 0.12)",
                padding: "8px 10px",
              }}
            />
          </div>
        ) : (
          // biome-ignore lint/a11y/noStaticElementInteractions: double-click shortcut alongside explicit Edit button
          <div
            className="realm-markdown"
            style={{ paddingLeft: "var(--detail-content-indent)" }}
            onDoubleClick={() => {
              if (editable) {
                setDraft(notes);
                setIsEditing(true);
              }
            }}
          >
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{notes}</ReactMarkdown>
          </div>
        ))}
    </div>
  );
}
