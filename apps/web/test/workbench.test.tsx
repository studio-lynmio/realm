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
      await screen.findByRole("button", { name: "Collapse sidebar" }),
    ).toBeInTheDocument();
    expect(await screen.findByTestId("svar-grid-view")).toBeInTheDocument();

    // Switch to Tasks via sidebar and switch to Outliner
    fireEvent.click(screen.getByRole("button", { name: "Tasks" }));
    fireEvent.click(screen.getByText("Outliner"));
    expect(
      await screen.findByTestId("task-outliner-table"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Group by")).toBeInTheDocument();
    expect(screen.getByLabelText("Subtasks display")).toBeInTheDocument();
    expect(screen.getByLabelText("Task visibility")).toBeInTheDocument();
    expect(screen.getByText("Remaining")).toBeInTheDocument();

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
      expect(screen.getByText(firstTask.name)).toBeInTheDocument();
      expect(window.location.search).toContain("kind=task");
      expect(window.location.search).toContain("view=outliner");
    });

    // Switch to Kanban view on Tasks tab
    fireEvent.click(screen.getByText("Kanban"));
    expect(await screen.findByTestId("svar-kanban-view")).toBeInTheDocument();

    // Open Create modal
    fireEvent.click(screen.getByRole("button", { name: "Add Task" }));
    expect(await screen.findByText("New Task")).toBeInTheDocument();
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
    expect(await screen.findByLabelText("Entity name")).toHaveValue(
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

    expect(await screen.findByLabelText("Entity name")).toHaveValue(
      firstAsset.name,
    );
    expect(screen.getByTestId("entity-activity-rail")).toBeInTheDocument();
    expect(screen.getByText("Activity")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Show Relationships"));
    expect(
      await screen.findByTestId("entity-relationships-rail"),
    ).toBeInTheDocument();

    // Toggle Modal -> Drawer
    fireEvent.click(screen.getByLabelText("Switch to Drawer"));
    expect(await screen.findByLabelText("Switch to Modal")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Change status"));
    const menuItems = await screen.findAllByRole("menuitem");
    const firstTransitionItem = menuItems[0];
    expect(firstTransitionItem).toBeDefined();
    if (!firstTransitionItem) {
      throw new Error("Expected at least one status transition menu item");
    }
    fireEvent.click(firstTransitionItem);

    expect(
      await screen.findByText("Permission denied: mocked rollback"),
    ).toBeInTheDocument();
  });

  it("opens ClickUp-style context menu on task row right-click, copies Markdown link, and supports Open to the side", async () => {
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

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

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
    expect(screen.getByText("Copy Markdown link")).toBeInTheDocument();
    expect(screen.getByText("Copy ID")).toBeInTheDocument();
    expect(screen.getByText("New tab")).toBeInTheDocument();
    expect(screen.getByText("Rename")).toBeInTheDocument();
    expect(screen.getByText("Add subtask")).toBeInTheDocument();
    expect(screen.getByText("Zoom into task")).toBeInTheDocument();
    expect(screen.getByText("Open to the side")).toBeInTheDocument();
    expect(screen.getByText("Archive")).toBeInTheDocument();
    expect(screen.getByText("Delete")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Copy Markdown link"));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining(`[${firstTask.name}](`),
    );

    fireEvent.contextMenu(row);
    fireEvent.click(await screen.findByText("Open to the side"));

    expect(await screen.findByLabelText("Switch to Modal")).toBeInTheDocument();
    expect(await screen.findByLabelText("Entity name")).toHaveValue(
      firstTask.name,
    );
  });

  it("opens detail when clicking name cell blank space and toggles bulk action bar via gutter checkbox", async () => {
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

    // Selecting checkbox shows floating bulk action bar without opening detail
    const checkbox = await screen.findByRole("checkbox", {
      name: `Select ${firstTask.code}`,
    });
    fireEvent.click(checkbox);
    expect(await screen.findByTestId("bulk-action-bar")).toBeInTheDocument();
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    expect(screen.queryByTestId("entity-detail-modal")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByTestId("bulk-action-bar")).toBeNull();

    // Clicking blank space in the Task cell opens detail modal
    const blankAreaBtn = screen.getByLabelText(`Open ${firstTask.code} detail`);
    fireEvent.click(blankAreaBtn);

    expect(
      await screen.findByTestId("entity-detail-modal"),
    ).toBeInTheDocument();
    expect(await screen.findByLabelText("Entity name")).toHaveValue(
      firstTask.name,
    );
  });

  it("switches to Calendar view on Tasks tab and renders svar-calendar-view", async () => {
    const client = new MockRealmClient();
    window.history.replaceState(null, "", "/?kind=task&view=outliner");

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

    fireEvent.click(screen.getByText("Calendar"));

    expect(await screen.findByTestId("svar-calendar-view")).toBeInTheDocument();
    expect(screen.getByText("Schedule & Time Off")).toBeInTheDocument();
  });

  it("preserves global viewMode (Pages and Kanban) when switching contexts", async () => {
    const client = new MockRealmClient();
    window.history.replaceState(null, "", "/?domain=opm&kind=task&view=pages");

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

    // Initial state: view is pages
    await waitFor(() => {
      expect(window.location.search).toContain("view=pages");
    });

    // Switch context by clicking on a context in sidebar
    const contextNode = await screen.findByText("Neo-Kyoto 2099 短片");
    fireEvent.click(contextNode);

    // Context should update, but viewMode MUST remain "pages" (not reset to "outliner")
    await waitFor(() => {
      expect(window.location.search).toContain("context=");
      expect(window.location.search).toContain("view=pages");
    });

    // Now switch to Kanban view
    fireEvent.click(screen.getByText("Kanban"));
    await waitFor(() => {
      expect(window.location.search).toContain("view=kanban");
    });

    // Switch to another context
    const nextContextNode = await screen.findByText("SEQ-010 雨夜天台序幕");
    fireEvent.click(nextContextNode);

    // Context should update and viewMode MUST remain "kanban"
    await waitFor(() => {
      expect(window.location.search).toContain("context=");
      expect(window.location.search).toContain("view=kanban");
    });
  });
});
