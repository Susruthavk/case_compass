import { describe, expect, it } from "vitest";
import { targetLevel } from "./targetLevel.js";

describe("targetLevel (rules 1 and 2)", () => {
  it("sends criticality 0 to 3 to L1", () => {
    for (const c of [0, 1, 2, 3]) expect(targetLevel(c)).toBe("L1");
  });

  it("sends criticality 4 and 5 to L2", () => {
    for (const c of [4, 5]) expect(targetLevel(c)).toBe("L2");
  });

  it("rejects a criticality outside 0 to 5", () => {
    expect(() => targetLevel(6)).toThrow();
    expect(() => targetLevel(-1)).toThrow();
  });

  it("rejects a criticality that is not a whole number", () => {
    expect(() => targetLevel(2.5)).toThrow();
    expect(() => targetLevel(Number.NaN)).toThrow();
  });
});
