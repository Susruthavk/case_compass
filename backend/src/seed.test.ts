import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv.js";
import { loadSeedFiles, parseSeed, splitList, toClickHouseDateTime } from "./seed.js";

describe("parseCsv", () => {
  it("reads a header and rows", () => {
    expect(parseCsv("a,b\n1,2\n3,4\n")).toEqual([
      { a: "1", b: "2" },
      { a: "3", b: "4" },
    ]);
  });

  it("handles quoted commas, doubled quotes and Windows line endings", () => {
    const rows = parseCsv('name,note\r\n"Park, Ada","said ""hi"""\r\n');
    expect(rows).toEqual([{ name: "Park, Ada", note: 'said "hi"' }]);
  });

  it("keeps empty fields", () => {
    expect(parseCsv("a,b,c\n1,,3\n")).toEqual([{ a: "1", b: "", c: "3" }]);
  });

  it("rejects a row with the wrong number of fields", () => {
    expect(() => parseCsv("a,b\n1,2,3\n")).toThrow(/row 2/);
  });
});

describe("helpers", () => {
  it("splits pipe lists and treats empty as an empty list", () => {
    expect(splitList("sev1|sev2")).toEqual(["sev1", "sev2"]);
    expect(splitList("")).toEqual([]);
  });

  it("converts UTC timestamps for ClickHouse and rejects other formats", () => {
    expect(toClickHouseDateTime("2027-03-15T04:00:00Z")).toBe("2027-03-15 04:00:00.000");
    expect(() => toClickHouseDateTime("2027-03-15 04:00")).toThrow();
    expect(() => toClickHouseDateTime("2027-03-15T04:00:00+01:00")).toThrow();
  });
});

describe("seed files in data/seed", () => {
  const seed = loadSeedFiles();

  it("has the expected number of rows", () => {
    expect(seed.agents).toHaveLength(10);
    expect(seed.skills).toHaveLength(8);
    expect(seed.agent_skills).toHaveLength(20);
    expect(seed.time_off).toHaveLength(4);
    expect(seed.accounts.length).toBeGreaterThanOrEqual(8);
  });

  it("applies the cleaning decisions from docs/data_issues.md", () => {
    const agent = (id: string) => seed.agents.find((a) => a.agent_id === id)!;
    expect(agent("sofia_lindqvist").timezone).toBe("Europe/Berlin"); // CET replaced
    expect(agent("tunde_bakare").severities).toEqual([]); // empty stays empty, excluded from routing
    expect(agent("dev_raman").email).toBe("dev.raman@example.com"); // lowercased
    expect(agent("arjun_nair").work_days).toEqual([7, 1, 2, 3, 4]); // Sun to Thu kept
    expect(agent("liam_oconnor").work_end < agent("liam_oconnor").work_start).toBe(true); // overnight kept
    expect(agent("carla_mendes").work_days).toEqual([1, 2, 3, 4]); // Mon to Thu kept

    const skill = (id: string, name: string) =>
      seed.agent_skills.find((s) => s.agent_id === id && s.skill === name);
    expect(skill("carla_mendes", "kafka-integration")?.proficiency).toBe(3); // kafka renamed
    expect(skill("arjun_nair", "security-access")?.proficiency).toBe(5); // 6 capped to 5
  });

  it("stores time off in UTC with an exclusive end", () => {
    const off = (id: string) => seed.time_off.find((t) => t.agent_id === id)!;
    expect(off("omar_haddad").start_at).toBe("2027-03-17 11:00:00.000"); // 12:00 Berlin, UTC+1
    expect(off("omar_haddad").end_at).toBe("2027-03-17 16:00:00.000");
    expect(off("ada_park").end_at).toBe("2027-03-20 04:00:00.000"); // end of 19 March, New York (UTC-4)
    expect(off("dev_raman").start_at).toBe("2027-03-15 04:00:00.000"); // swapped dates read as 15 to 19
  });

  it("covers every criticality level from 0 to 5 in accounts", () => {
    const levels = new Set(seed.accounts.map((a) => a.criticality));
    for (const c of [0, 1, 2, 3, 4, 5]) expect(levels.has(c)).toBe(true);
  });
});

describe("parseSeed validation", () => {
  const good = {
    agents:
      "agent_id,name,email,region,timezone,level,severities,work_days,work_start,work_end\n" +
      "a1,A One,a1@example.com,AMER,America/New_York,L1,sev1,1|2,09:00,17:00\n",
    skills: "skill,description\nbilling,Plans\n",
    agent_skills: "agent_id,skill,proficiency\na1,billing,3\n",
    time_off: "time_off_id,agent_id,start_at,end_at,note\nto1,a1,2027-03-15T00:00:00Z,2027-03-16T00:00:00Z,x\n",
    accounts: "account_id,name,criticality\nacc1,Acme,3\n",
  };

  it("accepts a valid set", () => {
    expect(parseSeed(good).agents).toHaveLength(1);
  });

  it("rejects proficiency outside 1 to 5", () => {
    expect(() => parseSeed({ ...good, agent_skills: "agent_id,skill,proficiency\na1,billing,6\n" })).toThrow(/proficiency/);
  });

  it("rejects a skill that is not in the catalogue", () => {
    expect(() => parseSeed({ ...good, agent_skills: "agent_id,skill,proficiency\na1,kafka,3\n" })).toThrow(/catalogue/);
  });

  it("rejects time off that ends before it starts", () => {
    const bad = "time_off_id,agent_id,start_at,end_at,note\nto1,a1,2027-03-19T00:00:00Z,2027-03-15T00:00:00Z,x\n";
    expect(() => parseSeed({ ...good, time_off: bad })).toThrow(/end must be after start/);
  });

  it("rejects an unknown agent in time off", () => {
    const bad = "time_off_id,agent_id,start_at,end_at,note\nto1,nobody,2027-03-15T00:00:00Z,2027-03-16T00:00:00Z,x\n";
    expect(() => parseSeed({ ...good, time_off: bad })).toThrow(/unknown agent/);
  });

  it("rejects criticality above 5", () => {
    expect(() => parseSeed({ ...good, accounts: "account_id,name,criticality\nacc1,Acme,6\n" })).toThrow(/criticality/);
  });
});
