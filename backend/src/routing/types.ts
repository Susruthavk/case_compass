// Shared words used by the routing rules.

export type Level = "L1" | "L2" | "L3";
export type Severity = "sev1" | "sev2" | "sev3";

// When an agent works, in the agent's own local time.
// work_days uses ISO weekdays: 1 = Monday ... 7 = Sunday.
// work_end may be earlier than work_start for an overnight shift (for example 22:00 to 06:00).
export type Shift = {
  timezone: string; // IANA name, for example "Europe/Berlin"
  work_days: number[];
  work_start: string; // "HH:MM"
  work_end: string; // "HH:MM"
};

// One period of time off. Both times are UTC ISO strings. The start is included, the end is not.
export type TimeOffWindow = {
  start_at: string;
  end_at: string;
};

// One skill an agent has, with proficiency from 1 (basic) to 5 (expert).
export type AgentSkill = {
  skill: string;
  proficiency: number;
};
