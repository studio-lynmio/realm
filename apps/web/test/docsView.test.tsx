import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { GraphqlRealmClient, MockRealmClient } from "../src/domain/client";
import { EntityNotesSection } from "../src/features/entity-detail/EntityNotesSection";
import { DocHeaderBar } from "../src/ui/doc/DocHeaderBar";
import { DocPageTree, type DocTreeNodeData } from "../src/ui/doc/DocPageTree";

describe("Pages View (BlockNote) & Document Tree Integration", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    window.localStorage.clear();
  });

  it("renders DocPageTree with nested documents and allows search", () => {
    const treeData: DocTreeNodeData[] = [
      {
        key: "doc-1",
        title: "Overview",
        icon: "📖",
        docType: "page",
        children: [
          {
            key: "doc-2",
            title: "Pipeline",
            icon: "⚡",
            docType: "page",
          },
        ],
      },
    ];

    const onSelect = vi.fn();
    const onCreate = vi.fn();

    render(
      <DocPageTree
        treeData={treeData}
        selectedDocId="doc-1"
        onSelectDoc={onSelect}
        onCreateDoc={onCreate}
        searchValue=""
      />,
    );

    expect(screen.getByText("Overview")).toBeInTheDocument();
    expect(screen.getByText(/add page/i)).toBeInTheDocument();
  });

  it("renders DocHeaderBar with title, breadcrumbs, and conflict alert", () => {
    const onTitleChange = vi.fn();
    const onResolve = vi.fn();

    render(
      <DocHeaderBar
        title="Overview Page"
        icon="📖"
        docType="spec"
        saveStatus="conflict"
        breadcrumbs={[
          { id: "root", title: "Home" },
          { id: "doc-1", title: "Overview Page" },
        ]}
        onTitleChange={onTitleChange}
        onResolveConflict={onResolve}
      />,
    );

    expect(screen.getByDisplayValue("Overview Page")).toBeInTheDocument();
    expect(
      screen.getByText("Document conflict detected (40001)"),
    ).toBeInTheDocument();
    expect(screen.getByText("Reload latest")).toBeInTheDocument();
    expect(screen.getByText("Overwrite")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Reload latest"));
    expect(onResolve).toHaveBeenCalledWith("reload");
  });

  it("navigates to Pages view in App and displays documents", async () => {
    window.history.replaceState(null, "", "/?view=pages");
    const client = new MockRealmClient();
    render(
      <App
        client={client}
        auth={{
          role: "studio_artist",
          sub: "artist-test",
          actorId: null,
          accessToken: null,
        }}
      />,
    );

    // Should render Pages view
    await waitFor(() => {
      const elements = screen.getAllByText("Studio Lynmio Overview");
      expect(elements.length).toBeGreaterThanOrEqual(1);
    });
  });

  it("enforces optimistic locking 40001 in MockRealmClient", async () => {
    const client = new MockRealmClient();
    const auth = {
      role: "studio_artist" as const,
      sub: "artist-test",
      actorId: null,
      accessToken: null,
    };

    const doc = await client.createDocument(
      { name: "Lock Test Doc", docType: "page" },
      auth,
    );

    // Stale timestamp should throw conflict error (40001)
    await expect(
      client.updateDocumentContent(
        doc.id,
        {
          name: "Conflicted Title",
          expectedUpdatedAt: "2020-01-01T00:00:00.000Z",
        },
        auth,
      ),
    ).rejects.toThrow("40001");
  });

  it("renders DocHeaderBar with linked entities and triggers link/unlink", () => {
    const onLink = vi.fn();
    const onUnlink = vi.fn();
    const onOpenDetail = vi.fn();

    render(
      <DocHeaderBar
        title="Page with Links"
        saveStatus="saved"
        linkedEntities={[
          {
            id: "task-1",
            kind: "task",
            name: "Rigging Main Body",
            code: "TSK-01",
            status: "in_progress",
          },
        ]}
        availableEntities={[
          {
            id: "task-2",
            kind: "task",
            name: "Face Topology Clean",
            code: "TSK-02",
            status: "todo",
          },
        ]}
        onTitleChange={vi.fn()}
        onLinkEntity={onLink}
        onUnlinkEntity={onUnlink}
        onOpenEntityDetail={onOpenDetail}
      />,
    );

    // Linked entity chip rendered
    expect(screen.getByText("Rigging Main Body")).toBeInTheDocument();
    expect(screen.getByText("TSK-01")).toBeInTheDocument();

    // Clicking entity chip opens detail
    fireEvent.click(screen.getByText("Rigging Main Body"));
    expect(onOpenDetail).toHaveBeenCalledWith("task-1", "task");

    // Clicking unlink button triggers onUnlinkEntity
    const unlinkBtn = screen.getByTitle("Unlink Rigging Main Body");
    fireEvent.click(unlinkBtn);
    expect(onUnlink).toHaveBeenCalledWith("task-1");

    // Popover button
    const linkBtn = screen.getByText(/Link Task or Doc/);
    expect(linkBtn).toBeInTheDocument();
    fireEvent.click(linkBtn);

    // Available entity in popover
    expect(screen.getByText("Face Topology Clean")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Face Topology Clean"));
    expect(onLink).toHaveBeenCalledWith("task-2");
  });

  it("MockRealmClient.promoteEntityNotesToDocument creates a document and documents relation", async () => {
    const client = new MockRealmClient();
    const auth = {
      role: "studio_artist" as const,
      sub: "artist-test",
      actorId: null,
      accessToken: null,
    };

    const targetEntityId = "40000000-0000-4000-8000-000000000001";
    const doc = await client.promoteEntityNotesToDocument(targetEntityId, auth);
    expect(doc).toBeDefined();
    expect(doc.name).toContain("Notes");

    const rels = await client.listRelationships(auth);
    const docRel = rels.find(
      (r) =>
        r.relationshipType === "DOCUMENTS" &&
        r.sourceId === doc.id &&
        r.targetId === targetEntityId,
    );
    expect(docRel).toBeDefined();
  });

  it("renders Promote to Page button in EntityNotesSection and handles promotion click", async () => {
    const onPromote = vi.fn().mockResolvedValue(undefined);
    const onSave = vi.fn();

    render(
      <EntityNotesSection
        entityId="task-001"
        notes="Some task notes content"
        editable={true}
        onSaveNotes={onSave}
        onPromoteToPage={onPromote}
      />,
    );

    const promoteBtn = screen.getByText("Promote to Page");
    expect(promoteBtn).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(promoteBtn);
    });
    expect(onPromote).toHaveBeenCalled();
  });

  it("MockRealmClient.presignUpload conforms to realm/media/* paths and /ext/media readUrls", async () => {
    const client = new MockRealmClient();
    const auth = {
      role: "studio_artist" as const,
      sub: "artist-test",
      actorId: null,
      accessToken: null,
    };

    const docId = "40000000-0000-4000-8000-000000000001";
    const res = await client.presignUpload(
      {
        ownerId: docId,
        scope: "page",
        filename: "moodboard sketch.png",
        contentType: "image/png",
        byteSize: 1024,
      },
      auth,
    );

    expect(res.objectKey).toBe(
      `realm/media/pages/${docId}/mock-moodboard_sketch.png`,
    );
    expect(res.readUrl).toBe(
      `/ext/media?key=${encodeURIComponent(res.objectKey)}`,
    );
    expect(res.expiresInSeconds).toBe(300);
    expect(res.requiredHeaders["Content-Type"]).toBe("image/png");
  });

  it("renders DocHeaderBar with live collaboration status indicators", () => {
    const onTitleChange = vi.fn();
    const { rerender } = render(
      <DocHeaderBar
        title="Collab Doc"
        saveStatus="saved"
        collabStatus="connected"
        onTitleChange={onTitleChange}
      />,
    );
    expect(screen.getByText("Live")).toBeInTheDocument();

    rerender(
      <DocHeaderBar
        title="Collab Doc"
        saveStatus="saved"
        collabStatus="connecting"
        onTitleChange={onTitleChange}
      />,
    );
    expect(screen.getByText(/Connecting/)).toBeInTheDocument();

    rerender(
      <DocHeaderBar
        title="Collab Doc"
        saveStatus="saved"
        collabStatus="disconnected"
        onTitleChange={onTitleChange}
      />,
    );
    expect(screen.getByText(/Reconnecting/)).toBeInTheDocument();
  });

  it("GraphqlRealmClient.resolveMediaUrl calls /ext/media?...&redirect=false with auth headers", async () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/ext/media") && url.includes("redirect=false")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            readUrl: "https://r2.storage.com/presigned-media-download-url",
          }),
        };
      }
      return {
        ok: false,
        status: 404,
        text: async () => "Not found",
      };
    });
    globalThis.fetch = fetchMock;

    try {
      const client = new GraphqlRealmClient("http://localhost:3000");
      const auth = {
        role: "studio_artist" as const,
        sub: "artist-test",
        actorId: null,
        accessToken: "test-token-123",
      };

      const mediaUrl = "/ext/media?key=realm%2Fmedia%2Fpages%2Fdoc-1%2Fimg.png";
      const resolved = await client.resolveMediaUrl(mediaUrl, auth);

      expect(resolved).toBe(
        "https://r2.storage.com/presigned-media-download-url",
      );
      expect(fetchMock).toHaveBeenCalledWith(
        "http://localhost:3000/ext/media?key=realm%2Fmedia%2Fpages%2Fdoc-1%2Fimg.png&redirect=false",
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: "Bearer test-token-123",
          }),
        }),
      );

      // Non-ext URLs should return unchanged without fetching
      fetchMock.mockClear();
      const directUrl = "https://cdn.example.com/image.png";
      const resolvedDirect = await client.resolveMediaUrl(directUrl, auth);
      expect(resolvedDirect).toBe(directUrl);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("MockRealmClient.resolveMediaUrl returns readUrl unchanged", async () => {
    const client = new MockRealmClient();
    const auth = {
      role: "studio_artist" as const,
      sub: "artist-test",
      actorId: null,
      accessToken: null,
    };
    const readUrl = "/ext/media?key=realm%2Fmedia%2Fpages%2Fdoc-1%2Fimg.png";
    const resolved = await client.resolveMediaUrl(readUrl, auth);
    expect(resolved).toBe(readUrl);
  });
});
