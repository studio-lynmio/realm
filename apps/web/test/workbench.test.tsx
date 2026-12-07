import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { MockRealmClient } from "../src/domain/client";
import { EntityDetailView } from "../src/features/EntityDetailView";

describe("Realm Workbench ClickUp-style Outliner + Detail View", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    window.localStorage.clear();
  });

  it("switches to Tasks Outliner by default, supports Kanban/Create, and syncs URL params", async () => {
    const client = new MockRealmClient();
    render(
      <App
        client={client}
        auth={{
          role: "studio_director",
          sub: "director-test",
          actorId: null,
          accessToken: null,
        }}
      />,
    );

    expect(
      await screen.findByText("Studio Lynmio — Realm"),
    ).toBeInTheDocument();
    expect(await screen.findByTestId("svar-grid-view")).toBeInTheDocument();

    // Switch to Tasks tab -> defaults to Outliner
    fireEvent.click(screen.getByText("Tasks"));
    expect(
      await screen.findByTestId("task-outliner-table"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Group by")).toBeInTheDocument();
    expect(screen.getByLabelText("Show Closed")).toBeInTheDocument();

    const tasks = await client.listEntities("task", {
      role: "studio_director",
      sub: "director-test",
      actorId: null,
      accessToken: null,
    });
    const firstTask = tasks[0];
    expect(firstTask).toBeDefined();
    if (!firstTask) {
      throw new Error("Expected at least one fixture task");
    }
    await waitFor(() => {
      expect(screen.getByText(firstTask.code)).toBeInTheDocument();
      expect(window.location.search).toContain("kind=task");
      expect(window.location.search).toContain("view=outliner");
    });

    // Switch to Kanban view on Tasks tab
    fireEvent.click(screen.getByText("Kanban"));
    expect(await screen.findByTestId("svar-kanban-view")).toBeInTheDocument();

    // Open Create modal
    fireEvent.click(screen.getByRole("button", { name: /新\s*建/ }));
    expect(await screen.findByText("新建 Task")).toBeInTheDocument();
  });

  it("restores initial kind, view, focus, and detail modal from URL search params", async () => {
    const client = new MockRealmClient();
    const tasks = await client.listEntities("task", {
      role: "studio_director",
      sub: "director-test",
      actorId: null,
      accessToken: null,
    });
    const firstTask = tasks[0];
    expect(firstTask).toBeDefined();
    if (!firstTask) {
      throw new Error("Expected at least one fixture task");
    }

    window.history.replaceState(
      null,
      "",
      `/?kind=task&view=outliner&focus=${firstTask.id}&detail=${firstTask.id}`,
    );

    render(
      <App
        client={client}
        auth={{
          role: "studio_director",
          sub: "director-test",
          actorId: null,
          accessToken: null,
        }}
      />,
    );

    expect(
      await screen.findByTestId("task-outliner-table"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("All Tasks")).toBeInTheDocument();
    });
    expect(await screen.findByLabelText("实体名称")).toHaveValue(
      firstTask.name,
    );
  });

  it("toggles Modal/Drawer detail view and displays error alert on failed status transition", async () => {
    const client = new MockRealmClient();
    const auth = {
      role: "studio_director" as const,
      sub: "director-test",
      actorId: null,
      accessToken: null,
    };
    const assets = await client.listEntities("asset", auth);
    const firstAsset = assets[0];
    expect(firstAsset).toBeDefined();
    if (!firstAsset) {
      throw new Error("Expected at least one fixture asset");
    }

    vi.spyOn(client, "transitionEntityStatus").mockRejectedValueOnce(
      new Error("Permission denied: mocked rollback"),
    );

    const qc = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    render(
      <QueryClientProvider client={qc}>
        <EntityDetailView
          entity={firstAsset}
          client={client}
          auth={auth}
          onClose={() => {}}
          onUpdated={() => {}}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByLabelText("实体名称")).toHaveValue(
      firstAsset.name,
    );
    // Toggle Modal -> Drawer
    fireEvent.click(screen.getByText("Modal ⇄ Drawer"));
    expect(await screen.findByText("Drawer ⇄ Modal")).toBeInTheDocument();

    const transitionBtn = screen.getAllByRole("button", { name: /^→ / })[0];
    expect(transitionBtn).toBeDefined();
    if (!transitionBtn) {
      throw new Error("Expected at least one status transition button");
    }
    fireEvent.click(transitionBtn);

    expect(
      await screen.findByText("Permission denied: mocked rollback"),
    ).toBeInTheDocument();
  });

  it("opens ClickUp-style context menu on task row right-click and supports Open to the side (Drawer)", async () => {
    const client = new MockRealmClient();
    const auth = {
      role: "studio_director" as const,
      sub: "director-test",
      actorId: null,
      accessToken: null,
    };
    const tasks = await client.listEntities("task", auth);
    const firstTask = tasks[0];
    expect(firstTask).toBeDefined();
    if (!firstTask) {
      throw new Error("Expected at least one fixture task");
    }

    window.history.replaceState(null, "", "/?kind=task&view=outliner");

    render(<App client={client} auth={auth} />);

    expect(
      await screen.findByTestId("task-outliner-table"),
    ).toBeInTheDocument();
    const taskTitleBtn = await screen.findByText(firstTask.name);
    const row = taskTitleBtn.closest("tr");
    expect(row).not.toBeNull();
    if (!row) {
      throw new Error("Expected task row <tr>");
    }

    fireEvent.contextMenu(row);

    expect(await screen.findByText("Copy link")).toBeInTheDocument();
    expect(screen.getByText("Copy Code")).toBeInTheDocument();
    expect(screen.getByText("Open in new tab")).toBeInTheDocument();
    expect(screen.getByText("Rename")).toBeInTheDocument();
    expect(screen.getByText("Add subtask")).toBeInTheDocument();
    expect(screen.getByText("Zoom into task")).toBeInTheDocument();
    expect(screen.getByText("Open to the side (Drawer)")).toBeInTheDocument();
    expect(screen.getByText("Archive")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Open to the side (Drawer)"));

    expect(await screen.findByText("Drawer ⇄ Modal")).toBeInTheDocument();
    expect(await screen.findByLabelText("实体名称")).toHaveValue(
      firstTask.name,
    );
  });
});
