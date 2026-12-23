import { describe, expect, it } from "vitest";
import { routeCase, type EngineAgent, type EngineCase } from "./engine.js";
import { ROUTING_CONFIG } from "./config.js";

const weekdays = [1, 2, 3, 4, 5];
const dayShift = (timezone: string) => ({ timezone, work_days: weekdays, work_start: "09:00", work_end: "17:00" });

const agent = (agent_id: string, level: EngineAgent["level"], over: Partial<EngineAgent> = {}): EngineAgent => ({
  agent_id,
  name: agent_id,
  level,
  skills: [{ skill: "ingestion", proficiency: 3 }],
  severities: ["sev1", "sev2", "sev3"],
  shift: dayShift("Europe/Berlin"),
  time_off: [],
  ...over,
});

// Monday 2027-03-15 14:30 UTC = 15:30 in Berlin, 01:30 Tuesday in Sydney
const theCase = (over: Partial<EngineCase> = {}): EngineCase => ({
  case_id: "c1",
  received_at: new Date("2027-03-15T14:30:00Z"),
  severity: "sev3",
  required_skills: ["ingestion"],
  account_criticality: 2,
  ...over,
});

const find = (d: ReturnType<typeof routeCase>, id: string) => d.considered.find((x) => x.agent_id === id)!;

describe("routeCase", () => {
  it("assigns a working L1 agent and records the version and target level", () => {
    const d = routeCase(theCase(), [agent("ben", "L1")], {});
    expect(d.outcome).toBe("assigned");
    expect(d.assigned_agent_id).toBe("ben");
    expect(d.target_level).toBe("L1");
    expect(d.rules_version).toBe(ROUTING_CONFIG.rulesVersion);
    expect(d.used_fallback).toBe(false);
  });

  it("picks the agent with the best skill fit", () => {
    const agents = [
      agent("ben", "L1", { skills: [{ skill: "ingestion", proficiency: 2 }] }),
      agent("liam", "L1", { skills: [{ skill: "ingestion", proficiency: 4 }] }),
    ];
    const d = routeCase(theCase(), agents, {});
    expect(d.assigned_agent_id).toBe("liam");
    expect(find(d, "ben").status).toBe("ranked");
    expect(find(d, "liam").status).toBe("winner");
    expect(find(d, "liam").score).toBeCloseTo(0.8);
  });

  it("excludes an agent outside their shift, using their own time zone", () => {
    // 14:30 UTC is 01:30 in Sydney, so a Sydney day shift agent is not working
    const agents = [
      agent("syd", "L1", { shift: dayShift("Australia/Sydney"), skills: [{ skill: "ingestion", proficiency: 5 }] }),
      agent("ber", "L1", { skills: [{ skill: "ingestion", proficiency: 1 }] }),
    ];
    const d = routeCase(theCase(), agents, {});
    expect(d.assigned_agent_id).toBe("ber");
    expect(find(d, "syd").status).toBe("excluded");
    expect(find(d, "syd").reason).toMatch(/not working/i);
  });

  it("counts an overnight shift that is active in the agent's local night", () => {
    const night = { timezone: "Australia/Sydney", work_days: weekdays, work_start: "22:00", work_end: "06:00" };
    const d = routeCase(theCase(), [agent("liam", "L1", { shift: night })], {});
    expect(d.assigned_agent_id).toBe("liam");
  });

  it("excludes an agent on time off", () => {
    const off = [{ start_at: "2027-03-15T00:00:00Z", end_at: "2027-03-16T00:00:00Z" }];
    const d = routeCase(theCase(), [agent("ben", "L1", { time_off: off }), agent("amy", "L1")], {});
    expect(d.assigned_agent_id).toBe("amy");
    expect(find(d, "ben").status).toBe("excluded");
    expect(find(d, "ben").reason).toMatch(/time off/i);
  });

  it("excludes an agent who is not allowed the severity, including an empty list", () => {
    const agents = [agent("ben", "L1", { severities: ["sev3"] }), agent("tunde", "L1", { severities: [] }), agent("amy", "L1")];
    const d = routeCase(theCase({ severity: "sev1" }), agents, {});
    expect(d.assigned_agent_id).toBe("amy");
    expect(find(d, "ben").reason).toMatch(/sev1/);
    expect(find(d, "tunde").status).toBe("excluded");
  });

  it("sends a criticality 5 account to L2 and leaves L1 agents out of the pool", () => {
    const agents = [
      agent("ben", "L1", { skills: [{ skill: "ingestion", proficiency: 5 }] }),
      agent("carla", "L2", { skills: [{ skill: "ingestion", proficiency: 1 }] }),
    ];
    const d = routeCase(theCase({ account_criticality: 5 }), agents, {});
    expect(d.target_level).toBe("L2");
    expect(d.assigned_agent_id).toBe("carla");
    expect(find(d, "ben").status).toBe("not_in_pool");
  });

  it("falls back to L3 when nobody at the target level is eligible", () => {
    const agents = [agent("ben", "L1"), agent("mei", "L3")];
    const d = routeCase(theCase({ account_criticality: 4 }), agents, {});
    expect(d.outcome).toBe("assigned");
    expect(d.assigned_agent_id).toBe("mei");
    expect(d.used_fallback).toBe(true);
    expect(d.summary).toMatch(/fell back/i);
  });

  it("escalates instead of leaving the case unassigned, and still lists everyone", () => {
    const agents = [agent("ben", "L1"), agent("syd", "L2", { shift: dayShift("Australia/Sydney") })];
    const d = routeCase(theCase({ account_criticality: 4, severity: "sev1" }), agents, {});
    expect(d.outcome).toBe("escalated");
    expect(d.assigned_agent_id).toBeNull();
    expect(d.notify).toBe(false);
    expect(d.summary).toMatch(/escalation/i);
    expect(d.considered).toHaveLength(2);
    expect(d.considered.some((x) => x.status === "winner")).toBe(false);
  });

  it("escalates when there are no agents at all", () => {
    const d = routeCase(theCase(), [], {});
    expect(d.outcome).toBe("escalated");
    expect(d.considered).toEqual([]);
  });

  it("breaks a skill tie with the least loaded agent and says so", () => {
    const d = routeCase(theCase(), [agent("a", "L1"), agent("b", "L1")], { a: 2, b: 1 });
    expect(d.assigned_agent_id).toBe("b");
    expect(find(d, "b").reason).toMatch(/least loaded/i);
    expect(find(d, "a").status).toBe("ranked");
  });

  it("notifies for sev1 and sev2 when assigned, not for sev3", () => {
    const agents = [agent("ben", "L1")];
    expect(routeCase(theCase({ severity: "sev1" }), agents, {}).notify).toBe(true);
    expect(routeCase(theCase({ severity: "sev2" }), agents, {}).notify).toBe(true);
    expect(routeCase(theCase({ severity: "sev3" }), agents, {}).notify).toBe(false);
  });

  it("lists every agent exactly once and exactly one winner when assigned", () => {
    const agents = [agent("a", "L1"), agent("b", "L1"), agent("c", "L2"), agent("d", "L1", { severities: [] })];
    const d = routeCase(theCase(), agents, {});
    expect(d.considered.map((x) => x.agent_id)).toEqual(["a", "b", "c", "d"]);
    expect(d.considered.filter((x) => x.status === "winner")).toHaveLength(1);
    for (const x of d.considered) expect(x.reason.length).toBeGreaterThan(0);
  });

  it("keeps an agent with no matching skill when requireSkillMatch is false", () => {
    const only = agent("ben", "L1", { skills: [{ skill: "kafka-integration", proficiency: 5 }] });
    const d = routeCase(theCase(), [only], {});
    expect(d.assigned_agent_id).toBe("ben");
    expect(find(d, "ben").score).toBe(0);
  });

  it("leaves out agents with no matching skill when requireSkillMatch is true, and escalates if nobody is left", () => {
    const strict = { ...ROUTING_CONFIG, requireSkillMatch: true };
    const noSkill = agent("ben", "L1", { skills: [{ skill: "kafka-integration", proficiency: 5 }] });
    const d = routeCase(theCase(), [noSkill], {}, strict);
    expect(d.outcome).toBe("escalated");
    expect(find(d, "ben").status).toBe("excluded");
    expect(find(d, "ben").reason).toMatch(/none of the required/i);
    const d2 = routeCase(theCase(), [noSkill, agent("amy", "L1")], {}, strict);
    expect(d2.assigned_agent_id).toBe("amy");
  });

  it("throws for a criticality outside 0 to 5", () => {
    expect(() => routeCase(theCase({ account_criticality: 9 }), [agent("ben", "L1")], {})).toThrow();
  });

  it("gives the same answer when run twice on the same input", () => {
    const agents = [agent("a", "L1"), agent("b", "L1")];
    expect(routeCase(theCase(), agents, { a: 1, b: 1 })).toEqual(routeCase(theCase(), agents, { a: 1, b: 1 }));
  });
  it("names the weekday when an agent is off that day, even if the clock time is inside their shift", () => {
    // Friday 2027-03-19 21:30 UTC is 14:30 in Los Angeles. This agent works Monday to Thursday.
    const monToThu = { timezone: "America/Los_Angeles", work_days: [1, 2, 3, 4], work_start: "07:00", work_end: "17:00" };
    const d = routeCase(theCase({ received_at: new Date("2027-03-19T21:30:00Z") }), [agent("carla", "L1", { shift: monToThu })], {});
    expect(d.outcome).toBe("escalated");
    expect(find(d, "carla").reason).toMatch(/Fri 14:30/);
    expect(find(d, "carla").reason).toMatch(/Mon, Tue, Wed, Thu/);
  });

  it("explains why an eligible fallback level agent was not used", () => {
    const d = routeCase(theCase({ account_criticality: 4 }), [agent("carla", "L2"), agent("mei", "L3")], {});
    expect(d.assigned_agent_id).toBe("carla");
    expect(find(d, "mei").status).toBe("not_in_pool");
    expect(find(d, "mei").reason).toMatch(/only used when no L2 agent/);
  });

  it("says plainly when an agent has no matching skill", () => {
    const noSkill = agent("sofia", "L1", { skills: [{ skill: "kafka-integration", proficiency: 5 }] });
    const d = routeCase(theCase(), [agent("ben", "L1"), noSkill], {});
    expect(d.assigned_agent_id).toBe("ben");
    expect(find(d, "sofia").reason).toMatch(/No matching skill/);
  });
});
