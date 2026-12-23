import { describe, expect, it } from "vitest";
import { makeAgentId, validateAgent, validateSkill } from "./agentValidation.js";

const known = { skills: new Set(["billing", "replication", "ingestion"]) };
const good = {
  name: "Liam O'Connor",
  email: "liam@example.com",
  region: "APAC",
  timezone: "Australia/Sydney",
  level: "L1",
  severities: ["sev2", "sev3"],
  work_days: [5, 1, 3, 2, 4],
  work_start: "08:00",
  work_end: "16:00",
  skills: [{ skill: "billing", proficiency: 4 }],
};

const problemsOf = (input: unknown, forcedId?: string) => {
  const r = validateAgent(input, known, forcedId);
  if (r.ok) throw new Error("expected validation to fail");
  return r.problems;
};
const fieldsOf = (input: unknown, forcedId?: string) => problemsOf(input, forcedId).map((p) => p.field);

describe("validateAgent", () => {
  it("accepts a valid agent, makes the id from the name and sorts the work days", () => {
    const r = validateAgent(good, known);
    expect(r.ok && r.value.agent_id).toBe("liam_oconnor");
    expect(r.ok && r.value.work_days).toEqual([1, 2, 3, 4, 5]);
  });

  it("uses the agent_id from the body when one is given", () => {
    const r = validateAgent({ ...good, agent_id: "liam_2" }, known);
    expect(r.ok && r.value.agent_id).toBe("liam_2");
  });

  it("lets an overnight shift through (end earlier than start)", () => {
    expect(validateAgent({ ...good, work_start: "22:00", work_end: "06:00" }, known).ok).toBe(true);
  });

  it("accepts an agent with no skills yet", () => {
    expect(validateAgent({ ...good, skills: [] }, known).ok).toBe(true);
  });

  it("rejects a time zone that does not exist", () => {
    expect(fieldsOf({ ...good, timezone: "Mars/Base" })).toEqual(["timezone"]);
  });

  it("rejects a bad region, level, email and clock time", () => {
    const fields = fieldsOf({ ...good, region: "LATAM", level: "L9", email: "not an email", work_start: "8am" });
    expect(fields).toEqual(expect.arrayContaining(["region", "level", "email", "work_start"]));
  });

  it("rejects empty severities and empty work days", () => {
    expect(fieldsOf({ ...good, severities: [], work_days: [] })).toEqual(expect.arrayContaining(["severities", "work_days"]));
  });

  it("rejects an unknown severity", () => {
    expect(fieldsOf({ ...good, severities: ["sev9"] })).toEqual(["severities.0"]);
  });

  it("rejects work days outside 1 to 7 and repeated days", () => {
    expect(fieldsOf({ ...good, work_days: [0, 8] })).toEqual(["work_days.0", "work_days.1"]);
    expect(problemsOf({ ...good, work_days: [1, 1] })[0].message).toMatch(/once/);
  });

  it("rejects a shift that starts and ends at the same time", () => {
    expect(fieldsOf({ ...good, work_start: "09:00", work_end: "09:00" })).toEqual(["work_end"]);
  });

  it("rejects proficiency outside 1 to 5", () => {
    expect(fieldsOf({ ...good, skills: [{ skill: "billing", proficiency: 6 }] })).toEqual(["skills.0.proficiency"]);
  });

  it("rejects a skill that is not in the catalogue, and repeated skills", () => {
    expect(problemsOf({ ...good, skills: [{ skill: "cooking", proficiency: 3 }] })[0].message).toMatch(/not in the skill catalogue: cooking/);
    const twice = { ...good, skills: [{ skill: "billing", proficiency: 3 }, { skill: "billing", proficiency: 4 }] };
    expect(problemsOf(twice)[0].message).toMatch(/once/);
  });

  it("returns every problem together, not one at a time", () => {
    expect(problemsOf({ ...good, region: "x", timezone: "nope", severities: [] }).length).toBeGreaterThanOrEqual(3);
  });

  it("when editing, the id in the URL wins and a different body id is an error", () => {
    const ok = validateAgent(good, known, "liam_oconnor");
    expect(ok.ok && ok.value.agent_id).toBe("liam_oconnor");
    expect(fieldsOf({ ...good, agent_id: "someone_else" }, "liam_oconnor")).toEqual(["agent_id"]);
  });

  it("rejects a body that is not an object", () => {
    expect(validateAgent("hello", known).ok).toBe(false);
    expect(validateAgent(null, known).ok).toBe(false);
  });
});

describe("makeAgentId", () => {
  it("lowercases, drops punctuation and joins words with underscores", () => {
    expect(makeAgentId("Liam O'Connor")).toBe("liam_oconnor");
    expect(makeAgentId("  Mei  Tanaka ")).toBe("mei_tanaka");
  });
});

describe("validateSkill", () => {
  it("accepts a kebab case name and defaults the description to empty", () => {
    expect(validateSkill({ skill: "query-performance" })).toEqual({ ok: true, value: { skill: "query-performance", description: "" } });
  });

  it("rejects names with capitals, spaces or leading dashes", () => {
    for (const bad of ["Billing", "kafka integration", "-x", "x-"]) {
      expect(validateSkill({ skill: bad }).ok).toBe(false);
    }
  });

  it("when editing, takes the name from the URL", () => {
    const r = validateSkill({ description: "New text" }, "billing");
    expect(r).toEqual({ ok: true, value: { skill: "billing", description: "New text" } });
    expect(validateSkill({ skill: "other", description: "x" }, "billing").ok).toBe(false);
  });
});
