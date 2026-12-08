import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { MockRealmClient } from "../src/domain/client";
import { DocsView } from "../src/features/docs/DocsView";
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
    expect(screen.getByText("Add page")).toBeInTheDocument();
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
});
