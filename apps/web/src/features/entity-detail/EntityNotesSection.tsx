import { useCallback, useEffect, useRef, useState } from "react";
import { CompactBlockNoteEditor } from "../../ui/doc/CompactBlockNoteEditor";

export interface EntityNotesSectionProps {
  entityId: string;
  notes: string;
  editable: boolean;
  onSaveNotes: (nextNotes: string) => Promise<void> | void;
  onPromoteToPage?: (() => Promise<void> | void) | undefined;
}

type SaveState = "idle" | "saving" | "saved" | "error";

const AUTOSAVE_DELAY_MS = 1200;

export function draftStorageKey(entityId: string): string {
  return `realm.noteDraft.${entityId}`;
}

export function readLocalDraft(entityId: string): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage.getItem(draftStorageKey(entityId));
  } catch {
    return null;
  }
}

export function writeLocalDraft(entityId: string, value: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(draftStorageKey(entityId), value);
  } catch {
    // ignore storage quota errors
  }
}

export function clearLocalDraft(entityId: string): void {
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
  const [initialMarkdown, setInitialMarkdown] = useState(() => {
    const savedDraft = readLocalDraft(entityId);
    return savedDraft !== null && savedDraft !== notes ? savedDraft : notes;
  });
  const [hasContent, setHasContent] = useState(
    () => initialMarkdown.trim().length > 0,
  );
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [restoredDraft, setRestoredDraft] = useState(() => {
    const savedDraft = readLocalDraft(entityId);
    return savedDraft !== null && savedDraft !== notes;
  });

  const [isPromoting, setIsPromoting] = useState(false);

  const lastSavedRef = useRef(notes);
  const draftRef = useRef(initialMarkdown);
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
      setInitialMarkdown(savedDraft);
      draftRef.current = savedDraft;
      setHasContent(savedDraft.trim().length > 0);
      setRestoredDraft(true);
      setSaveState("idle");
    } else {
      if (savedDraft === serverNotes) {
        clearLocalDraft(entityId);
      }
      setInitialMarkdown(serverNotes);
      draftRef.current = serverNotes;
      setHasContent(serverNotes.trim().length > 0);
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
  }, [notes]);

  const handleChangeMarkdown = useCallback(
    (nextValue: string) => {
      draftRef.current = nextValue;
      setHasContent(nextValue.trim().length > 0);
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
    },
    [entityId, clearDebounceTimer, persistNotes],
  );

  const handleBlur = useCallback(() => {
    clearDebounceTimer();
    if (draftRef.current !== lastSavedRef.current) {
      void persistNotes(draftRef.current, entityId);
    }
  }, [clearDebounceTimer, entityId, persistNotes]);

  if (!hasContent && !editable) {
    return null;
  }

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
    Boolean(statusIndicator) || Boolean(onPromoteToPage && hasContent);

  return (
    <div
      style={{
        position: "relative",
        borderTop: "1px solid rgba(255, 255, 255, 0.08)",
        marginTop: 14,
        paddingTop: 12,
      }}
    >
      {showUtilityBar && (
        <div
          style={{
            position: "absolute",
            top: 10,
            right: 0,
            zIndex: 2,
            display: "flex",
            alignItems: "center",
            gap: 10,
            pointerEvents: "none",
          }}
        >
          {statusIndicator}
          {onPromoteToPage && hasContent && (
            <button
              type="button"
              className="realm-breadcrumb-item"
              style={{
                fontSize: "var(--fs-meta)",
                color: "var(--text-3)",
                pointerEvents: "auto",
              }}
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
        </div>
      )}

      <CompactBlockNoteEditor
        editorKey={entityId}
        initialMarkdown={initialMarkdown}
        editable={editable}
        onChangeMarkdown={handleChangeMarkdown}
        onBlur={handleBlur}
      />
    </div>
  );
}
