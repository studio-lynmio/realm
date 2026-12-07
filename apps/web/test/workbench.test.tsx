import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { MockRealmClient } from "../src/domain/client";
import { EntityInspectorDrawer } from "../src/features/EntityInspectorDrawer";

describe("Realm Workbench SVAR + TanStack Query shell", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("switches between Grid/Kanban views, syncs URL params, and opens Create modal", async () => {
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

    // Switch to Kanban view
    fireEvent.click(screen.getByText("Kanban"));
    expect(await screen.findByTestId("svar-kanban-view")).toBeInTheDocument();

    // Switch to Tasks tab and verify Kanban renders seeded task cards + URL synced
    fireEvent.click(screen.getByText("Tasks"));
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
      expect(screen.getByText(new RegExp(firstTask.code))).toBeInTheDocument();
      expect(window.location.search).toContain("kind=task");
      expect(window.location.search).toContain("view=kanban");
    });

    // Open Create modal
    fireEvent.click(screen.getByRole("button", { name: /新\s*建/ }));
    expect(await screen.findByText("新建 Task")).toBeInTheDocument();
  });

  it("restores initial kind and view from URL search params", async () => {
    window.history.replaceState(null, "", "/?kind=context&view=kanban");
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

    expect(await screen.findByTestId("svar-kanban-view")).toBeInTheDocument();
    const contexts = await client.listEntities("context", {
      role: "studio_director",
      sub: "director-test",
      actorId: null,
      accessToken: null,
    });
    const firstContext = contexts[0];
    expect(firstContext).toBeDefined();
    if (!firstContext) {
      throw new Error("Expected at least one fixture context");
    }
    await waitFor(() => {
      expect(
        screen.getByText(new RegExp(firstContext.code)),
      ).toBeInTheDocument();
    });
  });

  it("opens EntityInspectorDrawer and displays error alert on failed status transition", async () => {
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
        <EntityInspectorDrawer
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
});
