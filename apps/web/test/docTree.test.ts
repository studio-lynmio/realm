import { describe, expect, it } from "vitest";
import {
  buildDocTree,
  extractMentionedEntityIds,
  getDocBreadcrumbs,
  isDescendantDoc,
} from "../src/domain/docTree";
import type { DocumentEntity } from "../src/domain/types";

function createMockDoc(
  id: string,
  name: string,
  parentDocId: string | null = null,
  sortOrder = 0,
  createdAt = "2026-12-01T00:00:00Z",
): DocumentEntity {
  return {
    id,
    entityKind: "document",
    code: `DOC-${id.slice(0, 4)}`,
    name,
    description: "",
    status: "active",
    customAttrs: {},
    createdBy: "test-user",
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
    docType: "page",
    parentDocId,
    sortOrder,
    contentJson: [],
    contentMd: "",
  };
}

describe("docTree", () => {
  const docRoot1 = createMockDoc("doc-1", "Root 1", null, 100);
  const docRoot2 = createMockDoc("doc-2", "Root 2", null, 200);
  const docChild1 = createMockDoc("doc-1-1", "Child 1.1", "doc-1", 10);
  const docChild2 = createMockDoc("doc-1-2", "Child 1.2", "doc-1", 20);
  const docSubChild = createMockDoc(
    "doc-1-1-1",
    "SubChild 1.1.1",
    "doc-1-1",
    5,
  );

  const allDocs = [docRoot2, docSubChild, docRoot1, docChild2, docChild1];

  describe("buildDocTree", () => {
    it("builds a hierarchical tree and sorts siblings by sortOrder", () => {
      const tree = buildDocTree(allDocs);
      expect(tree).toHaveLength(2);
      expect(tree[0]?.doc.id).toBe("doc-1");
      expect(tree[1]?.doc.id).toBe("doc-2");

      const root1Children = tree[0]?.children ?? [];
      expect(root1Children).toHaveLength(2);
      expect(root1Children[0]?.doc.id).toBe("doc-1-1");
      expect(root1Children[1]?.doc.id).toBe("doc-1-2");

      const subChildren = root1Children[0]?.children ?? [];
      expect(subChildren).toHaveLength(1);
      expect(subChildren[0]?.doc.id).toBe("doc-1-1-1");
    });

    it("places orphaned children at the root level", () => {
      const orphan = createMockDoc(
        "doc-orphan",
        "Orphan",
        "non-existent-parent",
        150,
      );
      const tree = buildDocTree([...allDocs, orphan]);
      expect(tree).toHaveLength(3);
      expect(tree.map((n) => n.doc.id)).toEqual([
        "doc-1",
        "doc-orphan",
        "doc-2",
      ]);
    });
  });

  describe("isDescendantDoc", () => {
    it("detects direct and indirect descendants", () => {
      expect(isDescendantDoc("doc-1", "doc-1-1", allDocs)).toBe(true);
      expect(isDescendantDoc("doc-1", "doc-1-1-1", allDocs)).toBe(true);
      expect(isDescendantDoc("doc-1-1", "doc-1-1-1", allDocs)).toBe(true);
    });

    it("treats self as descendant for cycle avoidance", () => {
      expect(isDescendantDoc("doc-1", "doc-1", allDocs)).toBe(true);
    });

    it("returns false for non-descendants or unrelated branches", () => {
      expect(isDescendantDoc("doc-1", "doc-2", allDocs)).toBe(false);
      expect(isDescendantDoc("doc-1-1", "doc-1-2", allDocs)).toBe(false);
      expect(isDescendantDoc("doc-1-1-1", "doc-1", allDocs)).toBe(false);
    });
  });

  describe("getDocBreadcrumbs", () => {
    it("builds root-to-leaf path", () => {
      const path = getDocBreadcrumbs("doc-1-1-1", allDocs);
      expect(path.map((d) => d.id)).toEqual(["doc-1", "doc-1-1", "doc-1-1-1"]);
    });

    it("returns single-element path for root doc", () => {
      const path = getDocBreadcrumbs("doc-2", allDocs);
      expect(path.map((d) => d.id)).toEqual(["doc-2"]);
    });
  });

  describe("extractMentionedEntityIds", () => {
    it("extracts UUIDs from entityMention blocks", () => {
      const content = [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Check out " },
            {
              type: "entityMention",
              props: {
                entityId: "11111111-1111-4111-8111-111111111101",
                label: "Task 1",
              },
            },
            { type: "text", text: " and " },
            {
              type: "mention",
              props: {
                id: "22222222-2222-4222-8222-222222222202",
              },
            },
          ],
        },
      ];

      const ids = extractMentionedEntityIds(content);
      expect(ids).toEqual([
        "11111111-1111-4111-8111-111111111101",
        "22222222-2222-4222-8222-222222222202",
      ]);
    });

    it("deduplicates repeated mentions", () => {
      const content = [
        {
          type: "entityMention",
          props: { entityId: "11111111-1111-4111-8111-111111111101" },
        },
        {
          type: "entityMention",
          props: { entityId: "11111111-1111-4111-8111-111111111101" },
        },
      ];
      expect(extractMentionedEntityIds(content)).toEqual([
        "11111111-1111-4111-8111-111111111101",
      ]);
    });

    it("ignores non-UUID strings", () => {
      const content = [
        {
          type: "entityMention",
          props: { entityId: "not-a-uuid" },
        },
      ];
      expect(extractMentionedEntityIds(content)).toEqual([]);
    });
  });
});
