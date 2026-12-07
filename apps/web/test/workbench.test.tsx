import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { MockRealmClient } from "../src/domain/client";
import { EntityInspectorDrawer } from "../src/features/EntityInspectorDrawer";

describe("Realm Workbench SVAR shell", () => {
  it("switches between Grid/Kanban views, entity tabs, and opens Create modal", async () => {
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

    // Switch to Tasks tab and verify Kanban renders seeded task cards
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
    });

    // Open Create modal
    fireEvent.click(screen.getByRole("button", { name: /新\s*建/ }));
    expect(await screen.findByText("新建 Task")).toBeInTheDocument();
  });

  it("opens EntityInspectorDrawer with editable fields and status transitions", async () => {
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

    render(
      <EntityInspectorDrawer
        entity={firstAsset}
        client={client}
        auth={auth}
        onClose={() => {}}
        onUpdated={() => {}}
      />,
    );

    expect(await screen.findByLabelText("实体名称")).toHaveValue(
      firstAsset.name,
    );
    expect(screen.getByText("保存基础字段")).toBeInTheDocument();
  });
});
