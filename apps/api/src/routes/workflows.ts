import { timingSafeEqual } from "node:crypto";
import { type Context, Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppConfig } from "../config.js";
import type { AppHonoEnv } from "../postgraphile.config.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function matchWorkflowServiceToken(
  authorizationHeader: string | undefined,
  expectedToken: string | undefined,
): boolean {
  if (!expectedToken || !authorizationHeader) {
    return false;
  }
  if (!authorizationHeader.startsWith("Bearer ")) {
    return false;
  }
  const provided = authorizationHeader.slice("Bearer ".length).trim();
  if (!provided) {
    return false;
  }
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expectedToken, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

function isValidUuid(val: unknown): val is string {
  return typeof val === "string" && UUID_REGEX.test(val);
}

export interface WorkflowRouterDeps {
  config: AppConfig;
  fetchImpl?: typeof fetch;
}

async function forwardToWorkflowEngine(
  fetchImpl: typeof fetch,
  url: string,
  options: {
    method: string;
    body?: string | undefined;
  },
  c: Context<AppHonoEnv>,
) {
  try {
    const upstreamRes = await fetchImpl(url, {
      method: options.method,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
      ...(options.body !== undefined ? { body: options.body } : {}),
      signal: AbortSignal.timeout(15_000),
    });

    const status = upstreamRes.status;
    if (status === 204) {
      return c.body(null, 204);
    }

    const contentType = upstreamRes.headers.get("content-type") ?? "";
    let data: unknown;
    if (contentType.includes("application/json")) {
      data = await upstreamRes.json();
    } else {
      const text = await upstreamRes.text();
      if (!text || text.trim().length === 0) {
        data = {};
      } else {
        try {
          data = JSON.parse(text);
        } catch {
          data = { message: text };
        }
      }
    }

    return c.json(
      data as Record<string, unknown>,
      status as ContentfulStatusCode,
    );
  } catch {
    return c.json({ error: "workflow_engine_unavailable" }, 502);
  }
}

async function parseJsonBody(
  c: Context<AppHonoEnv>,
): Promise<Record<string, unknown>> {
  try {
    const parsed = await c.req.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

export function createWorkflowRoutes(
  deps: WorkflowRouterDeps,
): Hono<AppHonoEnv> {
  const routes = new Hono<AppHonoEnv>();
  const fetchImpl = deps.fetchImpl ?? fetch;
  const baseUrl = deps.config.workflowEngineUrl;

  // 1. GET /ext/workflows/health
  routes.get("/ext/workflows/health", async (c) => {
    const auth = c.get("auth");
    if (!auth?.authenticated) {
      return c.json({ error: "unauthorized" }, 401);
    }

    return forwardToWorkflowEngine(
      fetchImpl,
      `${baseUrl}/healthz`,
      { method: "GET" },
      c,
    );
  });

  // 1b. GET /ext/workflows/connectors
  routes.get("/ext/workflows/connectors", async (c) => {
    const auth = c.get("auth");
    if (!auth?.authenticated) {
      return c.json({ error: "unauthorized" }, 401);
    }

    const refresh = c.req.query("refresh") === "1" ? "?refresh=1" : "";
    return forwardToWorkflowEngine(
      fetchImpl,
      `${baseUrl}/internal/connectors${refresh}`,
      { method: "GET" },
      c,
    );
  });

  // 2. POST /ext/workflows/definitions/:id/validate
  routes.post("/ext/workflows/definitions/:id/validate", async (c) => {
    const auth = c.get("auth");
    if (!auth?.authenticated) {
      return c.json({ error: "unauthorized" }, 401);
    }
    if (auth.role !== "studio_admin" && auth.role !== "studio_director") {
      return c.json({ error: "forbidden" }, 403);
    }

    const id = c.req.param("id");
    if (!isValidUuid(id)) {
      return c.json({ error: "invalid_definition_id" }, 400);
    }

    const body = await parseJsonBody(c);
    const bpmnXml =
      typeof body.bpmn_xml === "string"
        ? body.bpmn_xml
        : typeof body.bpmnXml === "string"
          ? body.bpmnXml
          : undefined;

    const payload = bpmnXml !== undefined ? { bpmn_xml: bpmnXml } : {};

    return forwardToWorkflowEngine(
      fetchImpl,
      `${baseUrl}/internal/definitions/${id}/validate`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      c,
    );
  });

  // 3. POST /ext/workflows/instances
  routes.post("/ext/workflows/instances", async (c) => {
    const isServiceCaller = matchWorkflowServiceToken(
      c.req.header("authorization"),
      deps.config.workflowServiceToken,
    );
    const auth = c.get("auth");
    if (!isServiceCaller) {
      if (!auth?.authenticated) {
        return c.json({ error: "unauthorized" }, 401);
      }
      if (auth.role !== "studio_admin" && auth.role !== "studio_director") {
        return c.json({ error: "forbidden" }, 403);
      }
    }

    const body = await parseJsonBody(c);

    const definitionId = body.definition_id ?? body.definitionId;
    if (!isValidUuid(definitionId)) {
      return c.json({ error: "invalid_definition_id" }, 400);
    }

    const contextId = body.context_id ?? body.contextId;
    if (
      contextId !== undefined &&
      contextId !== null &&
      !isValidUuid(contextId)
    ) {
      return c.json({ error: "invalid_context_id" }, 400);
    }

    const subjectEntityId = body.subject_entity_id ?? body.subjectEntityId;
    if (
      subjectEntityId !== undefined &&
      subjectEntityId !== null &&
      !isValidUuid(subjectEntityId)
    ) {
      return c.json({ error: "invalid_subject_entity_id" }, 400);
    }

    const initialData = body.initial_data ?? body.initialData;
    if (
      initialData !== undefined &&
      initialData !== null &&
      (typeof initialData !== "object" || Array.isArray(initialData))
    ) {
      return c.json({ error: "invalid_initial_data" }, 400);
    }

    // SECURITY INVARIANT: ALWAYS set started_by on the server side
    // NEVER trust any client-supplied started_by / startedBy field.
    const forwardPayload: Record<string, unknown> = {
      definition_id: definitionId,
      started_by: isServiceCaller
        ? "service:windmill"
        : (auth.sub ?? auth.role),
    };

    if (contextId !== undefined && contextId !== null) {
      forwardPayload.context_id = contextId;
    }
    if (subjectEntityId !== undefined && subjectEntityId !== null) {
      forwardPayload.subject_entity_id = subjectEntityId;
    }
    if (initialData !== undefined && initialData !== null) {
      forwardPayload.initial_data = initialData;
    }

    return forwardToWorkflowEngine(
      fetchImpl,
      `${baseUrl}/internal/instances`,
      {
        method: "POST",
        body: JSON.stringify(forwardPayload),
      },
      c,
    );
  });

  // 4. POST /ext/workflows/instances/:id/cancel
  routes.post("/ext/workflows/instances/:id/cancel", async (c) => {
    const auth = c.get("auth");
    if (!auth?.authenticated) {
      return c.json({ error: "unauthorized" }, 401);
    }
    if (auth.role !== "studio_admin" && auth.role !== "studio_director") {
      return c.json({ error: "forbidden" }, 403);
    }

    const id = c.req.param("id");
    if (!isValidUuid(id)) {
      return c.json({ error: "invalid_instance_id" }, 400);
    }

    return forwardToWorkflowEngine(
      fetchImpl,
      `${baseUrl}/internal/instances/${id}/cancel`,
      { method: "POST" },
      c,
    );
  });

  // 5. POST /ext/workflows/instances/:id/signal
  routes.post("/ext/workflows/instances/:id/signal", async (c) => {
    const isServiceCaller = matchWorkflowServiceToken(
      c.req.header("authorization"),
      deps.config.workflowServiceToken,
    );
    const auth = c.get("auth");
    if (!isServiceCaller) {
      if (!auth?.authenticated) {
        return c.json({ error: "unauthorized" }, 401);
      }
      if (auth.role !== "studio_admin" && auth.role !== "studio_director") {
        return c.json({ error: "forbidden" }, 403);
      }
    }

    const id = c.req.param("id");
    if (!isValidUuid(id)) {
      return c.json({ error: "invalid_instance_id" }, 400);
    }

    const body = await parseJsonBody(c);
    const signalName = body.signal_name ?? body.signalName;
    if (typeof signalName !== "string" || signalName.trim().length === 0) {
      return c.json({ error: "invalid_signal_name" }, 400);
    }

    const payload =
      body.payload !== undefined &&
      typeof body.payload === "object" &&
      body.payload !== null &&
      !Array.isArray(body.payload)
        ? (body.payload as Record<string, unknown>)
        : undefined;

    const forwardPayload: Record<string, unknown> = {
      signal_name: signalName.trim(),
    };
    if (payload !== undefined) {
      forwardPayload.payload = payload;
    }

    return forwardToWorkflowEngine(
      fetchImpl,
      `${baseUrl}/internal/instances/${id}/signal`,
      {
        method: "POST",
        body: JSON.stringify(forwardPayload),
      },
      c,
    );
  });

  return routes;
}
