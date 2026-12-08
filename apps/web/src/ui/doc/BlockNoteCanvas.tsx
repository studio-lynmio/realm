import type { PartialBlock } from "@blocknote/core";
import { BlockNoteView } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";
import type React from "react";
import { useEffect, useRef } from "react";
import "@mantine/core/styles.css";
import "@blocknote/mantine/style.css";
import "./blocknote-realm.css";

export interface BlockNoteCanvasProps {
  docId: string;
  initialContentJson?: unknown;
  onChange?: (contentJson: unknown, contentMd: string) => void;
  editable?: boolean;
}

export const BlockNoteCanvas: React.FC<BlockNoteCanvasProps> = ({
  docId,
  initialContentJson,
  onChange,
  editable = true,
}) => {
  const initialBlocks =
    Array.isArray(initialContentJson) && initialContentJson.length > 0
      ? (initialContentJson as PartialBlock[])
      : undefined;

  const editor = useCreateBlockNote(
    initialBlocks ? { initialContent: initialBlocks } : {},
  );

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!editor || !onChangeRef.current) return;

    const unsubscribe = editor.onChange(async () => {
      const blocks = editor.document;
      try {
        const md = await editor.blocksToMarkdownLossy(blocks);
        onChangeRef.current?.(blocks, md);
      } catch {
        onChangeRef.current?.(blocks, "");
      }
    });

    return () => {
      if (typeof unsubscribe === "function") {
        unsubscribe();
      }
    };
  }, [editor]);

  return (
    <div
      key={docId}
      style={{
        flex: 1,
        height: "100%",
        overflowY: "auto",
        backgroundColor: "#0c0c0c",
      }}
    >
      <BlockNoteView editor={editor as any} editable={editable} theme="dark" />
    </div>
  );
};
