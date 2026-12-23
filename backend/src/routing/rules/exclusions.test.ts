import { describe, expect, it } from "vitest";
import type { TimeOffWindow } from "../types.js";
import { canTakeSeverity, isOnTimeOff } from "./exclusions.js";

const at = (iso: string) => new Date(iso);

// Same values as data/seed/time_off.csv
const omarDentist: TimeOffWindow[] = [{ start_at: "2027-03-17T11:00:00.000Z", end_at: "2027-03-17T16:00:00.000Z" }];
const adaVacation: TimeOffWindow[] = [{ start_at: "2027-03-15T04:00:00.000Z", end_at: "2027-03-20T04:00:00.000Z" }];

describe("isOnTimeOff", () => {
  it("is false with no time off", () => {
    expect(isOnTimeOff([], at("2027-03-17T15:30:00Z"))).toBe(false);
  });

  it("includes the start and excludes the end", () => {
    expect(isOnTimeOff(omarDentist, at("2027-03-17T10:59:00Z"))).toBe(false);
    expect(isOnTimeOff(omarDentist, at("2027-03-17T11:00:00Z"))).toBe(true);
    expect(isOnTimeOff(omarDentist, at("2027-03-17T15:59:00Z"))).toBe(true);
    expect(isOnTimeOff(omarDentist, at("2027-03-17T16:00:00Z"))).toBe(false);
  });

  it("catches Omar during scenario S2 (15:30 UTC)", () => {
    expect(isOnTimeOff(omarDentist, at("2027-03-17T15:30:00Z"))).toBe(true);
  });

  it("covers a whole week, to the end of the last local day", () => {
    expect(isOnTimeOff(adaVacation, at("2027-03-19T23:00:00Z"))).toBe(true); // Fri 19:00 in New York
    expect(isOnTimeOff(adaVacation, at("2027-03-20T04:00:00Z"))).toBe(false); // Sat 00:00 in New York
  });

  it("checks every window", () => {
    const two = [...omarDentist, ...adaVacation];
    expect(isOnTimeOff(two, at("2027-03-16T12:00:00Z"))).toBe(true); // inside the second
  });
});

describe("canTakeSeverity", () => {
  it("allows a listed severity and refuses others", () => {
    expect(canTakeSeverity(["sev2", "sev3"], "sev2")).toBe(true);
    expect(canTakeSeverity(["sev2", "sev3"], "sev1")).toBe(false);
  });

  it("allows nothing when the list is empty", () => {
    for (const s of ["sev1", "sev2", "sev3"] as const) expect(canTakeSeverity([], s)).toBe(false);
  });
});
