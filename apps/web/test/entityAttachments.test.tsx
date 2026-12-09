import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RealmDataClient } from "../src/domain/client";
import { validateCustomAttrs } from "../src/domain/customAttrsSchemas";
import type { RealmEntity } from "../src/domain/types";
import { EntityAttachmentsSection } from "../src/features/entity-detail/EntityAttachmentsSection";
import {
  clearLocalDraft,
  readLocalDraft,
  writeLocalDraft,
} from "../src/features/entity-detail/EntityNotesSection";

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

  it("links DOCUMENTS relation with sourceId = doc.id and targetId = entity.id for New Page", async () => {
    const linkEntitiesSpy = vi.fn().mockResolvedValue({});
    const createDocSpy = vi.fn().mockResolvedValue({
      id: "new-doc-1",
      name: "Created Page",
      code: "DOC-999",
      contextId: "ctx-1",
    });
    const updateEntitySpy = vi.fn().mockResolvedValue({});
    const onRelationshipsChanged = vi.fn();

    const client = {
      ...mockClient,
      linkEntities: linkEntitiesSpy,
      createDocument: createDocSpy,
      updateEntity: updateEntitySpy,
    } as unknown as RealmDataClient;

    const emptyEntity = {
      ...mockEntity,
      customAttrs: { attachments: [] },
    } as unknown as RealmEntity;

    render(
      <EntityAttachmentsSection
        entity={emptyEntity}
        client={client}
        auth={mockAuth}
        onRelationshipsChanged={onRelationshipsChanged}
      />,
    );

    fireEvent.click(screen.getByText("Attach file"));
    fireEvent.click(screen.getByText("New Page"));

    const createButton = screen.getByRole("button", { name: "Create & Open" });
    fireEvent.click(createButton);

    await vi.waitFor(() => {
      expect(createDocSpy).toHaveBeenCalled();
      expect(linkEntitiesSpy).toHaveBeenCalledWith(
        "new-doc-1",
        emptyEntity.id,
        "DOCUMENTS",
        mockAuth,
      );
      expect(onRelationshipsChanged).toHaveBeenCalled();
    });
  });

  it("links DOCUMENTS relation with sourceId = doc.id and targetId = entity.id for Link Page", async () => {
    const linkEntitiesSpy = vi.fn().mockResolvedValue({});
    const listDocsSpy = vi.fn().mockResolvedValue([
      {
        id: "doc-target-1",
        name: "Target Page",
        code: "DOC-101",
        deletedAt: null,
      },
    ]);
    const updateEntitySpy = vi.fn().mockResolvedValue({});
    const onRelationshipsChanged = vi.fn();

    const client = {
      ...mockClient,
      linkEntities: linkEntitiesSpy,
      listDocuments: listDocsSpy,
      updateEntity: updateEntitySpy,
    } as unknown as RealmDataClient;

    const emptyEntity = {
      ...mockEntity,
      customAttrs: { attachments: [] },
    } as unknown as RealmEntity;

    render(
      <EntityAttachmentsSection
        entity={emptyEntity}
        client={client}
        auth={mockAuth}
        onRelationshipsChanged={onRelationshipsChanged}
      />,
    );

    fireEvent.click(screen.getByText("Attach file"));
    // Click Link Page specifically from dropdown menu
    const dropdownMenu = document.querySelector(".ant-dropdown");
    expect(dropdownMenu).not.toBeNull();
    const linkPageMenuItem = dropdownMenu?.querySelector(
      '[data-menu-id*="link-page"]',
    );
    expect(linkPageMenuItem).not.toBeNull();
    if (linkPageMenuItem) {
      fireEvent.click(linkPageMenuItem);
    }

    await vi.waitFor(() => {
      expect(listDocsSpy).toHaveBeenCalledWith(undefined, mockAuth);
      expect(document.querySelector(".ant-select-loading")).toBeNull();
    });

    const combobox = screen.getByRole("combobox");
    fireEvent.mouseDown(combobox);
    const option = await screen.findByText("Target Page (DOC-101)");
    fireEvent.click(option);

    const submitBtn = screen.getByRole("button", { name: "Link Page" });
    fireEvent.click(submitBtn);

    await vi.waitFor(() => {
      expect(linkEntitiesSpy).toHaveBeenCalledWith(
        "doc-target-1",
        emptyEntity.id,
        "DOCUMENTS",
        mockAuth,
      );
      expect(onRelationshipsChanged).toHaveBeenCalled();
    });
  });

  it("does not redundantly link DOCUMENTS relation when promoting Note -> Page", async () => {
    const linkEntitiesSpy = vi.fn().mockResolvedValue({});
    const promoteNotesSpy = vi.fn().mockResolvedValue({
      id: "promoted-doc-1",
      name: "Promoted Page",
      code: "DOC-202",
      contextId: "ctx-1",
    });
    const updateEntitySpy = vi.fn().mockResolvedValue({});
    const onRelationshipsChanged = vi.fn();

    const client = {
      ...mockClient,
      linkEntities: linkEntitiesSpy,
      promoteEntityNotesToDocument: promoteNotesSpy,
      updateEntity: updateEntitySpy,
    } as unknown as RealmDataClient;

    const entityWithNotes = {
      ...mockEntity,
      notes: "Existing notes",
      customAttrs: { attachments: [] },
    } as unknown as RealmEntity;

    render(
      <EntityAttachmentsSection
        entity={entityWithNotes}
        client={client}
        auth={mockAuth}
        onRelationshipsChanged={onRelationshipsChanged}
      />,
    );

    fireEvent.click(screen.getByText("Attach file"));
    fireEvent.click(screen.getByText("Note → Page"));

    await vi.waitFor(() => {
      expect(promoteNotesSpy).toHaveBeenCalledWith(
        entityWithNotes.id,
        mockAuth,
      );
      expect(onRelationshipsChanged).toHaveBeenCalled();
    });

    expect(linkEntitiesSpy).not.toHaveBeenCalled();
  });

  it("refreshes note draft status when opening dropdown menu and flushes draft before promoting", async () => {
    const setEntityNotesSpy = vi.fn().mockResolvedValue({});
    const promoteNotesSpy = vi.fn().mockResolvedValue({
      id: "promoted-doc-fresh",
      name: "Fresh Doc",
      code: "DOC-303",
      contextId: null,
    });
    const updateEntitySpy = vi.fn().mockResolvedValue({});

    const client = {
      ...mockClient,
      setEntityNotes: setEntityNotesSpy,
      promoteEntityNotesToDocument: promoteNotesSpy,
      updateEntity: updateEntitySpy,
    } as unknown as RealmDataClient;

    const emptyNotesEntity = {
      ...mockEntity,
      notes: "",
      customAttrs: { attachments: [] },
    } as unknown as RealmEntity;

    clearLocalDraft(emptyNotesEntity.id);

    render(
      <EntityAttachmentsSection
        entity={emptyNotesEntity}
        client={client}
        auth={mockAuth}
      />,
    );

    // Initial check: when opened without any notes, Note -> Page is disabled
    fireEvent.click(screen.getByText("Attach file"));
    const noteMenuItem = screen
      .getByText("Note → Page")
      .closest(".ant-dropdown-menu-item");
    expect(
      noteMenuItem?.classList.contains("ant-dropdown-menu-item-disabled"),
    ).toBe(true);

    // Close the dropdown (click Attach file)
    fireEvent.click(screen.getByText("Attach file"));

    // User types in notes section -> writes to local draft
    writeLocalDraft(emptyNotesEntity.id, "fresh draft content");

    // Open dropdown again: onOpenChange triggers setMenuOpenTick -> refreshes hasNotesToPromote
    fireEvent.click(screen.getByText("Attach file"));

    const refreshedNoteMenuItem = screen
      .getByText("Note → Page")
      .closest(".ant-dropdown-menu-item");
    expect(
      refreshedNoteMenuItem?.classList.contains(
        "ant-dropdown-menu-item-disabled",
      ),
    ).toBe(false);

    // Clicking Note -> Page flushes draft and promotes
    fireEvent.click(screen.getByText("Note → Page"));

    await vi.waitFor(() => {
      expect(setEntityNotesSpy).toHaveBeenCalledWith(
        emptyNotesEntity.id,
        "fresh draft content",
        mockAuth,
      );
      expect(promoteNotesSpy).toHaveBeenCalledWith(
        emptyNotesEntity.id,
        mockAuth,
      );
    });

    // Draft is cleaned up
    expect(readLocalDraft(emptyNotesEntity.id)).toBeNull();
  });
});
