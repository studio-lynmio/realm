import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RealmDataClient } from "../src/domain/client";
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

  it("renders upload dropzone and existing attachments", () => {
    render(
      <EntityAttachmentsSection
        entity={mockEntity}
        client={mockClient}
        auth={mockAuth}
      />,
    );

    expect(screen.getByRole("button", { name: /Attach file/i })).toBeDefined();
    expect(screen.getByText("screenshot.png")).toBeDefined();
    expect(screen.getByText("50.0 KB")).toBeDefined();
    expect(screen.getByText("render.mp4")).toBeDefined();
    expect(screen.getByText("5.0 MB")).toBeDefined();
  });
});
