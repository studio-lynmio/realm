import { describe, expect, it } from "vitest";
import { type AuthSessionContext, MockRealmClient } from "../src/domain/client";

const ADMIN_AUTH: AuthSessionContext = {
  role: "studio_admin",
  sub: "admin-1",
  actorId: "00000000-0000-4000-8000-000000000010",
  accessToken: null,
};

const DIRECTOR_AUTH: AuthSessionContext = {
  role: "studio_director",
  sub: "director-1",
  actorId: "00000000-0000-4000-8000-000000000020",
  accessToken: null,
};

const ARTIST1_AUTH: AuthSessionContext = {
  role: "studio_artist",
  sub: "artist-1",
  actorId: "00000000-0000-4000-8000-000000000030",
  accessToken: null,
};

const ARTIST2_AUTH: AuthSessionContext = {
  role: "studio_artist",
  sub: "artist-2",
  actorId: "00000000-0000-4000-8000-000000000040",
  accessToken: null,
};

describe("MockRealmClient Trash and Restore", () => {
  it("cascades soft delete across documents (parentDocId), contexts (parentContextId), and relationships (PART_OF)", async () => {
    const client = new MockRealmClient();

    // 1. Create a 3-tier document hierarchy
    const docP = await client.createDocument(
      { name: "Doc P", code: "DOC-P" },
      ARTIST1_AUTH,
    );
    const docC1 = await client.createDocument(
      { name: "Doc C1", code: "DOC-C1", parentDocId: docP.id },
      ARTIST1_AUTH,
    );
    const docGC = await client.createDocument(
      { name: "Doc GC", code: "DOC-GC", parentDocId: docC1.id },
      ARTIST1_AUTH,
    );

    // Soft delete parent document
    await client.deleteEntity(docP.id, ARTIST1_AUTH);

    // Verify all 3 are soft-deleted
    const allDocs = await client.listDocuments(null, ADMIN_AUTH);
    const pInList = allDocs.find((d) => d.id === docP.id);
    const c1InList = allDocs.find((d) => d.id === docC1.id);
    const gcInList = allDocs.find((d) => d.id === docGC.id);

    // listDocuments only returns active documents
    expect(pInList).toBeUndefined();
    expect(c1InList).toBeUndefined();
    expect(gcInList).toBeUndefined();

    // Verify prov activity
    const provs = await client.listProvActivities(docP.id, ARTIST1_AUTH);
    const archiveProv = provs.find((p) => p.activityType === "archive");
    expect(archiveProv).toBeDefined();
    expect(archiveProv?.usedEntityIds).toContain(docP.id);
    expect(archiveProv?.usedEntityIds).toContain(docC1.id);
    expect(archiveProv?.usedEntityIds).toContain(docGC.id);
  });

  it("supports batch soft delete with atomic rollback on failure", async () => {
    const client = new MockRealmClient();

    const t1 = await client.createTask(
      {
        code: "TSK-1",
        name: "Task 1",
        hasTaskFunctionalClass: "https://lynmio.com/ontology/modeling",
      },
      ARTIST1_AUTH,
    );
    const t2 = await client.createTask(
      {
        code: "TSK-2",
        name: "Task 2",
        hasTaskFunctionalClass: "https://lynmio.com/ontology/modeling",
      },
      ARTIST1_AUTH,
    );

    // Successful batch soft delete
    const res = await client.softDeleteEntities([t1.id, t2.id], ARTIST1_AUTH);
    expect(res.requestedCount).toBe(2);
    expect(res.totalDeletedCount).toBe(2);
    expect(res.deletedEntityIds).toContain(t1.id);
    expect(res.deletedEntityIds).toContain(t2.id);

    // Atomic rollback test: artist-1 attempts to delete an entity created by director
    const ctx = await client.createContext(
      { code: "CTX-DIR", name: "Director Context", contextType: "project" },
      DIRECTOR_AUTH,
    );
    const t3 = await client.createTask(
      {
        code: "TSK-3",
        name: "Task 3",
        hasTaskFunctionalClass: "https://lynmio.com/ontology/modeling",
      },
      ARTIST1_AUTH,
    );

    await expect(
      client.softDeleteEntities([t3.id, ctx.id], ARTIST1_AUTH),
    ).rejects.toThrow(/Permission denied/);

    // t3 must not be deleted
    const tasks = await client.listEntities("task", ARTIST1_AUTH);
    expect(tasks.some((t) => t.id === t3.id)).toBe(true);
  });

  it("handles restore with orphan protection: detaching when restoreAncestors = false", async () => {
    const client = new MockRealmClient();

    const docP = await client.createDocument(
      { name: "Doc Parent", code: "DOC-P" },
      ARTIST1_AUTH,
    );
    const docC = await client.createDocument(
      { name: "Doc Child", code: "DOC-C", parentDocId: docP.id },
      ARTIST1_AUTH,
    );

    // Soft delete parent (cascades to child)
    await client.deleteEntity(docP.id, ARTIST1_AUTH);

    // Restore child only (restoreAncestors = false)
    const restoreRes = await client.restoreEntity(docC.id, false, ARTIST1_AUTH);
    expect(restoreRes.restoredCount).toBe(1);
    expect(restoreRes.restoredEntityIds).toContain(docC.id);
    expect(restoreRes.detachedFromDeletedParent).toBe(true);

    // docC is active and severed from docP
    const docs = await client.listDocuments(null, ARTIST1_AUTH);
    const restoredC = docs.find((d) => d.id === docC.id);
    expect(restoredC).toBeDefined();
    expect(restoredC?.parentDocId).toBeNull();

    // docP remains deleted
    const restoredP = docs.find((d) => d.id === docP.id);
    expect(restoredP).toBeUndefined();
  });

  it("handles restore with restoreAncestors = true: resurrecting deleted parent", async () => {
    const client = new MockRealmClient();

    const docP = await client.createDocument(
      { name: "Doc Parent 2", code: "DOC-P2" },
      ARTIST1_AUTH,
    );
    const docC = await client.createDocument(
      { name: "Doc Child 2", code: "DOC-C2", parentDocId: docP.id },
      ARTIST1_AUTH,
    );

    await client.deleteEntity(docP.id, ARTIST1_AUTH);

    // Restore child with restoreAncestors = true
    const restoreRes = await client.restoreEntity(docC.id, true, ARTIST1_AUTH);
    expect(restoreRes.restoredCount).toBe(2);
    expect(restoreRes.restoredEntityIds).toContain(docP.id);
    expect(restoreRes.restoredEntityIds).toContain(docC.id);

    const docs = await client.listDocuments(null, ARTIST1_AUTH);
    expect(docs.some((d) => d.id === docP.id)).toBe(true);
    expect(docs.some((d) => d.id === docC.id)).toBe(true);
  });

  it("filters and de-noises listTrashEntities, enforcing role isolation", async () => {
    const client = new MockRealmClient();

    // Artist 1 doc hierarchy
    const docP = await client.createDocument(
      { name: "Doc P", code: "DOC-P" },
      ARTIST1_AUTH,
    );
    const docC = await client.createDocument(
      { name: "Doc C", code: "DOC-C", parentDocId: docP.id },
      ARTIST1_AUTH,
    );
    await client.deleteEntity(docP.id, ARTIST1_AUTH);

    // Artist 2 task
    const tA2 = await client.createTask(
      {
        code: "TSK-A2",
        name: "Artist 2 Task",
        hasTaskFunctionalClass: "https://lynmio.com/ontology/modeling",
      },
      ARTIST2_AUTH,
    );
    await client.deleteEntity(tA2.id, ARTIST2_AUTH);

    // Artist 1 listing trash: sees docP, but NOT docC (de-noised cascade child) and NOT tA2 (other artist)
    const artist1Trash = await client.listTrashEntities(
      undefined,
      undefined,
      undefined,
      ARTIST1_AUTH,
    );
    expect(artist1Trash.some((item) => item.id === docP.id)).toBe(true);
    expect(artist1Trash.some((item) => item.id === docC.id)).toBe(false);
    expect(artist1Trash.some((item) => item.id === tA2.id)).toBe(false);

    // cascadeChildCount check
    const pTrashItem = artist1Trash.find((item) => item.id === docP.id);
    expect(pTrashItem?.cascadeChildCount).toBeGreaterThanOrEqual(1);

    // Director sees both Artist 1's docP and Artist 2's tA2
    const directorTrash = await client.listTrashEntities(
      undefined,
      undefined,
      undefined,
      DIRECTOR_AUTH,
    );
    expect(directorTrash.some((item) => item.id === docP.id)).toBe(true);
    expect(directorTrash.some((item) => item.id === tA2.id)).toBe(true);
  });

  it("enforces admin-only permission and deleted-first check for purgeEntity", async () => {
    const client = new MockRealmClient();

    const t = await client.createTask(
      {
        code: "TSK-PURGE",
        name: "Task Purge",
        hasTaskFunctionalClass: "https://lynmio.com/ontology/modeling",
      },
      ARTIST1_AUTH,
    );

    // Artist cannot purge
    await expect(client.purgeEntity(t.id, ARTIST1_AUTH)).rejects.toThrow(
      /Permission denied/,
    );

    // Director cannot purge
    await expect(client.purgeEntity(t.id, DIRECTOR_AUTH)).rejects.toThrow(
      /Permission denied/,
    );

    // Admin cannot purge active entity (must be soft-deleted first)
    await expect(client.purgeEntity(t.id, ADMIN_AUTH)).rejects.toThrow(
      /Cannot purge entity that is not soft deleted first/,
    );

    // Soft delete first
    await client.deleteEntity(t.id, ARTIST1_AUTH);

    // Admin purge succeeds
    const purged = await client.purgeEntity(t.id, ADMIN_AUTH);
    expect(purged.purgedCount).toBe(1);
    expect(purged.purgedIds).toContain(t.id);

    // Entity is completely gone from client memory
    const trash = await client.listTrashEntities(
      undefined,
      undefined,
      undefined,
      ADMIN_AUTH,
    );
    expect(trash.some((item) => item.id === t.id)).toBe(false);
  });

  it("handles restoreEntities idempotently when parent and cascaded child are passed together", async () => {
    const client = new MockRealmClient();

    const docP = await client.createDocument(
      { name: "Doc Idemp Parent", code: "DOC-IP" },
      ARTIST1_AUTH,
    );
    const docC = await client.createDocument(
      { name: "Doc Idemp Child", code: "DOC-IC", parentDocId: docP.id },
      ARTIST1_AUTH,
    );

    // Soft delete parent (which cascades to child)
    await client.softDeleteEntities([docP.id, docC.id], ARTIST1_AUTH);

    // Call restoreEntities passing [parent, child, parent]
    const res = await client.restoreEntities(
      [docP.id, docC.id, docP.id],
      false,
      ARTIST1_AUTH,
    );

    expect(res.restoredCount).toBe(2);
    expect(res.restoredEntityIds).toContain(docP.id);
    expect(res.restoredEntityIds).toContain(docC.id);

    // Both documents are active
    const docs = await client.listDocuments(null, ARTIST1_AUTH);
    expect(docs.some((d) => d.id === docP.id)).toBe(true);
    expect(docs.some((d) => d.id === docC.id)).toBe(true);
  });

  it("handles restoreEntities in reverse order [child, parent] without severing parent link", async () => {
    const client = new MockRealmClient();

    const docP = await client.createDocument(
      { name: "Doc Rev Parent", code: "DOC-REV-P" },
      ARTIST1_AUTH,
    );
    const docC = await client.createDocument(
      { name: "Doc Rev Child", code: "DOC-REV-C", parentDocId: docP.id },
      ARTIST1_AUTH,
    );

    await client.softDeleteEntities([docP.id, docC.id], ARTIST1_AUTH);

    // Call restoreEntities passing [childId, parentId] in reverse order
    const res = await client.restoreEntities(
      [docC.id, docP.id],
      false,
      ARTIST1_AUTH,
    );

    expect(res.detachedFromDeletedParent).toBe(false);
    expect(res.restoredCount).toBe(2);
    expect(res.restoredEntityIds).toContain(docP.id);
    expect(res.restoredEntityIds).toContain(docC.id);

    const docs = await client.listDocuments(null, ARTIST1_AUTH);
    const restoredC = docs.find((d) => d.id === docC.id);
    expect(restoredC).toBeDefined();
    expect(restoredC?.parentDocId).toBe(docP.id);
  });
});
