import { beforeEach, describe, expect, it } from "vitest";
import { MockRealmClient } from "../src/domain/client";
import type { AuthSessionContext } from "../src/domain/clients/types";
import {
  ACCENT_COLOR_STORAGE_KEY,
  CUSTOM_COLORS_STORAGE_KEY,
  getDefaultShowTaskOperationTooltips,
  hydrateUserPreferencesFromClient,
  loadAccentColor,
  loadShowTaskOperationTooltips,
  persistUserPreferencesToClient,
  SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY,
  saveShowTaskOperationTooltips,
} from "../src/domain/userPreferences";

describe("userPreferences", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("returns false for studio_admin and studio_director, true for studio_artist and studio_anon by default", () => {
    expect(getDefaultShowTaskOperationTooltips("studio_admin")).toBe(false);
    expect(getDefaultShowTaskOperationTooltips("studio_director")).toBe(false);
    expect(getDefaultShowTaskOperationTooltips("studio_artist")).toBe(true);
    expect(getDefaultShowTaskOperationTooltips("studio_anon")).toBe(true);
  });

  it("loads default when localStorage has no entry", () => {
    expect(loadShowTaskOperationTooltips("studio_admin")).toBe(false);
    expect(loadShowTaskOperationTooltips("studio_artist")).toBe(true);
  });

  it("persists and loads explicit override in localStorage", () => {
    saveShowTaskOperationTooltips(true);
    expect(
      window.localStorage.getItem(SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY),
    ).toBe("true");
    expect(loadShowTaskOperationTooltips("studio_admin")).toBe(true);

    saveShowTaskOperationTooltips(false);
    expect(
      window.localStorage.getItem(SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY),
    ).toBe("false");
    expect(loadShowTaskOperationTooltips("studio_artist")).toBe(false);
  });

  describe("client synchronization (hydrate and persist)", () => {
    const artistAuth: AuthSessionContext = {
      role: "studio_artist",
      sub: "user-artist-1",
      actorId: null,
      accessToken: null,
    };

    const anonAuth: AuthSessionContext = {
      role: "studio_anon",
      sub: null,
      actorId: null,
      accessToken: null,
    };

    it("hydrates preferences from client and updates localStorage", async () => {
      const client = new MockRealmClient();
      await client.upsertMyPreferences(
        {
          accentColor: "blue",
          showTaskOperationTooltips: false,
          customColors: { "status-ready": "#123456" },
        },
        artistAuth,
      );

      await hydrateUserPreferencesFromClient(client, artistAuth);

      expect(window.localStorage.getItem(ACCENT_COLOR_STORAGE_KEY)).toBe(
        "blue",
      );
      expect(loadAccentColor().id).toBe("blue");
      expect(
        window.localStorage.getItem(SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY),
      ).toBe("false");
      expect(loadShowTaskOperationTooltips("studio_artist")).toBe(false);
      expect(window.localStorage.getItem(CUSTOM_COLORS_STORAGE_KEY)).toBe(
        JSON.stringify({ "status-ready": "#123456" }),
      );
    });

    it("persists preferences to client and localStorage simultaneously", async () => {
      const client = new MockRealmClient();
      await persistUserPreferencesToClient(client, artistAuth, {
        accentColor: "rose",
        showTaskOperationTooltips: true,
      });

      expect(window.localStorage.getItem(ACCENT_COLOR_STORAGE_KEY)).toBe(
        "rose",
      );
      expect(loadAccentColor().id).toBe("rose");
      expect(
        window.localStorage.getItem(SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY),
      ).toBe("true");

      const remote = await client.getMyPreferences(artistAuth);
      expect(remote).toEqual({
        accentColor: "rose",
        showTaskOperationTooltips: true,
      });
    });

    it("no-ops for studio_anon", async () => {
      const client = new MockRealmClient();
      await hydrateUserPreferencesFromClient(client, anonAuth);
      expect(window.localStorage.getItem(ACCENT_COLOR_STORAGE_KEY)).toBeNull();

      await persistUserPreferencesToClient(client, anonAuth, {
        accentColor: "green",
      });
      expect(window.localStorage.getItem(ACCENT_COLOR_STORAGE_KEY)).toBeNull();
    });

    it("isolates preferences between distinct user subs in MockRealmClient", async () => {
      const client = new MockRealmClient();
      const user2Auth: AuthSessionContext = {
        role: "studio_artist",
        sub: "user-artist-2",
        actorId: null,
        accessToken: null,
      };

      await client.upsertMyPreferences({ accentColor: "violet" }, artistAuth);
      await client.upsertMyPreferences({ accentColor: "green" }, user2Auth);

      expect(await client.getMyPreferences(artistAuth)).toEqual({
        accentColor: "violet",
      });
      expect(await client.getMyPreferences(user2Auth)).toEqual({
        accentColor: "green",
      });
    });
  });
});
