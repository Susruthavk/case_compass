import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The database layer is replaced by fakes, so these tests check the HTTP behaviour only:
// status codes, error format and what gets saved. The SQL itself is tested against ClickHouse.
const fake = vi.hoisted(() => ({
  accounts: [{ account_id: "acc_08", name: "Harbor Bank", criticality: 5 }],
  skills: [{ skill: "replication", description: "" }, { skill: "billing", description: "" }],
  inserted: [] as unknown[],
  existing: new Set<string>(),
  savedAgents: [] as { agent: unknown; removed: string[] }[],
  savedSkills: [] as unknown[],
}));

const omar = vi.hoisted(() => ({
  agent_id: "omar_haddad", name: "Omar Haddad", email: "o@x.com", region: "EMEA", timezone: "Europe/Berlin", level: "L2",
  severities: ["sev1"], work_days: [1, 2, 3, 4, 5], work_start: "09:00", work_end: "17:00",
  skills: [{ skill: "replication", proficiency: 5 }, { skill: "billing", proficiency: 2 }], time_off: [],
}));

vi.mock("./db.js", () => ({ db: {}, ping: async () => true }));
vi.mock("./queries.js", () => ({
  listSkills: async () => fake.skills,
  listAccounts: async () => fake.accounts,
  listAgents: async () => [omar],
  getAgent: async (id: string) => (id === "omar_haddad" ? omar : undefined),
  saveAgent: async (agent: unknown, removed: string[] = []) => { fake.savedAgents.push({ agent, removed }); },
  saveSkill: async (skill: unknown) => { fake.savedSkills.push(skill); },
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
beforeEach(() => {
  fake.inserted.length = 0; fake.existing.clear(); fake.savedAgents.length = 0; fake.savedSkills.length = 0;
});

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

  it("GET /api/availability says who is working and who is on time off, using the routing rules", async () => {
    const wed = await (await fetch(`${base}/api/availability?at=2027-03-17T15:30:00Z`)).json();
    expect(wed.agents[0]).toMatchObject({ working_now: true, on_time_off: false });
    const night = await (await fetch(`${base}/api/availability?at=2027-03-17T20:30:00Z`)).json();
    expect(night.agents[0]).toMatchObject({ working_now: false });
  });

  it("allows PUT from the browser (CORS preflight)", async () => {
    const res = await fetch(`${base}/api/agents/omar_haddad`, { method: "OPTIONS" });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-methods")).toContain("PUT");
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

const send = (method: string, path: string, body: unknown) =>
  fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const newAgent = {
  name: "Tunde Bakare", email: "tunde@example.com", region: "EMEA", timezone: "Europe/London", level: "L1",
  severities: ["sev3"], work_days: [1, 2, 3, 4, 5], work_start: "09:00", work_end: "17:00",
  skills: [{ skill: "billing", proficiency: 3 }],
};

describe("POST /api/agents", () => {
  it("creates an agent, makes the id from the name and returns 201", async () => {
    const res = await send("POST", "/agents", newAgent);
    expect(res.status).toBe(201);
    expect(fake.savedAgents).toHaveLength(1);
    expect(fake.savedAgents[0].agent).toMatchObject({ agent_id: "tunde_bakare", level: "L1" });
    expect(fake.savedAgents[0].removed).toEqual([]);
  });

  it("returns 400 with every problem and saves nothing", async () => {
    const res = await send("POST", "/agents", { ...newAgent, region: "LATAM", timezone: "Mars/Base" });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("validation_failed");
    expect(body.details.map((d: { field: string }) => d.field)).toEqual(["region", "timezone"]);
    expect(fake.savedAgents).toHaveLength(0);
  });

  it("returns 400 for a skill that is not in the catalogue", async () => {
    const res = await send("POST", "/agents", { ...newAgent, skills: [{ skill: "cooking", proficiency: 3 }] });
    expect(res.status).toBe(400);
    expect((await res.json()).details[0].field).toBe("skills");
  });

  it("returns 409 if the agent id is taken", async () => {
    const res = await send("POST", "/agents", { ...newAgent, agent_id: "omar_haddad" });
    expect(res.status).toBe(409);
    expect(fake.savedAgents).toHaveLength(0);
  });
});

describe("PUT /api/agents/:id", () => {
  const edited = { ...newAgent, name: "Omar Haddad", level: "L3", skills: [{ skill: "replication", proficiency: 4 }] };

  it("edits an agent and tells the store which skills were taken away", async () => {
    const res = await send("PUT", "/agents/omar_haddad", edited);
    expect(res.status).toBe(200);
    expect(fake.savedAgents[0].agent).toMatchObject({ agent_id: "omar_haddad", level: "L3" });
    expect(fake.savedAgents[0].removed).toEqual(["billing"]);
  });

  it("returns 404 for an unknown agent", async () => {
    const res = await send("PUT", "/agents/nobody", edited);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("not_found");
  });

  it("returns 400 when the body names a different agent", async () => {
    const res = await send("PUT", "/agents/omar_haddad", { ...edited, agent_id: "someone_else" });
    expect(res.status).toBe(400);
    expect(fake.savedAgents).toHaveLength(0);
  });

  it("returns 400 for invalid fields and saves nothing", async () => {
    const res = await send("PUT", "/agents/omar_haddad", { ...edited, severities: [] });
    expect(res.status).toBe(400);
    expect(fake.savedAgents).toHaveLength(0);
  });
});

describe("skills", () => {
  it("POST /api/skills adds a new skill", async () => {
    const res = await send("POST", "/skills", { skill: "kafka-integration", description: "Kafka engine" });
    expect(res.status).toBe(201);
    expect(fake.savedSkills).toEqual([{ skill: "kafka-integration", description: "Kafka engine" }]);
  });

  it("POST /api/skills returns 409 for a skill that exists and 400 for a bad name", async () => {
    expect((await send("POST", "/skills", { skill: "billing" })).status).toBe(409);
    expect((await send("POST", "/skills", { skill: "Not Valid" })).status).toBe(400);
    expect(fake.savedSkills).toHaveLength(0);
  });

  it("PUT /api/skills/:skill changes the description", async () => {
    const res = await send("PUT", "/skills/billing", { description: "Plans and invoices" });
    expect(res.status).toBe(200);
    expect(fake.savedSkills).toEqual([{ skill: "billing", description: "Plans and invoices" }]);
  });

  it("PUT /api/skills/:skill returns 404 for an unknown skill", async () => {
    expect((await send("PUT", "/skills/nope", { description: "x" })).status).toBe(404);
  });
});
