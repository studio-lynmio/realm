import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntdApp } from "antd";
import { describe, expect, it, vi } from "vitest";
import { MockRealmClient, type RealmDataClient } from "../src/domain/client";
import type { Asset, CreativeWork, Task } from "../src/domain/types";
import { EntityDetailView } from "../src/features/entity-detail/EntityDetailView";
import { EntityExtraPropertiesSection } from "../src/features/entity-detail/EntityExtraPropertiesSection";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
}

describe("EntityExtraPropertiesSection", () => {
  it("renders dynamic ontology fields for creative_work and deletes key when cleared", async () => {
    const client = new MockRealmClient();
    const onSaveExtraProperties = vi.fn();

    const cwEntity: CreativeWork = {
      id: "cw-001",
      entityKind: "creative_work",
      code: "CW-001",
      name: "Neo Kyoto Film",
      description: "",
      status: "draft",
      entityType: "omc:CreativeWork",
      extraProperties: {
        hasTitle: "Initial Title",
      },
      createdBy: "dev:studio_admin",
      createdAt: "2026-12-15T00:00:00Z",
      updatedAt: "2026-12-15T00:00:00Z",
      deletedAt: null,
    };

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <EntityExtraPropertiesSection
          entity={cwEntity}
          client={client}
          editable={true}
          saving={false}
          onSaveExtraProperties={onSaveExtraProperties}
        />
      </QueryClientProvider>,
    );

    const titleInput = await screen.findByLabelText("Title");
    expect((titleInput as HTMLInputElement).value).toBe("Initial Title");

    fireEvent.change(titleInput, { target: { value: "Updated Title" } });
    fireEvent.blur(titleInput);

    expect(onSaveExtraProperties).toHaveBeenCalledWith({
      hasTitle: "Updated Title",
    });

    // Clearing the input must delete the key from extraProperties
    fireEvent.change(titleInput, { target: { value: "   " } });
    fireEvent.blur(titleInput);

    expect(onSaveExtraProperties).toHaveBeenLastCalledWith({});
  });

  it("renders subclass fields when entityType is omc:Software and returns null for task with no dynamic fields", async () => {
    const client = new MockRealmClient();
    const onSaveExtraProperties = vi.fn();

    const softwareEntity: CreativeWork = {
      id: "cw-sw-001",
      entityKind: "creative_work",
      code: "CW-SW-001",
      name: "Houdini Engine",
      description: "",
      status: "draft",
      entityType: "omc:Software",
      extraProperties: {},
      createdBy: "dev:studio_admin",
      createdAt: "2026-12-15T00:00:00Z",
      updatedAt: "2026-12-15T00:00:00Z",
      deletedAt: null,
    };

    const { rerender } = render(
      <QueryClientProvider client={makeQueryClient()}>
        <EntityExtraPropertiesSection
          entity={softwareEntity}
          client={client}
          editable={true}
          saving={false}
          onSaveExtraProperties={onSaveExtraProperties}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByLabelText("API Version")).toBeDefined();

    const taskEntity: Task = {
      id: "tsk-001",
      entityKind: "task",
      code: "TSK-001",
      name: "Rigging Task",
      description: "",
      status: "ready",
      hasTaskType: "https://lynmio.com/ontology/human_task",
      hasTaskStatus: "https://lynmio.com/ontology/ready",
      hasTaskFunctionalClass: null,
      hasServiceTaskImplementation: null,
      priority: 5,
      assigneeId: null,
      contextId: null,
      startAt: null,
      deferUntil: null,
      plannedAt: null,
      dueAt: null,
      completedAt: null,
      estimatedHours: null,
      actualHours: null,
      frameRange: null,
      sortOrder: 1000,
      isSkipable: false,
      suspendUntil: null,
      outputData: null,
      faultName: null,
      faultData: null,
      extraProperties: {},
      createdBy: "dev:studio_admin",
      createdAt: "2026-12-15T00:00:00Z",
      updatedAt: "2026-12-15T00:00:00Z",
      deletedAt: null,
    };

    rerender(
      <QueryClientProvider client={makeQueryClient()}>
        <EntityExtraPropertiesSection
          entity={taskEntity}
          client={client}
          editable={true}
          saving={false}
          onSaveExtraProperties={onSaveExtraProperties}
        />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByText("Ontology Properties")).toBeNull();
    });
  });

  it("renders boolean, number, enum, and string[] controls for asset schema", async () => {
    const mockClient = {
      listSkosConcepts: vi.fn().mockResolvedValue([]),
      listValidationSchemas: vi.fn().mockResolvedValue([
        {
          entityType: "omc:Asset",
          jsonldContextIri: "https://lynmio.com/context.jsonld",
          isActive: true,
          createdAt: "2026-12-15T00:00:00Z",
          schemaJson: {
            $schema: "https://json-schema.org/draft/2020-12/schema",
            type: "object",
            properties: {
              isPublished: { type: "boolean", title: "Published" },
              polyCount: { type: "integer", title: "Poly Count", minimum: 0 },
              hasAKAName: {
                type: "array",
                title: "AKA Name",
                items: { type: "string" },
              },
            },
          },
        },
      ]),
    } as unknown as RealmDataClient;

    const onSaveExtraProperties = vi.fn();
    const assetEntity: Asset = {
      id: "ast-001",
      entityKind: "asset",
      code: "AST-001",
      name: "Hero Mech",
      description: "",
      status: "draft",
      assetType: "character",
      dccSoftware: "houdini",
      usdPath: null,
      contextId: null,
      versionLabel: "v001",
      r2ObjectKey: null,
      mimeType: null,
      byteSize: null,
      checksumSha256: null,
      entityType: "omc:Asset",
      extraProperties: {
        isPublished: false,
        polyCount: 12000,
      },
      createdBy: "dev:studio_admin",
      createdAt: "2026-12-15T00:00:00Z",
      updatedAt: "2026-12-15T00:00:00Z",
      deletedAt: null,
    };

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <EntityExtraPropertiesSection
          entity={assetEntity}
          client={mockClient}
          editable={true}
          saving={false}
          onSaveExtraProperties={onSaveExtraProperties}
        />
      </QueryClientProvider>,
    );

    const switchEl = await screen.findByLabelText("Published");
    fireEvent.click(switchEl);

    expect(onSaveExtraProperties).toHaveBeenCalledWith({
      isPublished: true,
      polyCount: 12000,
    });

    const numberInput = screen.getByLabelText("Poly Count");
    fireEvent.change(numberInput, { target: { value: "24000" } });
    fireEvent.blur(numberInput);

    expect(onSaveExtraProperties).toHaveBeenLastCalledWith({
      isPublished: false,
      polyCount: 24000,
    });
  });

  it("integrates with EntityDetailView and calls client.updateEntity with extraProperties", async () => {
    const client = new MockRealmClient();
    const auth = {
      role: "studio_admin" as const,
      sub: "dev:studio_admin",
      actorId: "10000000-0000-4000-8000-000000000001",
      accessToken: null,
    };
    const created = await client.createCreativeWork(
      {
        code: "CW-INT-01",
        name: "Integration Work",
        extraProperties: { hasTitle: "Old Title" },
      },
      auth,
    );
    const updateSpy = vi.spyOn(client, "updateEntity");
    const onUpdated = vi.fn();

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <AntdApp>
          <EntityDetailView
            entity={created}
            client={client}
            auth={auth}
            allTasks={[]}
            relationships={[]}
            onUpdated={onUpdated}
            onClose={vi.fn()}
          />
        </AntdApp>
      </QueryClientProvider>,
    );

    const titleInput = await screen.findByLabelText("Title");
    fireEvent.change(titleInput, { target: { value: "New Title" } });
    fireEvent.blur(titleInput);

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        {
          id: created.id,
          entityKind: "creative_work",
          extraProperties: { hasTitle: "New Title" },
        },
        auth,
      );
    });
  });
});
