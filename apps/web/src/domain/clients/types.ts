import type { AuthSessionContext } from "./clientTypes";

declare module "./clientTypes" {
  interface RealmDataClient {
    getMyPreferences(
      auth: AuthSessionContext,
    ): Promise<Record<string, unknown>>;
    upsertMyPreferences(
      prefs: Record<string, unknown>,
      auth: AuthSessionContext,
    ): Promise<Record<string, unknown>>;
  }
}

export * from "./clientTypes";
