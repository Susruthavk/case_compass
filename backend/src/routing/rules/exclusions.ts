import type { Severity, TimeOffWindow } from "../types.js";

// Rule 3, part 2: is the agent on time off at moment `at`?
export function isOnTimeOff(windows: TimeOffWindow[], at: Date): boolean {
  return windows.some((w) => new Date(w.start_at) <= at && at < new Date(w.end_at));
}

// An agent with no severities listed can take none.
export function canTakeSeverity(allowed: string[], severity: Severity): boolean {
  return allowed.includes(severity);
}