import { describe, expect, it } from "vitest";
import type { Shift } from "../types.js";
import { isWorkingNow } from "./workingNow.js";

const at = (iso: string) => new Date(iso);

const ada: Shift = { timezone: "America/New_York", work_days: [1, 2, 3, 4, 5], work_start: "09:00", work_end: "17:00" };
const omar: Shift = { timezone: "Europe/Berlin", work_days: [1, 2, 3, 4, 5], work_start: "09:00", work_end: "17:00" };
const carla: Shift = { timezone: "America/Los_Angeles", work_days: [1, 2, 3, 4], work_start: "07:00", work_end: "17:00" };
const arjun: Shift = { timezone: "Asia/Kolkata", work_days: [7, 1, 2, 3, 4], work_start: "10:00", work_end: "19:00" };
const liam: Shift = { timezone: "Australia/Sydney", work_days: [1, 2, 3, 4, 5], work_start: "22:00", work_end: "06:00" };

describe("isWorkingNow: a normal day shift", () => {
  it("is working inside the hours", () => {
    expect(isWorkingNow(ada, at("2027-03-15T14:30:00Z"))).toBe(true); // Mon 10:30 in New York
  });

  it("includes the start time and excludes the end time", () => {
    expect(isWorkingNow(ada, at("2027-03-15T13:00:00Z"))).toBe(true); // 09:00 sharp
    expect(isWorkingNow(ada, at("2027-03-15T12:59:00Z"))).toBe(false); // 08:59
    expect(isWorkingNow(ada, at("2027-03-15T20:59:00Z"))).toBe(true); // 16:59
    expect(isWorkingNow(ada, at("2027-03-15T21:00:00Z"))).toBe(false); // 17:00 sharp
  });

  it("is not working on a weekend", () => {
    expect(isWorkingNow(ada, at("2027-03-20T15:00:00Z"))).toBe(false); // Saturday
    expect(isWorkingNow(ada, at("2027-03-21T15:00:00Z"))).toBe(false); // Sunday
  });
});

describe("isWorkingNow: daylight saving", () => {
  it("New York was UTC-5 before 14 March 2027 and is UTC-4 after", () => {
    expect(isWorkingNow(ada, at("2027-03-12T14:00:00Z"))).toBe(true); // Fri 09:00 EST
    expect(isWorkingNow(ada, at("2027-03-12T13:59:00Z"))).toBe(false); // Fri 08:59 EST
    expect(isWorkingNow(ada, at("2027-03-15T13:00:00Z"))).toBe(true); // Mon 09:00 EDT
    expect(isWorkingNow(ada, at("2027-03-15T12:59:00Z"))).toBe(false); // Mon 08:59 EDT
  });

  it("Berlin is still UTC+1 in the scenario week", () => {
    expect(isWorkingNow(omar, at("2027-03-17T08:00:00Z"))).toBe(true); // 09:00 CET
    expect(isWorkingNow(omar, at("2027-03-17T07:59:00Z"))).toBe(false); // 08:59 CET
  });
});

describe("isWorkingNow: custom work days", () => {
  it("Carla works Monday to Thursday only", () => {
    expect(isWorkingNow(carla, at("2027-03-18T20:00:00Z"))).toBe(true); // Thu 13:00 PDT
    expect(isWorkingNow(carla, at("2027-03-19T20:00:00Z"))).toBe(false); // Fri 13:00 PDT
  });

  it("Arjun works Sunday to Thursday, using his local weekday", () => {
    expect(isWorkingNow(arjun, at("2027-03-14T05:00:00Z"))).toBe(true); // Sun 10:30 IST
    expect(isWorkingNow(arjun, at("2027-03-18T05:00:00Z"))).toBe(true); // Thu 10:30 IST
    expect(isWorkingNow(arjun, at("2027-03-19T05:00:00Z"))).toBe(false); // Fri 10:30 IST
  });

  it("uses the local day, not the UTC day", () => {
    // 20:00 UTC on Sunday is 01:30 on Monday in Kolkata: Monday is a work day, but it is before 10:00.
    expect(isWorkingNow(arjun, at("2027-03-14T20:00:00Z"))).toBe(false);
  });
});

describe("isWorkingNow: an overnight shift (Liam, Sydney, UTC+11, 22:00 to 06:00)", () => {
  it("works the evening part on a work day", () => {
    expect(isWorkingNow(liam, at("2027-03-15T11:30:00Z"))).toBe(true); // Mon 22:30
  });

  it("works the morning part of a shift that started the day before (scenario S1)", () => {
    expect(isWorkingNow(liam, at("2027-03-15T14:30:00Z"))).toBe(true); // Tue 01:30
    expect(isWorkingNow(liam, at("2027-03-15T18:59:00Z"))).toBe(true); // Tue 05:59
    expect(isWorkingNow(liam, at("2027-03-15T19:00:00Z"))).toBe(false); // Tue 06:00, shift over
  });

  it("is not working during the day", () => {
    expect(isWorkingNow(liam, at("2027-03-15T00:00:00Z"))).toBe(false); // Mon 11:00
  });

  it("does not work the Monday morning after a Sunday, because Sunday is not a work day", () => {
    expect(isWorkingNow(liam, at("2027-03-14T15:00:00Z"))).toBe(false); // Mon 02:00
  });

  it("works Saturday morning, the end of the Friday shift", () => {
    expect(isWorkingNow(liam, at("2027-03-19T15:00:00Z"))).toBe(true); // Sat 02:00
  });

  it("does not work Saturday night or Sunday morning", () => {
    expect(isWorkingNow(liam, at("2027-03-20T12:00:00Z"))).toBe(false); // Sat 23:00
    expect(isWorkingNow(liam, at("2027-03-20T15:00:00Z"))).toBe(false); // Sun 02:00
  });
});
