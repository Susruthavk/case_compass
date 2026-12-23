import { beforeEach, describe, expect, it, vi } from "vitest";

// The database layer is replaced by fakes. The routing engine, the record builder and the
// webhook builder are the real ones, so this checks that the pieces fit together.
const fake = vi.hoisted(() => ({
  theCase: undefined as undefined | Record<string, unknown>,
  agents: [] as unknown[],
  load: {} as Record<string, number>,
  records: [] as unknown[],
  updates: [] as unknown[],
  waiting: [] as Array<{ case_id: string }>,
  failFor: undefined as undefined | string,
}));

vi.mock("./queries.js", () => ({
  getCase: async (id: string) => {
    if (id === fake.failFor) throw new Error("database is down");
    return fake.theCase ? { ...fake.theCase, case_id: id } : undefined;
  },
  listCases: async () => fake.waiting,
  listAgents: async () => fake.agents,
  loadByAgent: async () => fake.load,
  insertRoutingRecord: async (row: unknown) => { fake.records.push(row); },
  updateCaseRouting: async (...args: unknown[]) => { fake.updates.push(args); },
}));

const { routeCaseById, routeAllNew } = await import("./service.js");

const agent = (agent_id: string, over: Record<string, unknown> = {}) => ({
  agent_id,
  name: agent_id,
  email: `${agent_id}@example.com`,
  region: "EMEA",
  timezone: "Europe/Berlin",
  level: "L1",
  severities: ["sev1", "sev2", "sev3"],
  work_days: [1, 2, 3, 4, 5],
  work_start: "09:00",
  work_end: "17:00",
  skills: [{ skill: "ingestion", proficiency: 3 }],
  time_off: [],
  ...over,
});

// Monday 2027-03-15 14:30 UTC is 15:30 in Berlin
const savedCase = (over: Record<string, unknown> = {}) => ({
  case_id: "S1",
  account_id: "acc_03",
  account_name: "Cobalt Logistics",
  criticality: 2,
  severity: "sev3",
  required_skills: ["ingestion"],
  received_at: "2027-03-15T14:30:00.000Z",
  status: "new",
  assigned_agent_id: null,
  ...over,
});

beforeEach(() => {
  fake.theCase = savedCase();
  fake.agents = [agent("ben")];
  fake.load = {};
  fake.records.length = 0;
  fake.updates.length = 0;
  fake.waiting = [];
  fake.failFor = undefined;
});

describe("routeCaseById", () => {
  it("assigns the case, saves one record and updates the case", async () => {
    const send = vi.fn();
    const out = await routeCaseById("S1", send);
    expect(out.decision.outcome).toBe("assigned");
    expect(out.decision.assigned_agent_id).toBe("ben");
    expect(fake.records).toHaveLength(1);
    expect(fake.records[0]).toMatchObject({ case_id: "S1", outcome: "assigned", winner_agent_id: "ben", record_id: out.record_id });
    expect(fake.updates).toHaveLength(1);
    expect((fake.updates[0] as unknown[])[1]).toBe("assigned");
    expect((fake.updates[0] as unknown[])[2]).toBe("ben");
  });

  it("does not send a webhook for sev3", async () => {
    const send = vi.fn();
    const out = await routeCaseById("S1", send);
    expect(send).not.toHaveBeenCalled();
    expect(out.notification).toBeNull();
  });

  it("sends one webhook to the winner for sev1", async () => {
    fake.theCase = savedCase({ severity: "sev1" });
    const send = vi.fn(async (_payload: unknown) => ({ delivered: true, mocked: true as const }));
    const out = await routeCaseById("S1", send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ case_id: "S1", agent: { agent_id: "ben", email: "ben@example.com" } });
    expect(out.notification?.result.delivered).toBe(true);
  });

  it("escalates when nobody can take the case, saves the record and does not send a webhook", async () => {
    fake.theCase = savedCase({ severity: "sev1", criticality: 4 });
    const send = vi.fn();
    const out = await routeCaseById("S1", send);
    expect(out.decision.outcome).toBe("escalated");
    expect(fake.records[0]).toMatchObject({ outcome: "escalated", winner_agent_id: null });
    expect((fake.updates[0] as unknown[])[1]).toBe("needs_escalation");
    expect((fake.updates[0] as unknown[])[2]).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("uses the current load to break a tie", async () => {
    fake.agents = [agent("amy"), agent("ben")];
    fake.load = { amy: 3 };
    const out = await routeCaseById("S1", vi.fn());
    expect(out.decision.assigned_agent_id).toBe("ben");
  });

  it("keeps the decision when the webhook fails", async () => {
    fake.theCase = savedCase({ severity: "sev2" });
    const send = vi.fn(async (_payload: unknown): Promise<never> => { throw new Error("network down"); });
    const out = await routeCaseById("S1", send);
    expect(out.decision.outcome).toBe("assigned");
    expect(out.notification?.result).toMatchObject({ delivered: false, error: "network down" });
    expect(fake.records).toHaveLength(1);
  });

  it("returns 404 for an unknown case and saves nothing", async () => {
    fake.theCase = undefined;
    await expect(routeCaseById("nope", vi.fn())).rejects.toMatchObject({ status: 404, code: "not_found" });
    expect(fake.records).toHaveLength(0);
  });

  it("returns 409 when the case was already routed and saves nothing", async () => {
    fake.theCase = savedCase({ status: "assigned" });
    await expect(routeCaseById("S1", vi.fn())).rejects.toMatchObject({ status: 409, code: "already_routed" });
    expect(fake.records).toHaveLength(0);
  });

  it("returns 422 when the account is missing", async () => {
    fake.theCase = savedCase({ criticality: null });
    await expect(routeCaseById("S1", vi.fn())).rejects.toMatchObject({ status: 422, code: "unknown_account" });
  });
});

describe("routeAllNew", () => {
  it("routes every waiting case, oldest first, and counts them", async () => {
    fake.waiting = [{ case_id: "A" }, { case_id: "B" }];
    const out = await routeAllNew(vi.fn());
    expect(out).toEqual({ routed: 2, failed: 0 });
    expect(fake.records.map((r) => (r as { case_id: string }).case_id)).toEqual(["A", "B"]);
  });

  it("skips a case that fails and still routes the rest", async () => {
    fake.waiting = [{ case_id: "A" }, { case_id: "BAD" }, { case_id: "C" }];
    fake.failFor = "BAD";
    const out = await routeAllNew(vi.fn());
    expect(out).toEqual({ routed: 2, failed: 1 });
    expect(fake.records).toHaveLength(2);
  });

  it("does nothing when no case is waiting", async () => {
    expect(await routeAllNew(vi.fn())).toEqual({ routed: 0, failed: 0 });
  });
});
