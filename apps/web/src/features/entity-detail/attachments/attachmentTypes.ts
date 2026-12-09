import type { RealmEntity } from "../../../domain/types";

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

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function extractEntityAttachments(
  entity: RealmEntity,
): EntityAttachmentItem[] {
  const custom = entity.customAttrs as
    | { attachments?: EntityAttachmentItem[] }
    | undefined;
  return Array.isArray(custom?.attachments) ? custom.attachments : [];
}

export function resolveEntityTargetContextId(
  entity: RealmEntity,
): string | null {
  if (entity.entityKind === "context") {
    return entity.id;
  }
  return "contextId" in entity ? (entity.contextId ?? null) : null;
}
