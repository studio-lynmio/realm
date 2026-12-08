import {
  type BlockNoteEditor,
  BlockNoteSchema,
  defaultInlineContentSpecs,
  type PartialBlock,
} from "@blocknote/core";
import { BlockNoteView } from "@blocknote/mantine";
import {
  createReactInlineContentSpec,
  SuggestionMenuController,
  useCreateBlockNote,
} from "@blocknote/react";
import type React from "react";
import { useEffect, useRef } from "react";
import "@mantine/core/styles.css";
import "@blocknote/mantine/style.css";
import "./blocknote-realm.css";
import { IconPage, KIND_ICONS } from "../icons";

export interface MentionableEntity {
  id: string;
  kind: string;
  name: string;
  code?: string | null;
  status?: string | null;
  icon?: string | null;
}

export interface CollaborationConfig {
  fragment: unknown;
  user: {
    name: string;
    color: string;
  };
  provider?: unknown;
}

export interface BlockNoteCanvasProps {
  docId: string;
  initialContentJson?: unknown;
  onChange?: ((contentJson: unknown, contentMd: string) => void) | undefined;
  editable?: boolean;
  mentionableEntities?: MentionableEntity[];
  onOpenEntityDetail?: ((entityId: string, kind?: string) => void) | undefined;
  collaboration?: CollaborationConfig | undefined;
  uploadFile?: ((file: File) => Promise<string>) | undefined;
  resolveFileUrl?: ((url: string) => Promise<string>) | undefined;
}

const activeDetailOpenerRef: {
  current?: ((entityId: string, kind?: string) => void) | undefined;
} = {
  current: undefined,
};

const renderEntityKindIcon = (kind: string) => {
  if (kind === "task") {
    const TaskIcon = KIND_ICONS.task;
    return <TaskIcon size={12} color="#1677ff" />;
  }
  if (kind === "asset") {
    const AssetIcon = KIND_ICONS.asset;
    return <AssetIcon size={12} color="#fa8c16" />;
  }
  if (kind === "context") {
    const ContextIcon = KIND_ICONS.context;
    return <ContextIcon size={12} color="#722ed1" />;
  }
  return <IconPage size={12} color="#52c41a" />;
};

const entityMentionSpec = createReactInlineContentSpec(
  {
    type: "entityMention",
    propSchema: {
      entityId: {
        default: "",
      },
      label: {
        default: "",
      },
      kind: {
        default: "task",
      },
    },
    content: "none",
  },
  {
    render: (props) => {
      const { entityId, label, kind } = props.inlineContent.props;
      return (
        // biome-ignore lint/a11y/noStaticElementInteractions: inline mention pill
        // biome-ignore lint/a11y/useKeyWithClickEvents: inline mention pill
        <span
          data-entity-id={entityId}
          data-entity-kind={kind}
          className="entity-mention-pill"
          onClick={(e) => {
            e.stopPropagation();
            activeDetailOpenerRef.current?.(entityId, kind);
          }}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: "1px 6px",
            borderRadius: 4,
            backgroundColor: "#1f1f1f",
            border: "1px solid #333333",
            color: "#e6e6e6",
            fontSize: 12,
            cursor: "pointer",
            userSelect: "none",
            verticalAlign: "middle",
            lineHeight: "18px",
          }}
        >
          {renderEntityKindIcon(kind)}
          <span>{label || "Untitled"}</span>
        </span>
      );
    },
  },
);

const realmDocSchema = BlockNoteSchema.create({
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    entityMention: entityMentionSpec,
  },
});

export const BlockNoteCanvas: React.FC<BlockNoteCanvasProps> = ({
  docId,
  initialContentJson,
  onChange,
  editable = true,
  mentionableEntities = [],
  onOpenEntityDetail,
  collaboration,
  uploadFile,
  resolveFileUrl,
}) => {
  const initialBlocks =
    Array.isArray(initialContentJson) && initialContentJson.length > 0
      ? (initialContentJson as PartialBlock[])
      : undefined;

  activeDetailOpenerRef.current = onOpenEntityDetail;

  const mentionableEntitiesRef = useRef(mentionableEntities);
  mentionableEntitiesRef.current = mentionableEntities;

  const editor = useCreateBlockNote(
    {
      schema: realmDocSchema,
      ...(initialBlocks && !collaboration
        ? { initialContent: initialBlocks }
        : {}),
      ...(collaboration
        ? {
            collaboration: collaboration as any,
          }
        : {}),
      ...(uploadFile ? { uploadFile } : {}),
      ...(resolveFileUrl ? { resolveFileUrl } : {}),
    },
    [docId, collaboration?.provider],
  ) as unknown as BlockNoteEditor<
    // biome-ignore lint/suspicious/noExplicitAny: default block schema mapping
    any,
    typeof realmDocSchema.inlineContentSchema,
    // biome-ignore lint/suspicious/noExplicitAny: default style schema mapping
    any
  >;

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
      <BlockNoteView
        editor={
          editor as unknown as Parameters<typeof BlockNoteView>[0]["editor"]
        }
        editable={editable}
        theme="dark"
      >
        <SuggestionMenuController
          triggerCharacter="@"
          getItems={async (query) => {
            const list = mentionableEntitiesRef.current ?? [];
            const q = query.trim().toLowerCase();
            const filtered = q
              ? list.filter(
                  (e) =>
                    e.name.toLowerCase().includes(q) ||
                    (e.code?.toLowerCase().includes(q) ?? false),
                )
              : list;

            return filtered.slice(0, 15).map((e) => ({
              title: e.name,
              subtext: e.code ? `${e.code} · ${e.kind}` : e.kind,
              onItemClick: () => {
                editor.insertInlineContent([
                  {
                    type: "entityMention",
                    props: {
                      entityId: e.id,
                      label: e.name,
                      kind: e.kind,
                    },
                  },
                  " ",
                ]);
              },
            }));
          }}
        />
      </BlockNoteView>
    </div>
  );
};
