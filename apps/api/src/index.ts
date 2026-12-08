import { serve } from "@hono/node-server";
import { WebSocketServer } from "ws";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const { app, release, collabServer } = await createApp({ config });

  const server = serve(
    {
      fetch: app.fetch,
      port: config.port,
    },
    (info) => {
      console.log(
        `[@realm/api] listening on http://0.0.0.0:${info.port} (env=${config.nodeEnv}, auth=${config.authMode})`,
      );
    },
  );

  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "", "http://localhost");
    if (url.pathname === "/collab") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        const clientConnection = collabServer.handleConnection(ws, req);
        ws.on("pong", () => {
          clientConnection.touch();
        });
        ws.on("message", (data) => {
          const bytes =
            data instanceof Uint8Array
              ? data
              : new Uint8Array(
                  Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data),
                );
          clientConnection.handleMessage(bytes);
        });
        ws.on("close", (code, reason) => {
          clientConnection.handleClose({
            code,
            reason: reason ? reason.toString("utf8") : "",
          });
        });
      });
    } else {
      socket.destroy();
    }
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`[@realm/api] received ${signal}, shutting down...`);

    await new Promise<void>((resolve) => {
      wss.close(() => resolve());
    });

    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });

    await release();
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

main().catch((error: unknown) => {
  console.error("[@realm/api] fatal startup error:", error);
  process.exit(1);
});
