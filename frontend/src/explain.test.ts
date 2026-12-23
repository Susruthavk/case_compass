import { describe, expect, it } from "vitest";
import { groupConsidered, verdictText, wasNotified } from "./explain";
import type { CaseDetail, Considered, RoutingRecord } from "./types";

const c = (agent_id: string, status: Considered["status"], score: number | null = null): Considered => ({
  agent_id, level: "L2", status, reason: `${agent_id} reason`, score,
});

describe("groupConsidered", () => {
  const list = [c("a", "ranked", 0.4), c("b", "winner", 0.8), c("c", "excluded"), c("d", "ranked", 0.6), c("e", "not_in_pool")];

  it("puts each agent in one group", () => {
    const g = groupConsidered(list);
    expect(g.winner?.agent_id).toBe("b");
    expect(g.excluded.map((x) => x.agent_id)).toEqual(["c"]);
    expect(g.otherLevel.map((x) => x.agent_id)).toEqual(["e"]);
  });

  it("sorts the agents who did not win by score, best first", () => {
    expect(groupConsidered(list).ranked.map((x) => x.agent_id)).toEqual(["d", "a"]);
  });

  it("has no winner when the case was escalated", () => {
    expect(groupConsidered([c("c", "excluded")]).winner).toBeUndefined();
  });
});

const caseItem = (over: Partial<CaseDetail> = {}): CaseDetail => ({
  case_id: "S2", account_id: "acc_08", account_name: "Harbor Bank", criticality: 5, severity: "sev1",
  required_skills: ["replication"], received_at: "2027-03-17T15:30:00.000Z", status: "assigned",
  assigned_agent_id: "carla_mendes", routing_records: [], ...over,
});
const record = (over: Partial<RoutingRecord> = {}): RoutingRecord => ({
  record_id: "r1", case_id: "S2", received_at: "", decided_at: "", outcome: "assigned", target_level: "L2",
  assigned_level: "L2", winner_agent_id: "carla_mendes", used_fallback: false, candidates: [], explanation: "", rules_version: "v1", ...over,
});
const nameOf = (id: string) => (id === "carla_mendes" ? "Carla Mendes" : id);

describe("verdictText", () => {
  it("names the agent who got the case", () => {
    expect(verdictText(caseItem(), record(), nameOf)).toBe("Case S2 went to Carla Mendes.");
  });
  it("says a person is needed when the case was escalated", () => {
    expect(verdictText(caseItem({ status: "needs_escalation" }), record({ outcome: "escalated", winner_agent_id: null }), nameOf))
      .toBe("Case S2 needs a person: nobody could take it.");
  });
  it("says so when a case has not been routed yet", () => {
    expect(verdictText(caseItem({ status: "new" }), undefined, nameOf)).toBe("Case S2 is waiting to be routed.");
  });
});

describe("wasNotified", () => {
  it("is true for an assigned Sev 1 or Sev 2 case", () => {
    expect(wasNotified(caseItem({ severity: "sev1" }), record())).toBe(true);
    expect(wasNotified(caseItem({ severity: "sev2" }), record())).toBe(true);
  });
  it("is false for Sev 3, and for escalated cases", () => {
    expect(wasNotified(caseItem({ severity: "sev3" }), record())).toBe(false);
    expect(wasNotified(caseItem(), record({ outcome: "escalated", winner_agent_id: null }))).toBe(false);
  });
});
