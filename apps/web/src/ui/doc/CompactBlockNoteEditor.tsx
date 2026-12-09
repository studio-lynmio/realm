import { BlockNoteView } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";
import { useEffect, useRef } from "react";
import "@mantine/core/styles.css";
import "@blocknote/mantine/style.css";
import "./blocknote-realm.css";

export interface CompactBlockNoteEditorProps {
  editorKey: string;
  initialMarkdown: string;
  editable: boolean;
  onChangeMarkdown: (nextMarkdown: string) => void;
  onBlur?: (() => void) | undefined;
}

export function CompactBlockNoteEditor({
  editorKey,
  initialMarkdown,
  editable,
  onChangeMarkdown,
  onBlur,
}: CompactBlockNoteEditorProps) {
  const editor = useCreateBlockNote({}, [editorKey]);

  const onChangeRef = useRef(onChangeMarkdown);
  onChangeRef.current = onChangeMarkdown;
  const initialMarkdownRef = useRef(initialMarkdown);
  initialMarkdownRef.current = initialMarkdown;
  const isSeedingRef = useRef(true);

  useEffect(() => {
    let active = true;
    isSeedingRef.current = true;

    const seed = async () => {
      const md = initialMarkdownRef.current.trim();
      if (!md) {
        isSeedingRef.current = false;
        return;
      }
      try {
        const blocks = await editor.tryParseMarkdownToBlocks(md);
        if (!active) return;
        if (blocks.length > 0) {
          editor.replaceBlocks(editor.document, blocks);
        }
      } catch (err) {
        console.warn("Failed to parse entity notes markdown:", err);
      } finally {
        if (active) {
          // Defer clearing the guard one microtask so the synchronous onChange from replaceBlocks is ignored
          queueMicrotask(() => {
            if (active) {
              isSeedingRef.current = false;
            }
          });
        }
      }
    };

    void seed();

    return () => {
      active = false;
    };
  }, [editor]);

  useEffect(() => {
    const unsubscribe = editor.onChange(async () => {
      if (isSeedingRef.current) return;
      try {
        const md = (await editor.blocksToMarkdownLossy(editor.document))
          .replace(/\n+$/, "")
          .trimEnd();
        onChangeRef.current(md);
      } catch {
        // ignore serialization errors
      }
    });

    return () => {
      if (typeof unsubscribe === "function") {
        unsubscribe();
      }
    };
  }, [editor]);

  return (
    <section
      aria-label="Notes editor"
      className="realm-modal-notes"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          onBlur?.();
        }
      }}
    >
      <BlockNoteView
        editor={
          editor as unknown as Parameters<typeof BlockNoteView>[0]["editor"]
        }
        editable={editable}
        theme="dark"
      />
    </section>
  );
}
