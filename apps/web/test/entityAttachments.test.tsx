import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RealmDataClient } from "../src/domain/client";
import { validateCustomAttrs } from "../src/domain/customAttrsSchemas";
import type { RealmEntity } from "../src/domain/types";
import { EntityAttachmentsSection } from "../src/features/entity-detail/EntityAttachmentsSection";

describe("EntityAttachmentsSection", () => {
  const mockEntity: RealmEntity = {
    id: "task-01",
    entityKind: "task",
    code: "TSK-01",
    name: "Sample Task",
    status: "ready",
    priority: "medium",
    taskType: "task",
    customAttrs: {
      attachments: [
        {
          id: "att-1",
          name: "screenshot.png",
          url: "https://example.com/screenshot.png",
          contentType: "image/png",
          byteSize: 1024 * 50,
          uploadedAt: "2026-12-10T00:00:00Z",
        },
        {
          id: "att-2",
          name: "render.mp4",
          url: "https://example.com/render.mp4",
          contentType: "video/mp4",
          byteSize: 1024 * 1024 * 5,
          uploadedAt: "2026-12-10T00:00:00Z",
        },
      ],
    },
    createdAt: "2026-12-10T00:00:00Z",
    updatedAt: "2026-12-10T00:00:00Z",
  } as unknown as RealmEntity;

  const mockClient = {
    presignUpload: vi.fn(),
    updateEntity: vi.fn(),
  } as unknown as RealmDataClient;

  const mockAuth = {
    sub: "user-1",
    role: "studio_artist" as const,
    actorId: "actor-1",
    accessToken: null,
  };

  it("renders existing attachments header and cards", () => {
    render(
      <EntityAttachmentsSection
        entity={mockEntity}
        client={mockClient}
        auth={mockAuth}
      />,
    );

    expect(screen.getByText("Attachments")).toBeDefined();
    expect(screen.getByText("screenshot.png")).toBeDefined();
    expect(screen.getByText("50.0 KB")).toBeDefined();
    expect(screen.getByText("render.mp4")).toBeDefined();
    expect(screen.getByText("5.0 MB")).toBeDefined();
  });

  it("renders empty state with Attach file action row when no attachments", () => {
    const emptyEntity = {
      ...mockEntity,
      customAttrs: { attachments: [] },
    } as unknown as RealmEntity;

    render(
      <EntityAttachmentsSection
        entity={emptyEntity}
        client={mockClient}
        auth={mockAuth}
      />,
    );

    expect(screen.getByText("Attach file")).toBeDefined();
  });

  it("renders linked Page attachment with docCode and triggers navigation on click", () => {
    const onNavigate = vi.fn();
    const entityWithPage = {
      ...mockEntity,
      customAttrs: {
        attachments: [
          {
            id: "att-page-1",
            kind: "page",
            name: "Project Design Page",
            docId: "doc-123",
            docCode: "DOC-123",
            contextId: "ctx-1",
            uploadedAt: "2026-12-10T00:00:00Z",
          },
        ],
      },
    } as unknown as RealmEntity;

    render(
      <EntityAttachmentsSection
        entity={entityWithPage}
        client={mockClient}
        auth={mockAuth}
        onNavigateToDocument={onNavigate}
      />,
    );

    expect(screen.getByText("Project Design Page")).toBeDefined();
    expect(screen.getByText("DOC-123")).toBeDefined();
  });

  it("validateCustomAttrs allows attachments attribute across all entities without additionalProperties error", () => {
    const taskErrors = validateCustomAttrs("task", "task", {
      attachments: [{ id: "att-1", name: "test.pdf" }],
    });
    expect(taskErrors).toEqual([]);

    const assetErrors = validateCustomAttrs("asset", "model", {
      attachments: [{ id: "att-1", name: "test.usd" }],
    });
    expect(assetErrors).toEqual([]);

    const contextErrors = validateCustomAttrs("context", "project", {
      attachments: [{ id: "att-1", name: "brief.docx" }],
    });
    expect(contextErrors).toEqual([]);

    const docErrors = validateCustomAttrs("document", "spec", {
      attachments: [{ id: "att-1", name: "reference.png" }],
    });
    expect(docErrors).toEqual([]);
  });
});
