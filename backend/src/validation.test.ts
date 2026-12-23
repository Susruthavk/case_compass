import { describe, expect, it } from "vitest";
import { validateNewCase } from "./validation.js";

const known = {
  accountIds: new Set(["acc_01", "acc_08"]),
  skills: new Set(["billing", "replication", "ingestion"]),
  now: new Date("2027-03-15T10:00:00Z"),
};
const good = { account_id: "acc_08", severity: "sev1", required_skills: ["replication"] };

const problemsOf = (input: unknown) => {
  const r = validateNewCase(input, known);
  if (r.ok) throw new Error("expected validation to fail");
  return r.problems;
};

describe("validateNewCase", () => {
  it("accepts a valid case and defaults received_at to now", () => {
    const r = validateNewCase(good, known);
    expect(r).toEqual({
      ok: true,
      value: { case_id: undefined, account_id: "acc_08", severity: "sev1", required_skills: ["replication"], received_at: "2027-03-15 10:00:00.000" },
    });
  });

  it("uses a given received_at and converts offsets to UTC", () => {
    const r = validateNewCase({ ...good, received_at: "2027-03-17T16:30:00+01:00" }, known);
    expect(r.ok && r.value.received_at).toBe("2027-03-17 15:30:00.000");
  });

  it("rejects a body that is not an object", () => {
    expect(validateNewCase(null, known).ok).toBe(false);
    expect(validateNewCase("hello", known).ok).toBe(false);
  });

  it("rejects a bad severity", () => {
    expect(problemsOf({ ...good, severity: "sev4" })[0].field).toBe("severity");
  });

  it("rejects missing or empty required skills", () => {
    expect(problemsOf({ ...good, required_skills: [] })[0].field).toBe("required_skills");
    expect(problemsOf({ account_id: "acc_08", severity: "sev1" })[0].field).toBe("required_skills");
  });

  it("rejects an unknown account and says so", () => {
    expect(problemsOf({ ...good, account_id: "acc_99" })).toEqual([{ field: "account_id", message: 'unknown account "acc_99"' }]);
  });

  it("rejects a skill outside the catalogue", () => {
    expect(problemsOf({ ...good, required_skills: ["kafka"] })[0].message).toMatch(/not in the skill catalogue: kafka/);
  });

  it("rejects duplicate skills", () => {
    expect(problemsOf({ ...good, required_skills: ["billing", "billing"] })[0].message).toMatch(/once/);
  });

  it("rejects a received_at that is not a date time", () => {
    expect(problemsOf({ ...good, received_at: "next tuesday" })[0].field).toBe("received_at");
    expect(problemsOf({ ...good, received_at: "2027-03-15" })[0].field).toBe("received_at");
  });

  it("rejects an unsafe case_id", () => {
    expect(problemsOf({ ...good, case_id: "a b;drop" })[0].field).toBe("case_id");
  });

  it("reports several problems at once", () => {
    expect(problemsOf({ account_id: "acc_99", severity: "high", required_skills: ["nope"] }).length).toBeGreaterThanOrEqual(2);
  });
});
