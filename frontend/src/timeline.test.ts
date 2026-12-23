import { describe, expect, it } from "vitest";
import { clipToDay, localToUtc, shiftWindows, startOfUtcDay, tzOffsetMinutes } from "./timeline";

const H = 60 * 60 * 1000;
const day = Date.UTC(2027, 2, 17); // Wed 17 Mar 2027, 00:00 UTC
const hours = (w: { start: number; end: number }) => [(w.start - day) / H, (w.end - day) / H];

describe("tzOffsetMinutes", () => {
  it("knows daylight saving: Los Angeles is UTC-7 after 14 Mar 2027, Berlin is still UTC+1", () => {
    const at = new Date("2027-03-17T12:00:00Z");
    expect(tzOffsetMinutes(at, "America/Los_Angeles")).toBe(-420);
    expect(tzOffsetMinutes(at, "Europe/Berlin")).toBe(60);
    expect(tzOffsetMinutes(at, "Asia/Kolkata")).toBe(330);
    expect(tzOffsetMinutes(at, "Australia/Sydney")).toBe(660);
  });
});

describe("localToUtc", () => {
  it("turns 09:00 in Berlin into 08:00 UTC", () => {
    expect(localToUtc(2027, 3, 17, 9, 0, "Europe/Berlin")).toBe(Date.UTC(2027, 2, 17, 8, 0));
  });
});

describe("shiftWindows", () => {
  it("Berlin 09:00 to 17:00 on a Wednesday is 08:00 to 16:00 UTC", () => {
    const w = shiftWindows({ timezone: "Europe/Berlin", work_days: [1, 2, 3, 4, 5], work_start: "09:00", work_end: "17:00" }, day);
    expect(w.map(hours)).toEqual([[8, 16]]);
  });

  it("Los Angeles 07:00 to 17:00 is 14:00 to 24:00 UTC", () => {
    const w = shiftWindows({ timezone: "America/Los_Angeles", work_days: [1, 2, 3, 4, 5], work_start: "07:00", work_end: "17:00" }, day);
    expect(w.map(hours)).toEqual([[14, 24]]);
  });

  it("Sydney 08:00 to 16:00 shows up twice around a UTC day: 00:00 to 05:00 and 21:00 to 24:00", () => {
    const w = shiftWindows({ timezone: "Australia/Sydney", work_days: [1, 2, 3, 4, 5], work_start: "08:00", work_end: "16:00" }, day);
    expect(w.map(hours)).toEqual([[0, 5], [21, 24]]);
  });

  it("an overnight shift (22:00 to 06:00 in Berlin) covers the start of the next UTC day and the end of this one", () => {
    const w = shiftWindows({ timezone: "Europe/Berlin", work_days: [1, 2, 3, 4, 5], work_start: "22:00", work_end: "06:00" }, day);
    expect(w.map(hours)).toEqual([[0, 5], [21, 24]]);
  });

  it("skips days that are not work days", () => {
    const sunday = Date.UTC(2027, 2, 21);
    const w = shiftWindows({ timezone: "Europe/Berlin", work_days: [1, 2, 3, 4, 5], work_start: "09:00", work_end: "17:00" }, sunday);
    expect(w).toEqual([]);
  });
});

describe("clipToDay", () => {
  it("cuts time off to the day shown", () => {
    const w = clipToDay("2027-03-16T20:00:00Z", "2027-03-17T06:00:00Z", day);
    expect(w && hours(w)).toEqual([0, 6]);
  });
  it("returns null when time off is on another day", () => {
    expect(clipToDay("2027-03-19T00:00:00Z", "2027-03-20T00:00:00Z", day)).toBeNull();
  });
});

describe("startOfUtcDay", () => {
  it("rounds down to 00:00 UTC", () => {
    expect(startOfUtcDay(Date.UTC(2027, 2, 17, 15, 30))).toBe(day);
  });
});
