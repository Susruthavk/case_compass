import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The database layer is replaced by fakes, so these tests check the HTTP behaviour only:
// status codes, error format and what gets saved. The SQL itself is tested against ClickHouse.
const fake = vi.hoisted(() => ({
  accounts: [{ account_id: "acc_08", name: "Harbor Bank", criticality: 5 }],
  skills: [{ skill: "replication", description: "" }],
  inserted: [] as unknown[],
  existing: new Set<string>(),
}));

vi.mock("./db.js", () => ({ db: {}, ping: async () => true }));
vi.mock("./queries.js", () => ({
  listSkills: async () => fake.skills,
  listAccounts: async () => fake.accounts,
  listAgents: async () => [{
    agent_id: "omar_haddad", name: "Omar Haddad", email: "o@x.com", region: "EMEA", timezone: "Europe/Berlin", level: "L2",
    severities: ["sev1"], work_days: [1, 2, 3, 4, 5], work_start: "09:00", work_end: "17:00", skills: [], time_off: [],
  }],
  listCases: async () => [],
  getCase: async (id: string) => (["C-1", "boom"].includes(id) ? { case_id: id, status: "new" } : undefined),
  listRoutingRecords: async () => [],
  caseExists: async (id: string) => fake.existing.has(id),
  insertCase: async (input: unknown) => { fake.inserted.push(input); return "C-1"; },
  reportOutcomes: async () => [{ target_level: "L2", cases: 4, assigned: 3, escalated: 1, fallback_used: 1, escalation_rate: 0.25 }],
  reportWorkload: async () => [{ agent_id: "carla_mendes", name: "Carla Mendes", level: "L2", region: "AMER", cases: 3, urgent_cases: 2 }],
  reportEscalations: async () => [{ case_id: "S3", severity: "sev2", account_id: "acc_06", account_name: "Falcon Telecom", criticality: 4, target_level: "L2", received_at: "2027-03-19T21:30:00.000Z", explanation: "No eligible L2 or L3 agents." }],
}));

vi.mock("./service.js", async () => {
  const { RoutingError } = await import("./routing/errors.js");
  return {
    routeCaseById: async (id: string) => {
      if (id === "nope") throw new RoutingError(404, "not_found", `No case "${id}"`);
      if (id === "done") throw new RoutingError(409, "already_routed", `Case "${id}" is already assigned`);
      if (id === "boom") throw new Error("engine exploded");
      return { decision: { outcome: "assigned", assigned_agent_id: "omar_haddad" }, record_id: "r1", notification: null };
    },
  };
});

const { createApp } = await import("./app.js");

let server: Server;
let base: string;
beforeAll(async () => {
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });
beforeEach(() => { fake.inserted.length = 0; fake.existing.clear(); });

const post = (body: unknown, raw = false) =>
  fetch(`${base}/api/cases`, { method: "POST", headers: { "Content-Type": "application/json" }, body: raw ? (body as string) : JSON.stringify(body) });

describe("POST /api/cases", () => {
  const good = { account_id: "acc_08", severity: "sev1", required_skills: ["replication"] };

  it("creates a case and returns 201", async () => {
    const res = await post(good);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ case_id: "C-1", routing: { decision: { outcome: "assigned" } } });
    expect(fake.inserted).toHaveLength(1);
  });

  it("returns 400 with field messages and saves nothing", async () => {
    const res = await post({ ...good, severity: "sev9" });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("validation_failed");
    expect(body.details[0].field).toBe("severity");
    expect(fake.inserted).toHaveLength(0);
  });

  it("returns 400 for an unknown account", async () => {
    const res = await post({ ...good, account_id: "nope" });
    expect(res.status).toBe(400);
    expect((await res.json()).details[0].field).toBe("account_id");
  });

  it("returns 400 for broken JSON, as JSON", async () => {
    const res = await post("{not json", true);
    expect(res.status).toBe(400);
    expect((await res.json()).details[0].field).toBe("body");
  });

  it("returns 409 if the case id is taken", async () => {
    fake.existing.add("S1");
    const res = await post({ ...good, case_id: "S1" });
    expect(res.status).toBe(409);
    expect(fake.inserted).toHaveLength(0);
  });
});

describe("POST /api/cases/:id/route", () => {
  const route = (id: string) => fetch(`${base}/api/cases/${id}/route`, { method: "POST" });

  it("routes a case and returns the decision", async () => {
    const res = await route("C-1");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ case_id: "C-1", routing: { record_id: "r1" } });
  });

  it("returns 404 for an unknown case", async () => {
    const res = await route("nope");
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("not_found");
  });

  it("returns 409 when the case was already routed", async () => {
    const res = await route("done");
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("already_routed");
  });
});

describe("manager reports", () => {
  it("GET /api/reports/outcomes returns numbers per target level", async () => {
    const body = await (await fetch(`${base}/api/reports/outcomes`)).json();
    expect(body[0]).toMatchObject({ target_level: "L2", cases: 4, escalation_rate: 0.25 });
  });

  it("GET /api/reports/workload returns cases per agent", async () => {
    const body = await (await fetch(`${base}/api/reports/workload`)).json();
    expect(body[0]).toMatchObject({ agent_id: "carla_mendes", cases: 3, urgent_cases: 2 });
  });

  it("GET /api/reports/escalations lists the cases that need a person", async () => {
    const body = await (await fetch(`${base}/api/reports/escalations`)).json();
    expect(body[0]).toMatchObject({ case_id: "S3", severity: "sev2" });
  });
});

describe("read endpoints", () => {
  it("GET /api/cases/:id returns 404 for an unknown case", async () => {
    const res = await fetch(`${base}/api/cases/nope`);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("not_found");
  });

  it("GET /api/cases/:id includes routing records", async () => {
    const body = await (await fetch(`${base}/api/cases/C-1`)).json();
    expect(body.routing_records).toEqual([]);
  });

  it("GET /api/availability shows each agent's local time", async () => {
    const body = await (await fetch(`${base}/api/availability?at=2027-03-17T15:30:00Z`)).json();
    expect(body.at).toBe("2027-03-17T15:30:00.000Z");
    expect(body.agents[0]).toMatchObject({ agent_id: "omar_haddad", local_time: "16:30", local_weekday: 3 });
  });

  it("GET /api/availability rejects a bad date", async () => {
    const res = await fetch(`${base}/api/availability?at=tomorrow`);
    expect(res.status).toBe(400);
  });

  it("unknown API paths return JSON 404", async () => {
    const res = await fetch(`${base}/api/nothing`);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("not_found");
  });
});
