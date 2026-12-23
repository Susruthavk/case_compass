import { describe, expect, it } from "vitest";
import { buildRoutingRecord } from "./record.js";
import type { Decision, EngineCase } from "./engine.js";

const theCase: EngineCase = {
  case_id: "S2",
  received_at: new Date("2027-03-17T15:30:00Z"),
  severity: "sev1",
  required_skills: ["replication"],
  account_criticality: 5,
};

const assigned: Decision = {
  case_id: "S2",
  rules_version: "v1",
  target_level: "L2",
  outcome: "assigned",
  assigned_agent_id: "carla",
  used_fallback: false,
  notify: true,
  considered: [
    { agent_id: "omar", level: "L2", status: "excluded", reason: "On time off.", score: null },
    { agent_id: "carla", level: "L2", status: "winner", reason: "Won. Best skill score (0.80), no tie.", score: 0.8 },
    { agent_id: "ben", level: "L1", status: "not_in_pool", reason: "Eligible, but level L1 is not used.", score: null },
  ],
  summary: "1 eligible L2 agent at the target level. carla was chosen.",
};

const escalated: Decision = {
  case_id: "S4",
  rules_version: "v1",
  target_level: "L1",
  outcome: "escalated",
  assigned_agent_id: null,
  used_fallback: false,
  notify: false,
  considered: [{ agent_id: "ben", level: "L1", status: "excluded", reason: "Not allowed to take sev1 cases.", score: null }],
  summary: "No eligible L1 or L3 agents, so the case is marked for escalation.",
};

describe("buildRoutingRecord", () => {
  it("copies the ids, outcome, levels and version for an assigned case", () => {
    const row = buildRoutingRecord(assigned, theCase, "rec-1");
    expect(row).toMatchObject({
      record_id: "rec-1",
      case_id: "S2",
      outcome: "assigned",
      target_level: "L2",
      assigned_level: "L2",
      winner_agent_id: "carla",
      used_fallback: 0,
      rules_version: "v1",
    });
  });

  it("writes the received time in the database format, in UTC", () => {
    expect(buildRoutingRecord(assigned, theCase, "r").received_at).toBe("2027-03-17 15:30:00.000");
  });

  it("uses the summary as the explanation", () => {
    expect(buildRoutingRecord(assigned, theCase, "r").explanation).toBe(assigned.summary);
  });

  it("stores everyone who was considered as JSON that reads back the same", () => {
    const row = buildRoutingRecord(assigned, theCase, "r");
    expect(JSON.parse(row.candidates)).toEqual(assigned.considered);
  });

  it("stores the level that actually won, which differs from the target after a fallback", () => {
    const fellBack: Decision = {
      ...assigned,
      used_fallback: true,
      considered: [{ agent_id: "mei", level: "L3", status: "winner", reason: "Won.", score: 0.6 }],
      assigned_agent_id: "mei",
    };
    const row = buildRoutingRecord(fellBack, theCase, "r");
    expect(row.target_level).toBe("L2");
    expect(row.assigned_level).toBe("L3");
    expect(row.used_fallback).toBe(1);
  });

  it("records an escalation with no winner and no level", () => {
    const row = buildRoutingRecord(escalated, { ...theCase, case_id: "S4" }, "r");
    expect(row.outcome).toBe("escalated");
    expect(row.winner_agent_id).toBeNull();
    expect(row.assigned_level).toBe("none");
    expect(row.used_fallback).toBe(0);
  });
});
