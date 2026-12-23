// Time zone maths for the availability timeline.
// A shift is stored as local time ("09:00 in Europe/Berlin"). The timeline shows one UTC day,
// so each shift has to be turned into UTC first. Daylight saving is handled by Intl.

export type Window = { start: number; end: number }; // milliseconds since 1970, UTC

// How many minutes the zone is ahead of UTC at that moment (Berlin in winter: 60).
export function tzOffsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const localAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((localAsUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

// A local wall clock time in a zone, as a UTC moment. Done twice so a daylight saving change is caught.
export function localToUtc(y: number, m: number, d: number, hh: number, mm: number, timeZone: string): number {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const first = guess - tzOffsetMinutes(new Date(guess), timeZone) * 60000;
  return guess - tzOffsetMinutes(new Date(first), timeZone) * 60000;
}

const DAY = 24 * 60 * 60 * 1000;
const isoWeekday = (utcDateMs: number) => ((new Date(utcDateMs).getUTCDay() + 6) % 7) + 1;
const clockParts = (hhmm: string) => [Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5))] as const;

export type ShiftInput = { timezone: string; work_days: number[]; work_start: string; work_end: string };

// The parts of one UTC day (dayStartMs to dayStartMs + 24h) when the shift is on, cut to fit that day.
// Local calendar dates from the day before to the day after are tried, because a shift in Sydney or
// Los Angeles can start on a different UTC date than its own local date.
export function shiftWindows(shift: ShiftInput, dayStartMs: number): Window[] {
  const [sh, sm] = clockParts(shift.work_start);
  const [eh, em] = clockParts(shift.work_end);
  const overnight = shift.work_end < shift.work_start;
  const dayEnd = dayStartMs + DAY;
  const out: Window[] = [];
  for (const offset of [-1, 0, 1]) {
    const date = dayStartMs + offset * DAY; // used only for its calendar date and weekday
    if (!shift.work_days.includes(isoWeekday(date))) continue;
    const dt = new Date(date);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const d = dt.getUTCDate();
    const start = localToUtc(y, m, d, sh, sm, shift.timezone);
    const endDate = new Date(date + (overnight ? DAY : 0));
    const end = localToUtc(endDate.getUTCFullYear(), endDate.getUTCMonth() + 1, endDate.getUTCDate(), eh, em, shift.timezone);
    const clipped = { start: Math.max(start, dayStartMs), end: Math.min(end, dayEnd) };
    if (clipped.end > clipped.start) out.push(clipped);
  }
  return out;
}

// Time off cut to fit the same UTC day.
export function clipToDay(startIso: string, endIso: string, dayStartMs: number): Window | null {
  const start = Math.max(new Date(startIso).getTime(), dayStartMs);
  const end = Math.min(new Date(endIso).getTime(), dayStartMs + DAY);
  return end > start ? { start, end } : null;
}

// Position on the 24 hour track, 0 to 100 percent.
export const percentOfDay = (ms: number, dayStartMs: number) => ((ms - dayStartMs) / DAY) * 100;
export const startOfUtcDay = (ms: number) => Math.floor(ms / DAY) * DAY;
