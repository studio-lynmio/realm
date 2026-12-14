import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { MockRealmClient } from "../src/domain/client";
import {
  buildWorkDomainFromLens,
  getWorkDomain,
  isWorkDomainId,
  LEGACY_DOMAIN_MAP,
  WORK_DOMAINS,
} from "../src/domain/workbenchLenses";
import { AppSidebar } from "../src/ui/AppSidebar";

describe("SDD 007 Pure OMC v2.8 5+1 Sidebar Lenses & Taxonomy Registry", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    window.localStorage.clear();
  });

  it("registers global OPM, all 5 core lenses, and ontology in WORK_DOMAINS with standard perspectives", () => {
    const coreLensIds = WORK_DOMAINS.map((d) => d.id);
    expect(coreLensIds).toEqual([
      "opm",
      "creative_development",
      "asset_creation",
      "shot_creation",
      "post_production",
      "rnd",
      "ontology",
    ]);

    for (const domain of WORK_DOMAINS) {
      expect(domain.perspectives.length).toBeGreaterThan(0);
      for (const p of domain.perspectives) {
        expect(p.target).toBeDefined();
        // SDD 007: perspectives should not have hardcoded taskTypes arrays
        expect(p.target?.taskTypes).toBeUndefined();
      }
    }
  });

  it("maps legacy domain IDs to modern core lenses via LEGACY_DOMAIN_MAP and keeps OPM global", () => {
    expect(LEGACY_DOMAIN_MAP.opm).toBeUndefined();
    expect(LEGACY_DOMAIN_MAP.discovery).toBe("creative_development");
    expect(LEGACY_DOMAIN_MAP.assets).toBe("asset_creation");
    expect(LEGACY_DOMAIN_MAP.shots).toBe("shot_creation");
    expect(LEGACY_DOMAIN_MAP.gtm_ops).toBe("post_production");
    expect(LEGACY_DOMAIN_MAP.engineering).toBe("rnd");

    expect(getWorkDomain("shots").id).toBe("shot_creation");
    expect(getWorkDomain("opm").id).toBe("opm");
    expect(isWorkDomainId("opm")).toBe(true);
    expect(isWorkDomainId("creative_development")).toBe(true);
  });

  it("builds extensible lens specs dynamically via buildWorkDomainFromLens", () => {
    const spec = buildWorkDomainFromLens({
      lensKey: "infra:studio_ops",
      displayName: "Studio Ops",
      groupKind: "extensible",
      anchorOmcClass: "lynmio:StudioOpsSystem",
      contextTypes: ["studio_ops_system"],
      sortOrder: 120,
      isEnabled: true,
    });

    expect(spec.id).toBe("infra:studio_ops");
    expect(spec.label).toBe("Studio Ops");
    expect(spec.perspectives.map((p) => p.label)).toEqual([
      "All Tasks",
      "Assets",
      "Contexts",
    ]);
  });

  it("renders 5 core lens buttons and '...' extensible menu in AppSidebar", () => {
    const onSelectDomain = vi.fn();
    const onSelectPerspective = vi.fn();

    const extensibleLenses = [
      buildWorkDomainFromLens({
        lensKey: "infra:studio_ops",
        displayName: "Studio Ops",
        groupKind: "extensible",
        anchorOmcClass: "lynmio:StudioOpsSystem",
        contextTypes: ["studio_ops_system"],
        sortOrder: 120,
        isEnabled: true,
      }),
      buildWorkDomainFromLens({
        lensKey: "infra:web_ops",
        displayName: "Web Ops",
        groupKind: "extensible",
        anchorOmcClass: "lynmio:WebProperty",
        contextTypes: ["web_property"],
        sortOrder: 100,
        isEnabled: true,
      }),
    ];

    const props = {
      domains: WORK_DOMAINS,
      extensibleLenses,
      activeDomain: "creative_development" as const,
      activePerspectiveId: "creative_dev_tasks",
      onSelectDomain,
      onSelectPerspective,
      role: "studio_director",
      roleOptions: [
        { value: "studio_director", shortLabel: "Director", initial: "D" },
      ],
    };
    render(<AppSidebar {...props} />);

    // 5 core lenses
    expect(
      screen.getByRole("button", { name: "Creative Dev" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Asset Creation" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Shot Creation" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Post Production" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "R&D" })).toBeInTheDocument();

    // Bottom ontology lens
    expect(
      screen.getByRole("button", { name: "Ontology" }),
    ).toBeInTheDocument();

    // Extensible '...' menu button
    const moreBtn = screen.getByRole("button", { name: "More lenses" });
    expect(moreBtn).toBeInTheDocument();

    // Clicking extensible menu opens dropdown
    fireEvent.click(moreBtn);
    expect(screen.getByText("Studio Ops")).toBeInTheDocument();
    expect(screen.getByText("Web Ops")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Studio Ops"));
    expect(onSelectDomain).toHaveBeenCalledWith("infra:studio_ops");
  });

  it("filters workbench entities strictly by lensKeys", async () => {
    const client = new MockRealmClient();

    // Seed mock tasks with specific lensKeys
    await client.createTask(
      {
        code: "TSK-CD-001",
        name: "Screenplay Outline",
        hasTaskFunctionalClass: "https://lynmio.com/ontology/writing",
        priority: "high",
        hasTaskType: "https://lynmio.com/ontology/abstract_task",
        lensKeys: ["creative_development"],
      },
      {
        role: "studio_director",
        sub: "director-test",
        actorId: null,
        accessToken: null,
      },
    );

    await client.createTask(
      {
        code: "TSK-SHOT-001",
        name: "Shot Layout",
        hasTaskFunctionalClass: "https://lynmio.com/ontology/layout",
        priority: "medium",
        hasTaskType: "https://lynmio.com/ontology/abstract_task",
        lensKeys: ["shot_creation"],
      },
      {
        role: "studio_director",
        sub: "director-test",
        actorId: null,
        accessToken: null,
      },
    );

    // Render App with domain=creative_development
    window.history.replaceState(
      null,
      "",
      "/?domain=creative_development&perspective=creative_dev_tasks&kind=task&view=outliner",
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

    // Screenplay Outline must be visible in creative_development
    await waitFor(() => {
      expect(screen.getByText("Screenplay Outline")).toBeInTheDocument();
    });

    // Shot Layout must NOT be visible in creative_development
    expect(screen.queryByText("Shot Layout")).not.toBeInTheDocument();

    // Switch domain to shot_creation
    fireEvent.click(screen.getByRole("button", { name: "Shot Creation" }));

    // Shot Layout should now be visible
    await waitFor(() => {
      expect(screen.getByText("Shot Layout")).toBeInTheDocument();
    });

    // Screenplay Outline should no longer be visible
    expect(screen.queryByText("Screenplay Outline")).not.toBeInTheDocument();
  });

  it("normalizes legacy domain URL query parameters and keeps OPM cross-lens global", async () => {
    const client = new MockRealmClient();

    await client.createTask(
      {
        code: "TSK-DISC-001",
        name: "Legacy Discovery Script",
        hasTaskFunctionalClass: "https://lynmio.com/ontology/writing",
        priority: "high",
        hasTaskType: "https://lynmio.com/ontology/abstract_task",
        lensKeys: ["creative_development"],
      },
      {
        role: "studio_director",
        sub: "director-test",
        actorId: null,
        accessToken: null,
      },
    );

    await client.createTask(
      {
        code: "TSK-SHOT-002",
        name: "Cross-Lens Shot Task",
        hasTaskFunctionalClass: "https://lynmio.com/ontology/layout",
        priority: "medium",
        hasTaskType: "https://lynmio.com/ontology/abstract_task",
        lensKeys: ["shot_creation"],
      },
      {
        role: "studio_director",
        sub: "director-test",
        actorId: null,
        accessToken: null,
      },
    );

    // Legacy domain=discovery normalizes to creative_development
    window.history.replaceState(
      null,
      "",
      "/?domain=discovery&perspective=creative_dev_tasks&kind=task&view=outliner",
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

    await waitFor(() => {
      expect(screen.getByText("Legacy Discovery Script")).toBeInTheDocument();
    });
    expect(screen.queryByText("Cross-Lens Shot Task")).not.toBeInTheDocument();

    // Switching to global OPM shows tasks across all lenses
    fireEvent.click(screen.getByRole("button", { name: "OPM" }));
    await waitFor(() => {
      expect(screen.getByText("Legacy Discovery Script")).toBeInTheDocument();
      expect(screen.getByText("Cross-Lens Shot Task")).toBeInTheDocument();
    });
  });
});
