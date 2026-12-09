import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { App as AntdApp } from "antd";
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import type { AuthSessionContext, RealmDataClient } from "../src/domain/client";
import type { TrashEntityItem } from "../src/domain/types";
import { TrashView } from "../src/features/trash/TrashView";
import { UndoProvider } from "../src/features/undo/UndoContext";

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AntdApp>
        <UndoProvider>{ui}</UndoProvider>
      </AntdApp>
    </QueryClientProvider>,
  );
}

const mockTrashItems: TrashEntityItem[] = [
  {
    id: "task-1",
    entityKind: "task",
    code: "TSK-001",
    name: "Model high poly mech",
    status: "inbox",
    createdBy: "artist-1",
    deletedAt: "2026-03-01T12:00:00Z",
    deletedBy: "director-1",
    cascadeChildCount: 0,
  },
  {
    id: "context-1",
    entityKind: "context",
    code: "CTX-001",
    name: "Environment Props",
    status: "active",
    createdBy: "admin-1",
    deletedAt: "2026-03-02T10:00:00Z",
    deletedBy: null,
    cascadeChildCount: 3,
  },
  {
    id: "asset-1",
    entityKind: "asset",
    code: "AST-001",
    name: "Hero Mech Texture",
    status: "draft",
    createdBy: "artist-2",
    deletedAt: "2026-03-03T08:00:00Z",
    deletedBy: "artist-2",
    cascadeChildCount: 0,
  },
  {
    id: "doc-1",
    entityKind: "document",
    code: "DOC-001",
    name: "Design Spec Document",
    status: "published",
    createdBy: "director-1",
    deletedAt: "2026-03-04T15:00:00Z",
    deletedBy: "director-1",
    cascadeChildCount: 1,
  },
];

function createMockClient(): RealmDataClient {
  return {
    restoreEntity: vi.fn().mockResolvedValue({
      restoredIds: ["task-1"],
      restoredCount: 1,
      detachedFromDeletedParent: false,
    }),
    restoreEntities: vi.fn().mockResolvedValue({
      restoredIds: ["task-1", "asset-1"],
      restoredCount: 2,
      detachedFromDeletedParent: true,
    }),
    purgeEntity: vi.fn().mockResolvedValue(true),
    listTrashEntities: vi.fn().mockResolvedValue(mockTrashItems),
  } as unknown as RealmDataClient;
}

const adminAuth: AuthSessionContext = {
  role: "studio_admin",
  sub: "admin-1",
  actorId: "00000000-0000-4000-8000-000000000010",
  accessToken: null,
};

const artistAuth: AuthSessionContext = {
  role: "studio_artist",
  sub: "artist-1",
  actorId: "00000000-0000-4000-8000-000000000030",
  accessToken: null,
};

const directorAuth: AuthSessionContext = {
  role: "studio_director",
  sub: "director-1",
  actorId: "00000000-0000-4000-8000-000000000020",
  accessToken: null,
};

const anonAuth: AuthSessionContext = {
  role: "studio_anon",
  sub: "anon",
  actorId: null,
  accessToken: null,
};

describe("TrashView (Recycle Bin)", () => {
  it("renders trash items with kind icons, codes, names, deletedBy fallback and cascade tags", () => {
    const client = createMockClient();
    renderWithProviders(
      <TrashView
        items={mockTrashItems}
        isLoading={false}
        auth={adminAuth}
        client={client}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText("Trash")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Items in Trash are retained for 30 days before permanent cleanup.",
      ),
    ).toBeInTheDocument();

    const taskRow = screen.getByTestId("trash-item-task-1");
    expect(within(taskRow).getByText("TSK-001")).toBeInTheDocument();
    expect(
      within(taskRow).getByText("Model high poly mech"),
    ).toBeInTheDocument();
    expect(within(taskRow).getByText("director-1")).toBeInTheDocument();

    // Context item has deletedBy = null, should fallback to "Unknown"
    const ctxRow = screen.getByTestId("trash-item-context-1");
    expect(within(ctxRow).getByText("CTX-001")).toBeInTheDocument();
    expect(within(ctxRow).getByText("Environment Props")).toBeInTheDocument();
    expect(within(ctxRow).getByText("Unknown")).toBeInTheDocument();

    // Context item has cascadeChildCount = 3
    expect(within(ctxRow).getByText("+3 nested")).toBeInTheDocument();
    // Document item has cascadeChildCount = 1
    const docRow = screen.getByTestId("trash-item-doc-1");
    expect(within(docRow).getByText("+1 nested")).toBeInTheDocument();
  });

  it("filters items by kind segment tabs and search input", () => {
    const client = createMockClient();
    renderWithProviders(
      <TrashView
        items={mockTrashItems}
        isLoading={false}
        auth={adminAuth}
        client={client}
        onBack={vi.fn()}
      />,
    );

    // Initial count checks on segmented buttons
    expect(screen.getByText("All (4)")).toBeInTheDocument();
    expect(screen.getByText("Tasks (1)")).toBeInTheDocument();
    expect(screen.getByText("Assets (1)")).toBeInTheDocument();
    expect(screen.getByText("Contexts (1)")).toBeInTheDocument();
    expect(screen.getByText("Documents (1)")).toBeInTheDocument();

    // Filter by Tasks
    fireEvent.click(screen.getByText("Tasks (1)"));
    expect(screen.getByText("TSK-001")).toBeInTheDocument();
    expect(screen.queryByText("CTX-001")).not.toBeInTheDocument();
    expect(screen.queryByText("AST-001")).not.toBeInTheDocument();
    expect(screen.queryByText("DOC-001")).not.toBeInTheDocument();

    // Filter by Assets
    fireEvent.click(screen.getByText("Assets (1)"));
    expect(screen.queryByText("TSK-001")).not.toBeInTheDocument();
    expect(screen.getByText("AST-001")).toBeInTheDocument();

    // Back to All
    fireEvent.click(screen.getByText("All (4)"));
    expect(screen.getByText("TSK-001")).toBeInTheDocument();

    // Search by code
    const searchInput = screen.getByPlaceholderText(
      "Search by code or name...",
    );
    fireEvent.change(searchInput, { target: { value: "CTX" } });
    expect(screen.queryByText("TSK-001")).not.toBeInTheDocument();
    expect(screen.getByText("CTX-001")).toBeInTheDocument();

    // Search by name (case-insensitive)
    fireEvent.change(searchInput, { target: { value: "spec document" } });
    expect(screen.queryByText("CTX-001")).not.toBeInTheDocument();
    expect(screen.getByText("DOC-001")).toBeInTheDocument();
  });

  it("calls client.restoreEntity and displays success toast when clicking single Restore", async () => {
    const client = createMockClient();
    renderWithProviders(
      <TrashView
        items={mockTrashItems}
        isLoading={false}
        auth={artistAuth}
        client={client}
        onBack={vi.fn()}
      />,
    );

    const taskRow = screen.getByTestId("trash-item-task-1");
    const restoreBtn = taskRow.querySelector(
      'button[title="Restore item"]',
    ) as HTMLElement;
    expect(restoreBtn).toBeInTheDocument();

    fireEvent.click(restoreBtn);

    await waitFor(() => {
      expect(client.restoreEntity).toHaveBeenCalledWith(
        "task-1",
        false,
        artistAuth,
      );
    });
  });

  it("handles multi-selection and calls client.restoreEntities in bulk", async () => {
    const client = createMockClient();
    renderWithProviders(
      <TrashView
        items={mockTrashItems}
        isLoading={false}
        auth={artistAuth}
        client={client}
        onBack={vi.fn()}
      />,
    );

    // Select row 1 and row 3
    const check1 = screen.getByLabelText("Select TSK-001");
    const check3 = screen.getByLabelText("Select AST-001");
    fireEvent.click(check1);
    fireEvent.click(check3);

    // Bulk action bar should appear
    expect(screen.getByTestId("trash-bulk-bar")).toBeInTheDocument();
    expect(screen.getByText("2 selected")).toBeInTheDocument();

    const restoreSelectedBtn = screen.getByRole("button", {
      name: /restore selected/i,
    });
    fireEvent.click(restoreSelectedBtn);

    await waitFor(() => {
      expect(client.restoreEntities).toHaveBeenCalledWith(
        expect.arrayContaining(["task-1", "asset-1"]),
        false,
        artistAuth,
      );
    });
  });

  it("completely hides Delete permanently for studio_artist and studio_director", () => {
    const client = createMockClient();
    const { unmount } = renderWithProviders(
      <TrashView
        items={mockTrashItems}
        isLoading={false}
        auth={artistAuth}
        client={client}
        onBack={vi.fn()}
      />,
    );

    // studio_artist should have no delete buttons
    expect(screen.queryByTitle("Permanently delete item")).toBeNull();
    expect(screen.queryByText("Delete")).toBeNull();

    unmount();

    // studio_director should also have no delete buttons
    renderWithProviders(
      <TrashView
        items={mockTrashItems}
        isLoading={false}
        auth={directorAuth}
        client={client}
        onBack={vi.fn()}
      />,
    );

    expect(screen.queryByTitle("Permanently delete item")).toBeNull();
    expect(screen.queryByText("Delete")).toBeNull();
  });

  it("renders Delete button for studio_admin and calls client.purgeEntity on confirmation", async () => {
    const client = createMockClient();
    renderWithProviders(
      <TrashView
        items={mockTrashItems}
        isLoading={false}
        auth={adminAuth}
        client={client}
        onBack={vi.fn()}
      />,
    );

    const contextRow = screen.getByTestId("trash-item-context-1");
    const deleteBtn = contextRow.querySelector(
      'button[title="Permanently delete item"]',
    ) as HTMLElement;
    expect(deleteBtn).toBeInTheDocument();

    fireEvent.click(deleteBtn);

    // Confirmation modal should open
    const confirmBtn = await screen.findByRole("button", {
      name: "Delete permanently",
    });
    expect(confirmBtn).toBeInTheDocument();

    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(client.purgeEntity).toHaveBeenCalledWith("context-1", adminAuth);
    });
  });

  it("renders permission restricted view for studio_anon", () => {
    const client = createMockClient();
    const onBack = vi.fn();
    renderWithProviders(
      <TrashView
        items={mockTrashItems}
        isLoading={false}
        auth={anonAuth}
        client={client}
        onBack={onBack}
      />,
    );

    expect(screen.getByText("Trash is restricted")).toBeInTheDocument();
    expect(
      screen.getByText(/You do not have permission to view Trash/i),
    ).toBeInTheDocument();

    const backBtn = screen.getByRole("button", { name: /back to workbench/i });
    fireEvent.click(backBtn);
    expect(onBack).toHaveBeenCalledTimes(1);

    // Does not render any trash rows
    expect(screen.queryByText("TSK-001")).toBeNull();
  });
});
