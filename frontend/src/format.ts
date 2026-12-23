import type { Agent, CaseStatus, Severity } from "./types";

const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number) => String(n).padStart(2, "0");

export const SEVERITY_LABEL: Record<Severity, string> = { sev1: "Sev 1", sev2: "Sev 2", sev3: "Sev 3" };
export const STATUS_LABEL: Record<CaseStatus, string> = {
  new: "Waiting",
  assigned: "Assigned",
  needs_escalation: "Needs a person",
};

export function dayName(isoWeekday: number): string {
  return DAY_SHORT[isoWeekday - 1] ?? String(isoWeekday);
}

// [1,2,3,4,5] becomes "Mon to Fri". Days that are not in a row are listed: "Mon, Wed, Fri".
export function workDaysText(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.length === 0) return "no work days";
  const inARow = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  if (inARow && sorted.length >= 3) return `${dayName(sorted[0])} to ${dayName(sorted[sorted.length - 1])}`;
  return sorted.map(dayName).join(", ");
}

export function shiftText(a: Pick<Agent, "work_days" | "work_start" | "work_end">): string {
  const overnight = a.work_end < a.work_start ? " (overnight)" : "";
  return `${workDaysText(a.work_days)}, ${a.work_start} to ${a.work_end}${overnight}`;
}

// "2027-03-17T15:30:00.000Z" becomes "Wed 17 Mar 2027, 15:30 UTC".
export function formatUtc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const weekday = dayName(((d.getUTCDay() + 6) % 7) + 1);
  return `${weekday} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

export function skillList(skills: { skill: string; proficiency: number }[]): string {
  return skills.length === 0 ? "none yet" : skills.map((s) => `${s.skill} ${s.proficiency}`).join(", ");
}
