import express, { type NextFunction, type Request, type Response } from "express";
import { ping } from "./db.js";
import { api } from "./routes.js";

export function createApp() {
  const app = express();
  app.use(express.json());

  // Allow the React dev server (another port) to call the API. Fine for a local demo.
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,OPTIONS");
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  // Health check. Confirms the API is up and can reach ClickHouse.
  app.get("/health", async (_req, res) => {
    try {
      const ok = await ping();
      res.status(ok ? 200 : 503).json({ api: "ok", clickhouse: ok ? "ok" : "unreachable" });
    } catch {
      res.status(503).json({ api: "ok", clickhouse: "unreachable" });
    }
  });

  app.use("/api", api);

  app.use("/api", (_req, res) => res.status(404).json({ error: "not_found", message: "No such endpoint" }));

  // Bad JSON bodies and anything unexpected end up here, as JSON, never as an HTML error page.
  app.use((err: Error & { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({ error: "validation_failed", details: [{ field: "body", message: "body is not valid JSON" }] });
    }
    console.error(err);
    res.status(500).json({ error: "server_error", message: "Something went wrong" });
  });

  return app;
}
