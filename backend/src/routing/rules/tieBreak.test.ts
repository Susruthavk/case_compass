import { describe, expect, it } from "vitest";
import { pickWinner } from "./tieBreak.js";

const r = (agent_id: string, score: number) => ({ candidate: { agent_id }, score });

describe("pickWinner (rule 5, least loaded)", () => {
  it("returns no winner for an empty list", () => {
    expect(pickWinner([], {}, "least_loaded")).toEqual({ winner: null, tied: [], reason: expect.any(String) });
  });

  it("picks the only candidate", () => {
    const out = pickWinner([r("ben", 0.4)], {}, "least_loaded");
    expect(out.winner?.agent_id).toBe("ben");
    expect(out.tied).toEqual(["ben"]);
    expect(out.reason).toMatch(/0\.40/);
  });

  it("a higher skill score wins even when that agent is busier", () => {
    const out = pickWinner([r("liam", 0.6), r("ben", 0.4)], { liam: 5, ben: 0 }, "least_loaded");
    expect(out.winner?.agent_id).toBe("liam");
    expect(out.tied).toEqual(["liam"]);
  });

  it("breaks a tie with the least loaded agent", () => {
    const out = pickWinner([r("omar", 0.7), r("carla", 0.7)], { omar: 2, carla: 1 }, "least_loaded");
    expect(out.winner?.agent_id).toBe("carla");
    expect(out.tied).toEqual(["omar", "carla"]);
    expect(out.reason).toMatch(/least loaded/i);
    expect(out.reason).toMatch(/carla/);
  });

  it("treats an agent with no entry as load 0", () => {
    const out = pickWinner([r("omar", 0.7), r("carla", 0.7)], { omar: 1 }, "least_loaded");
    expect(out.winner?.agent_id).toBe("carla");
  });

  it("picks the lowest load among three tied agents", () => {
    const out = pickWinner([r("a", 0.5), r("b", 0.5), r("c", 0.5)], { a: 3, b: 1, c: 2 }, "least_loaded");
    expect(out.winner?.agent_id).toBe("b");
  });

  it("uses the alphabetically first agent_id when load is also tied, whatever the input order", () => {
    const loads = { omar: 1, carla: 1 };
    expect(pickWinner([r("omar", 0.7), r("carla", 0.7)], loads, "least_loaded").winner?.agent_id).toBe("carla");
    expect(pickWinner([r("carla", 0.7), r("omar", 0.7)], loads, "least_loaded").winner?.agent_id).toBe("carla");
  });

  it("does not let tiny decimal differences hide a tie", () => {
    const out = pickWinner([r("omar", 0.1 + 0.2), r("carla", 0.3)], { omar: 2, carla: 1 }, "least_loaded");
    expect(out.tied).toHaveLength(2);
    expect(out.winner?.agent_id).toBe("carla");
  });

  it("only agents on the best score compete", () => {
    const out = pickWinner([r("a", 0.7), r("b", 0.7), r("c", 0.2)], { a: 4, b: 3, c: 0 }, "least_loaded");
    expect(out.winner?.agent_id).toBe("b");
    expect(out.tied).toEqual(["a", "b"]);
  });

  it("refuses a tie break that is not built", () => {
    expect(() => pickWinner([r("a", 0.5)], {}, "round_robin")).toThrow(/round_robin/);
  });
});
