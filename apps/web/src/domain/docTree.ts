import type { DocumentEntity } from "./types";

export interface DocTreeNode {
  readonly doc: DocumentEntity;
  readonly children: DocTreeNode[];
}

/**
 * Builds a nested document tree from a flat list of documents.
 * Sorts siblings by `sortOrder` ascending, with `createdAt` ascending as tie-breaker.
 * Unreachable parent references fall back to root level.
 */
export function buildDocTree(
  documents: readonly DocumentEntity[],
): DocTreeNode[] {
  const docMap = new Map<string, DocumentEntity>();
  for (const doc of documents) {
    docMap.set(doc.id, doc);
  }

  const childrenMap = new Map<string, DocumentEntity[]>();
  const rootDocs: DocumentEntity[] = [];

  for (const doc of documents) {
    const parentId = doc.parentDocId;
    if (parentId && docMap.has(parentId) && parentId !== doc.id) {
      const list = childrenMap.get(parentId);
      if (list) {
        list.push(doc);
      } else {
        childrenMap.set(parentId, [doc]);
      }
    } else {
      rootDocs.push(doc);
    }
  }

  const sortDocs = (a: DocumentEntity, b: DocumentEntity): number => {
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    return a.createdAt.localeCompare(b.createdAt);
  };

  function toNode(doc: DocumentEntity): DocTreeNode {
    const rawChildren = childrenMap.get(doc.id) ?? [];
    rawChildren.sort(sortDocs);
    return {
      doc,
      children: rawChildren.map(toNode),
    };
  }

  rootDocs.sort(sortDocs);
  return rootDocs.map(toNode);
}

/**
 * Checks whether `targetId` is `sourceId` itself or any descendant of `sourceId`.
 * Used for drag-and-drop cycle detection in UI.
 */
export function isDescendantDoc(
  sourceId: string,
  targetId: string,
  documents: readonly DocumentEntity[],
): boolean {
  if (sourceId === targetId) {
    return true;
  }

  const docMap = new Map<string, DocumentEntity>();
  for (const doc of documents) {
    docMap.set(doc.id, doc);
  }

  let currentId: string | null | undefined = targetId;
  const visited = new Set<string>();

  while (currentId) {
    if (visited.has(currentId)) {
      break; // prevent infinite loops on existing cycles
    }
    visited.add(currentId);

    const doc = docMap.get(currentId);
    if (!doc) {
      break;
    }

    if (doc.parentDocId === sourceId) {
      return true;
    }
    currentId = doc.parentDocId;
  }

  return false;
}

/**
 * Returns the breadcrumb chain of documents from root down to `docId`.
 */
export function getDocBreadcrumbs(
  docId: string,
  documents: readonly DocumentEntity[],
): DocumentEntity[] {
  const docMap = new Map<string, DocumentEntity>();
  for (const doc of documents) {
    docMap.set(doc.id, doc);
  }

  const chain: DocumentEntity[] = [];
  let current: DocumentEntity | undefined = docMap.get(docId);
  const visited = new Set<string>();

  while (current) {
    if (visited.has(current.id)) {
      break;
    }
    visited.add(current.id);
    chain.unshift(current);
    current = current.parentDocId ? docMap.get(current.parentDocId) : undefined;
  }

  return chain;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Recursively traverses BlockNote JSON content and extracts all mentioned entity IDs.
 */
export function extractMentionedEntityIds(contentJson: unknown): string[] {
  const ids = new Set<string>();

  function walk(node: unknown): void {
    if (!node || typeof node !== "object") {
      return;
    }

    if (Array.isArray(node)) {
      for (const item of node) {
        walk(item);
      }
      return;
    }

    const obj = node as Record<string, unknown>;

    // Check props.entityId or props.id or entityId
    if (
      obj.type === "entityMention" ||
      obj.type === "mention" ||
      obj.type === "entity_mention"
    ) {
      const props =
        obj.props && typeof obj.props === "object"
          ? (obj.props as Record<string, unknown>)
          : undefined;
      const entityId = props?.entityId ?? props?.id ?? obj.entityId ?? obj.id;
      if (typeof entityId === "string" && UUID_REGEX.test(entityId)) {
        ids.add(entityId);
      }
    }

    for (const value of Object.values(obj)) {
      walk(value);
    }
  }

  walk(contentJson);
  return Array.from(ids);
}

/**
 * Calculates midpoint sort order for insertion at targetIndex among sorted siblings.
 * - If siblings is empty: returns 1000.
 * - If inserted at start (targetIndex <= 0): returns first.sortOrder - 1000.
 * - If inserted at end (targetIndex >= siblings.length): returns last.sortOrder + 1000.
 * - If inserted in middle: returns (prev.sortOrder + next.sortOrder) / 2.
 */
export function calculateMidpointSortOrder(
  siblings: readonly { sortOrder: number }[],
  targetIndex: number,
): number {
  if (siblings.length === 0) {
    return 1000;
  }
  if (targetIndex <= 0) {
    return (siblings[0]?.sortOrder ?? 1000) - 1000;
  }
  if (targetIndex >= siblings.length) {
    return (siblings[siblings.length - 1]?.sortOrder ?? 1000) + 1000;
  }
  const prevSort = siblings[targetIndex - 1]?.sortOrder ?? 0;
  const nextSort = siblings[targetIndex]?.sortOrder ?? prevSort + 1000;
  return (prevSort + nextSort) / 2;
}

/**
 * Calculates the sort order when moving a document to a target parent at a given target index.
 */
export function calculateDocDropSortOrder(
  documents: readonly DocumentEntity[],
  movingDocId: string,
  targetParentId: string | null,
  targetIndex: number,
): number {
  const siblings = documents
    .filter(
      (d) =>
        (d.parentDocId ?? null) === (targetParentId ?? null) &&
        d.id !== movingDocId,
    )
    .sort((a, b) => a.sortOrder - b.sortOrder);
  return calculateMidpointSortOrder(siblings, targetIndex);
}
