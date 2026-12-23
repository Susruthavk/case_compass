import { describe, expect, it } from "vitest";
import { dbToIso, isoToDb, localParts } from "./time.js";

describe("localParts in the scenario week", () => {
  // Wed 17 March 2027, 15:30 UTC. US clocks changed on 14 March, Europe changes on 28 March.
  const at = new Date("2027-03-17T15:30:00Z");

  it("New York is UTC-4 (summer time already started)", () => {
    expect(localParts(at, "America/New_York")).toEqual({ local_date: "2027-03-17", local_time: "11:30", local_weekday: 3 });
  });

  it("Berlin is still UTC+1, so the gap to New York is 5 hours this week", () => {
    expect(localParts(at, "Europe/Berlin")).toEqual({ local_date: "2027-03-17", local_time: "16:30", local_weekday: 3 });
  });

  it("Sydney is UTC+11 and is already on the next day", () => {
    expect(localParts(new Date("2027-03-15T14:30:00Z"), "Australia/Sydney")).toEqual({
      local_date: "2027-03-16", local_time: "01:30", local_weekday: 2,
    });
  });

  it("Kolkata has a 30 minute offset", () => {
    expect(localParts(at, "Asia/Kolkata").local_time).toBe("21:00");
  });

  it("midnight shows as 00:00, not 24:00", () => {
    expect(localParts(new Date("2027-03-17T05:00:00Z"), "America/New_York").local_time).toBe("01:00");
    expect(localParts(new Date("2027-03-17T04:00:00Z"), "America/New_York").local_time).toBe("00:00");
  });

  it("Sunday is weekday 7", () => {
    expect(localParts(new Date("2027-03-21T12:00:00Z"), "Europe/London").local_weekday).toBe(7);
  });
});

describe("date format conversion", () => {
  it("converts ClickHouse text to ISO and back", () => {
    expect(dbToIso("2027-03-15 14:30:00.000")).toBe("2027-03-15T14:30:00.000Z");
    expect(isoToDb("2027-03-15T14:30:00Z")).toBe("2027-03-15 14:30:00.000");
  });

  it("converts an offset time to UTC", () => {
    expect(isoToDb("2027-03-15T15:30:00+01:00")).toBe("2027-03-15 14:30:00.000");
  });
});
