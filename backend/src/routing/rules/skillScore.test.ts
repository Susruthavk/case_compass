import { describe, expect, it } from "vitest";
import type { AgentSkill } from "../types.js";
import { rankBySkill, scoreSkills } from "./skillScore.js";

// Same skills as data/seed/agent_skills.csv
const omar: AgentSkill[] = [{ skill: "replication", proficiency: 4 }, { skill: "kafka-integration", proficiency: 3 }];
const carla: AgentSkill[] = [{ skill: "replication", proficiency: 4 }, { skill: "kafka-integration", proficiency: 3 }];
const mei: AgentSkill[] = [{ skill: "replication", proficiency: 5 }, { skill: "backups", proficiency: 4 }];
const ben: AgentSkill[] = [{ skill: "ingestion", proficiency: 2 }, { skill: "backups", proficiency: 3 }];
const liam: AgentSkill[] = [{ skill: "upgrades", proficiency: 2 }, { skill: "ingestion", proficiency: 3 }];
const sofia: AgentSkill[] = [{ skill: "security-access", proficiency: 3 }, { skill: "billing", proficiency: 4 }];

describe("scoreSkills", () => {
  it("scores one required skill as proficiency out of 5", () => {
    expect(scoreSkills(["ingestion"], liam).score).toBeCloseTo(0.6);
    expect(scoreSkills(["ingestion"], ben).score).toBeCloseTo(0.4);
    expect(scoreSkills(["replication"], mei).score).toBeCloseTo(1);
  });

  it("scores a missing skill as 0", () => {
    expect(scoreSkills(["ingestion"], sofia).score).toBe(0);
  });

  it("averages over all required skills, so a partial match scores lower", () => {
    expect(scoreSkills(["replication", "kafka-integration"], omar).score).toBeCloseTo(0.7);
    expect(scoreSkills(["replication", "kafka-integration"], mei).score).toBeCloseTo(0.5); // replication 5, no kafka
  });

  it("ignores skills the case does not need", () => {
    expect(scoreSkills(["billing"], sofia).score).toBeCloseTo(0.8);
  });

  it("lists which required skills matched and which are missing", () => {
    const r = scoreSkills(["replication", "kafka-integration", "billing"], omar);
    expect(r.matched).toEqual([{ skill: "replication", proficiency: 4 }, { skill: "kafka-integration", proficiency: 3 }]);
    expect(r.missing).toEqual(["billing"]);
  });

  it("returns 0 when the case needs no skills", () => {
    expect(scoreSkills([], omar)).toEqual({ score: 0, matched: [], missing: [] });
  });
});

describe("rankBySkill", () => {
  const agents = [
    { agent_id: "ben", skills: ben },
    { agent_id: "sofia", skills: sofia },
    { agent_id: "liam", skills: liam },
  ];

  it("puts the best skill fit first (scenario S1: ingestion)", () => {
    const { ranked } = rankBySkill(agents, ["ingestion"], false);
    expect(ranked.map((r) => r.candidate.agent_id)).toEqual(["liam", "ben", "sofia"]);
  });

  it("keeps agents with no matching skill at the end when matches are not required", () => {
    const { ranked, excluded } = rankBySkill(agents, ["ingestion"], false);
    expect(excluded).toEqual([]);
    expect(ranked[2].candidate.agent_id).toBe("sofia");
    expect(ranked[2].score).toBe(0);
  });

  it("excludes agents with no matching skill, with a reason, when matches are required", () => {
    const { ranked, excluded } = rankBySkill(agents, ["ingestion"], true);
    expect(ranked.map((r) => r.candidate.agent_id)).toEqual(["liam", "ben"]);
    expect(excluded).toHaveLength(1);
    expect(excluded[0].candidate.agent_id).toBe("sofia");
    expect(excluded[0].reason).toMatch(/ingestion/);
  });

  it("keeps the original order for equal scores", () => {
    const tied = [
      { agent_id: "omar", skills: omar },
      { agent_id: "carla", skills: carla },
    ];
    const { ranked } = rankBySkill(tied, ["replication", "kafka-integration"], false);
    expect(ranked.map((r) => r.candidate.agent_id)).toEqual(["omar", "carla"]);
    const flipped = rankBySkill([...tied].reverse(), ["replication", "kafka-integration"], false);
    expect(flipped.ranked.map((r) => r.candidate.agent_id)).toEqual(["carla", "omar"]);
  });

  it("returns the score and matched skills for each ranked agent, for the routing record", () => {
    const { ranked } = rankBySkill([{ agent_id: "omar", skills: omar }], ["replication", "kafka-integration"], false);
    expect(ranked[0].score).toBeCloseTo(0.7);
    expect(ranked[0].matched).toHaveLength(2);
    expect(ranked[0].missing).toEqual([]);
  });

  it("handles an empty candidate list", () => {
    expect(rankBySkill([], ["ingestion"], false)).toEqual({ ranked: [], excluded: [] });
  });
});
