import crypto from "node:crypto";
import { Hono } from "hono";
import type { AppConfig } from "../config.js";
import type { AppHonoEnv } from "../postgraphile.config.js";

export interface QueryablePool {
  query(text: string, values?: unknown[]): Promise<unknown>;
}

export interface DispatchResult {
  dispatched: number;
  succeeded: number;
  failed: number;
}

export interface WebhookStatusResponse {
  pendingCount: number;
  processingCount: number;
  failedCount: number;
  deliveredCount: number;
  targetUrlConfigured: boolean;
}

interface OutboxRow {
  id: string;
  event_type: string;
  entity_id: string;
  payload: Record<string, unknown> | string;
  attempts: number;
  created_at: Date | string;
}

export async function dispatchPendingWebhooks(
  pool: QueryablePool,
  config: AppConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<DispatchResult> {
  if (!config.webhookTargetUrl) {
    return { dispatched: 0, succeeded: 0, failed: 0 };
  }

  const claimResult = (await pool.query(
    `WITH claimed AS (
       SELECT id FROM workflow.webhook_outbox
       WHERE status = 'pending' AND next_attempt_at <= now()
       ORDER BY next_attempt_at ASC, id ASC
       LIMIT 20
       FOR UPDATE SKIP LOCKED
     )
     UPDATE workflow.webhook_outbox
     SET status = 'processing', attempts = attempts + 1
     WHERE id IN (SELECT id FROM claimed)
     RETURNING id, event_type, entity_id, payload, attempts, created_at;`,
  )) as { rows?: OutboxRow[] };

  const rows = claimResult?.rows ?? [];
  if (rows.length === 0) {
    return { dispatched: 0, succeeded: 0, failed: 0 };
  }

  let succeeded = 0;
  let failed = 0;

  for (const row of rows) {
    const rawPayload =
      typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
    const body = JSON.stringify({
      event: row.event_type,
      entityId: row.entity_id,
      payload: rawPayload,
      timestamp:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
    });

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (config.webhookSigningSecret) {
      const signature = crypto
        .createHmac("sha256", config.webhookSigningSecret)
        .update(body)
        .digest("hex");
      headers["X-Realm-Signature"] = `sha256=${signature}`;
    }

    let ok = false;
    let errorMsg = "";

    try {
      const res = await fetchImpl(config.webhookTargetUrl, {
        method: "POST",
        headers,
        body,
      });

      if (res.ok) {
        ok = true;
      } else {
        errorMsg = `HTTP ${res.status}: ${res.statusText}`;
      }
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : String(err);
    }

    if (ok) {
      await pool.query(
        `UPDATE workflow.webhook_outbox
         SET status = 'delivered', delivered_at = now()
         WHERE id = $1;`,
        [row.id],
      );
      succeeded++;
    } else {
      failed++;
      if (row.attempts >= 5) {
        await pool.query(
          `UPDATE workflow.webhook_outbox
           SET status = 'failed', last_error = $2
           WHERE id = $1;`,
          [row.id, errorMsg],
        );
      } else {
        await pool.query(
          `UPDATE workflow.webhook_outbox
           SET status = 'pending',
               next_attempt_at = now() + (interval '1 second' * (power(2, $2::int) * 10)),
               last_error = $3
           WHERE id = $1;`,
          [row.id, row.attempts, errorMsg],
        );
      }
    }
  }

  return {
    dispatched: rows.length,
    succeeded,
    failed,
  };
}

export interface WebhookRouterDeps {
  config: AppConfig;
  pool: QueryablePool;
  fetchImpl?: typeof fetch;
}

export function createWebhookRoutes(deps: WebhookRouterDeps): Hono<AppHonoEnv> {
  const routes = new Hono<AppHonoEnv>();

  routes.get("/ext/webhooks/status", async (c) => {
    const auth = c.get("auth");
    if (!auth?.authenticated) {
      return c.json({ error: "unauthorized" }, 401);
    }
    if (auth.role !== "studio_admin" && auth.role !== "studio_director") {
      return c.json({ error: "forbidden" }, 403);
    }

    const countsRes = (await deps.pool.query(
      `SELECT
         count(*) FILTER (WHERE status = 'pending')::int AS pending_count,
         count(*) FILTER (WHERE status = 'processing')::int AS processing_count,
         count(*) FILTER (WHERE status = 'failed')::int AS failed_count,
         count(*) FILTER (WHERE status = 'delivered')::int AS delivered_count
       FROM workflow.webhook_outbox;`,
    )) as {
      rows?: {
        pending_count?: string | number;
        processing_count?: string | number;
        failed_count?: string | number;
        delivered_count?: string | number;
      }[];
    };

    const row = countsRes?.rows?.[0];
    const status: WebhookStatusResponse = {
      pendingCount: Number(row?.pending_count ?? 0),
      processingCount: Number(row?.processing_count ?? 0),
      failedCount: Number(row?.failed_count ?? 0),
      deliveredCount: Number(row?.delivered_count ?? 0),
      targetUrlConfigured: Boolean(deps.config.webhookTargetUrl),
    };

    return c.json(status, 200);
  });

  routes.post("/ext/webhooks/flush", async (c) => {
    const auth = c.get("auth");
    if (!auth?.authenticated) {
      return c.json({ error: "unauthorized" }, 401);
    }
    if (auth.role !== "studio_admin" && auth.role !== "studio_director") {
      return c.json({ error: "forbidden" }, 403);
    }

    const result = await dispatchPendingWebhooks(
      deps.pool,
      deps.config,
      deps.fetchImpl,
    );
    return c.json(result, 200);
  });

  return routes;
}
