import { Input } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export interface EntityNotesSectionProps {
  entityId: string;
  notes: string;
  editable: boolean;
  onSaveNotes: (nextNotes: string) => Promise<void> | void;
  onPromoteToPage?: (() => Promise<void> | void) | undefined;
}

type SaveState = "idle" | "saving" | "saved" | "error";

const AUTOSAVE_DELAY_MS = 1200;

function draftStorageKey(entityId: string): string {
  return `realm.noteDraft.${entityId}`;
}

function readLocalDraft(entityId: string): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage.getItem(draftStorageKey(entityId));
  } catch {
    return null;
  }
}

function writeLocalDraft(entityId: string, value: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(draftStorageKey(entityId), value);
  } catch {
    // ignore storage quota errors
  }
}

function clearLocalDraft(entityId: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(draftStorageKey(entityId));
  } catch {
    // ignore storage errors
  }
}

export function EntityNotesSection({
  entityId,
  notes,
  editable,
  onSaveNotes,
  onPromoteToPage,
}: EntityNotesSectionProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(notes);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [isPromoting, setIsPromoting] = useState(false);

  const lastSavedRef = useRef(notes);
  const draftRef = useRef(draft);
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;
  const saveStateRef = useRef(saveState);
  saveStateRef.current = saveState;
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const onSaveNotesRef = useRef(onSaveNotes);
  onSaveNotesRef.current = onSaveNotes;
  const debounceTimerRef = useRef<number | null>(null);

  const clearDebounceTimer = useCallback(() => {
    if (debounceTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const persistNotes = useCallback(
    async (value: string, targetEntityId: string) => {
      if (value === lastSavedRef.current) {
        clearLocalDraft(targetEntityId);
        setSaveState("idle");
        return;
      }
      setSaveState("saving");
      try {
        await onSaveNotesRef.current(value);
        lastSavedRef.current = value;
        clearLocalDraft(targetEntityId);
        setRestoredDraft(false);
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    },
    [],
  );

  useEffect(() => {
    clearDebounceTimer();
    const serverNotes = notesRef.current;
    lastSavedRef.current = serverNotes;
    const savedDraft = readLocalDraft(entityId);
    if (savedDraft !== null && savedDraft !== serverNotes) {
      setDraft(savedDraft);
      draftRef.current = savedDraft;
      setIsEditing(true);
      setRestoredDraft(true);
      setSaveState("idle");
    } else {
      if (savedDraft === serverNotes) {
        clearLocalDraft(entityId);
      }
      setDraft(serverNotes);
      draftRef.current = serverNotes;
      setIsEditing(false);
      setRestoredDraft(false);
      setSaveState("idle");
    }

    return () => {
      clearDebounceTimer();
      const pendingDraft = draftRef.current;
      if (pendingDraft !== lastSavedRef.current) {
        void Promise.resolve(onSaveNotesRef.current(pendingDraft))
          .then(() => {
            clearLocalDraft(entityId);
          })
          .catch(() => {
            // keep local draft intact
          });
      }
    };
  }, [entityId, clearDebounceTimer]);

  useEffect(() => {
    lastSavedRef.current = notes;
    if (
      !isEditingRef.current &&
      saveStateRef.current !== "saving" &&
      saveStateRef.current !== "error"
    ) {
      setDraft(notes);
      draftRef.current = notes;
    }
  }, [notes]);

  const displayNotes = draft;
  const trimmed = displayNotes.trim();
  if (!trimmed && !isEditing && !editable) {
    return null;
  }

  const startEditing = () => {
    setDraft(displayNotes);
    draftRef.current = displayNotes;
    setSaveState("idle");
    setIsEditing(true);
  };

  const commit = () => {
    clearDebounceTimer();
    setIsEditing(false);
    if (draftRef.current !== lastSavedRef.current) {
      void persistNotes(draftRef.current, entityId);
    }
  };

  const handleChange = (nextValue: string) => {
    setDraft(nextValue);
    draftRef.current = nextValue;
    setRestoredDraft(false);
    writeLocalDraft(entityId, nextValue);
    clearDebounceTimer();
    if (nextValue === lastSavedRef.current) {
      clearLocalDraft(entityId);
      setSaveState("idle");
      return;
    }
    setSaveState("idle");
    if (typeof window !== "undefined") {
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        void persistNotes(nextValue, entityId);
      }, AUTOSAVE_DELAY_MS);
    }
  };

  const statusIndicator =
    saveState === "saving" ? (
      <span style={{ fontSize: "var(--fs-meta)", color: "var(--text-4)" }}>
        Saving…
      </span>
    ) : saveState === "saved" ? (
      <span style={{ fontSize: "var(--fs-meta)", color: "var(--text-4)" }}>
        Saved
      </span>
    ) : saveState === "error" ? (
      <span style={{ fontSize: "var(--fs-meta)", color: "#f87171" }}>
        Save failed (draft kept)
      </span>
    ) : restoredDraft ? (
      <span
        style={{
          fontSize: "var(--fs-meta)",
          color: "var(--accent-yellow)",
        }}
      >
        Restored unsaved draft
      </span>
    ) : null;

  const showUtilityBar =
    Boolean(statusIndicator) ||
    Boolean(onPromoteToPage && trimmed) ||
    isEditing;

  return (
    <div
      style={{
        borderTop: "1px solid rgba(255, 255, 255, 0.08)",
        marginTop: 14,
        paddingTop: 14,
      }}
    >
      {showUtilityBar && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 10,
            marginBottom: 6,
            minHeight: 20,
          }}
        >
          {statusIndicator}
          {onPromoteToPage && trimmed && (
            <button
              type="button"
              className="realm-breadcrumb-item"
              style={{ fontSize: "var(--fs-meta)", color: "var(--text-3)" }}
              disabled={isPromoting}
              onClick={async () => {
                if (isPromoting) return;
                setIsPromoting(true);
                try {
                  await onPromoteToPage();
                } finally {
                  setIsPromoting(false);
                }
              }}
            >
              {isPromoting ? "Promoting…" : "Promote to Page"}
            </button>
          )}
          {editable && isEditing && (
            <button
              type="button"
              className="realm-breadcrumb-item"
              style={{ fontSize: "var(--fs-meta)", color: "var(--text-3)" }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={commit}
            >
              Done
            </button>
          )}
        </div>
      )}

      {isEditing ? (
        <Input.TextArea
          autoFocus
          variant="borderless"
          autoSize={{ minRows: 5, maxRows: 24 }}
          aria-label="Entity Markdown notes"
          placeholder="Write notes… (Markdown supported)"
          value={draft}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              clearDebounceTimer();
              const reverted = lastSavedRef.current;
              setDraft(reverted);
              draftRef.current = reverted;
              clearLocalDraft(entityId);
              setRestoredDraft(false);
              setSaveState("idle");
              setIsEditing(false);
            } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              commit();
            }
          }}
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "var(--fs-body)",
            lineHeight: "1.65",
            color: "var(--text-1)",
            padding: 0,
          }}
        />
      ) : trimmed ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: click-to-edit Notion-style lightweight note canvas
        // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard editing handled via focusable placeholder / textarea
        <div
          className="realm-markdown"
          style={{
            cursor: editable ? "text" : undefined,
            minHeight: 48,
          }}
          onClick={(e) => {
            if (!editable) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest("a, button, input")) return;
            const selection = window.getSelection()?.toString().trim();
            if (selection) return;
            startEditing();
          }}
        >
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {displayNotes}
          </ReactMarkdown>
        </div>
      ) : (
        <button
          type="button"
          onClick={startEditing}
          style={{
            width: "100%",
            minHeight: 72,
            padding: 0,
            border: "none",
            background: "transparent",
            textAlign: "left",
            verticalAlign: "top",
            display: "flex",
            alignItems: "flex-start",
            color: "var(--text-5)",
            fontSize: "var(--fs-body)",
            lineHeight: "1.65",
            cursor: "text",
          }}
        >
          Write notes…
        </button>
      )}
    </div>
  );
}
