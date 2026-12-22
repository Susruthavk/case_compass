import { createClient } from "@clickhouse/client";

export const db = createClient({
  url: process.env.CLICKHOUSE_URL ?? "http://localhost:8123",
  database: process.env.CLICKHOUSE_DB ?? "case_compass",
  username: process.env.CLICKHOUSE_USER ?? "compass",
  password: process.env.CLICKHOUSE_PASSWORD ?? "compass_dev",
});

export async function ping(): Promise<boolean> {
  const result = await db.ping();
  return result.success;
}
