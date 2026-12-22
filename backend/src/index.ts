import express from "express";
import { ping } from "./db.js";
import { seedIfEmpty } from "./seed.js";

const app = express();
app.use(express.json());

// Health check. Confirms the API is up and can reach ClickHouse.
app.get("/health", async (_req, res) => {
  try {
    const ok = await ping();
    res.status(ok ? 200 : 503).json({ api: "ok", clickhouse: ok ? "ok" : "unreachable" });
  } catch {
    res.status(503).json({ api: "ok", clickhouse: "unreachable" });
  }
});

// Fill empty tables from data/seed before taking requests.
try {
  await seedIfEmpty();
} catch (err) {
  console.error("Seeding failed:", err);
  process.exit(1);
}

const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => {
  console.log(`CaseCompass API listening on port ${port}`);
});
