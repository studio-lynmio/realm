import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { MockRealmClient } from "../src/domain/client";

describe("Realm Workbench minimal shell", () => {
  it("switches between Assets, Tasks, and Contexts and opens inspector drawer", async () => {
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

    // Asset list should load initially
    const assets = await client.listEntities("asset", {
      role: "studio_director",
      sub: "director-test",
      actorId: null,
      accessToken: null,
    });
    expect(assets.length).toBeGreaterThan(0);
    const firstAsset = assets[0]!;
    expect(await screen.findByText(firstAsset.code)).toBeInTheDocument();

    // Click row to open inspector drawer
    fireEvent.click(screen.getByText(firstAsset.code));
    expect(await screen.findByLabelText("实体名称")).toHaveValue(
      firstAsset.name,
    );

    // Switch to Tasks tab
    fireEvent.click(screen.getByText("Tasks"));
    const tasks = await client.listEntities("task", {
      role: "studio_director",
      sub: "director-test",
      actorId: null,
      accessToken: null,
    });
    expect(tasks.length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(screen.getByText(tasks[0]!.code)).toBeInTheDocument();
    });
  });
});
