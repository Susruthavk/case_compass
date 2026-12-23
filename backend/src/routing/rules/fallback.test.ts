import { describe, expect, it } from "vitest";
import { choosePool } from "./fallback.js";
import type { Level } from "../types.js";

const a = (agent_id: string, level: Level) => ({ agent_id, level });

describe("choosePool (rule 6, fallback)", () => {
  it("uses eligible agents at the target level", () => {
    const out = choosePool([a("carla", "L2"), a("omar", "L2")], "L2", "L3");
    expect(out.pool.map((x) => x.agent_id)).toEqual(["carla", "omar"]);
    expect(out.poolLevel).toBe("L2");
    expect(out.usedFallback).toBe(false);
    expect(out.escalate).toBe(false);
    expect(out.reason).toMatch(/L2/);
  });

  it("uses only the target level when other levels are also eligible", () => {
    const out = choosePool([a("ben", "L1"), a("carla", "L2"), a("mei", "L3")], "L2", "L3");
    expect(out.pool.map((x) => x.agent_id)).toEqual(["carla"]);
    expect(out.usedFallback).toBe(false);
  });

  it("falls back to L3 when nobody at the target level is eligible", () => {
    const out = choosePool([a("ben", "L1"), a("mei", "L3")], "L2", "L3");
    expect(out.pool.map((x) => x.agent_id)).toEqual(["mei"]);
    expect(out.poolLevel).toBe("L3");
    expect(out.usedFallback).toBe(true);
    expect(out.escalate).toBe(false);
    expect(out.reason).toMatch(/L2/);
    expect(out.reason).toMatch(/L3/);
    expect(out.reason).toMatch(/fell back/i);
  });

  it("falls back to every eligible L3 agent", () => {
    const out = choosePool([a("mei", "L3"), a("raj", "L3")], "L1", "L3");
    expect(out.pool).toHaveLength(2);
    expect(out.usedFallback).toBe(true);
  });

  it("escalates when nobody at the target level or L3 is eligible", () => {
    const out = choosePool([a("ben", "L1")], "L2", "L3");
    expect(out.pool).toEqual([]);
    expect(out.poolLevel).toBeNull();
    expect(out.usedFallback).toBe(false);
    expect(out.escalate).toBe(true);
    expect(out.reason).toMatch(/escalation/i);
  });

  it("escalates when the list is empty", () => {
    const out = choosePool([], "L1", "L3");
    expect(out.escalate).toBe(true);
    expect(out.pool).toEqual([]);
  });

  it("never sends an L1 case to an L2 agent through this rule", () => {
    const out = choosePool([a("carla", "L2")], "L1", "L3");
    expect(out.escalate).toBe(true);
    expect(out.pool).toEqual([]);
  });

  it("is never both assigned and escalated, and never neither", () => {
    const cases: Array<ReturnType<typeof a>[]> = [[], [a("x", "L1")], [a("x", "L2")], [a("x", "L3")], [a("x", "L1"), a("y", "L3")]];
    for (const list of cases) {
      for (const target of ["L1", "L2"] as Level[]) {
        const out = choosePool(list, target, "L3");
        expect(out.escalate).toBe(out.pool.length === 0);
      }
    }
  });
});
