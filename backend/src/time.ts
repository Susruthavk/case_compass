// Helpers for showing a moment in an agent's local time.
// The database stores UTC and IANA zone names. This file turns one into the other.
// It uses the built in Intl support, so daylight saving is handled by the platform.

export type LocalParts = {
  local_date: string; // "2027-03-17"
  local_time: string; // "11:30"
  local_weekday: number; // ISO weekday, 1 = Monday ... 7 = Sunday
};

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function localParts(at: Date, timeZone: string): LocalParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    local_date: `${get("year")}-${get("month")}-${get("day")}`,
    local_time: `${get("hour")}:${get("minute")}`,
    local_weekday: WEEKDAYS[get("weekday")],
  };
}

// ClickHouse gives "2027-03-15 14:30:00.000" (UTC). The API shows "2027-03-15T14:30:00.000Z".
export function dbToIso(value: string): string {
  return `${value.replace(" ", "T")}Z`;
}

// The reverse: an ISO instant to the text ClickHouse accepts for DateTime64(3, 'UTC').
export function isoToDb(iso: string): string {
  const d = new Date(iso).toISOString(); // always UTC, always milliseconds
  return `${d.slice(0, 10)} ${d.slice(11, 23)}`;
}
