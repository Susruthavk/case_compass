import { z } from "zod";
import { SEVERITIES, type Problem } from "./validation.js";

// Checks for creating and editing agents and skills.
// Same pattern as validation.ts: a shape check first, then checks against the database,
// and every problem is returned in one answer so the form can show them all at once.

export const REGIONS = ["AMER", "EMEA", "APAC"] as const;
export const LEVELS = ["L1", "L2", "L3"] as const;

// "America/Los_Angeles" works, "Mars/Base" makes Intl throw.
function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "must be HH:MM, like 09:00");

const AgentShape = z
  .object({
    agent_id: z
      .string()
      .regex(/^[a-z0-9_]{1,40}$/, "use lowercase letters, numbers and underscore, up to 40 characters")
      .optional(),
    name: z.string().trim().min(1, "name is required").max(80, "at most 80 characters"),
    email: z.string().trim().email("must be an email address").max(120, "at most 120 characters"),
    region: z.enum(REGIONS, { errorMap: () => ({ message: "must be AMER, EMEA or APAC" }) }),
    timezone: z.string().refine(isTimeZone, "must be an IANA time zone name, like Europe/Berlin"),
    level: z.enum(LEVELS, { errorMap: () => ({ message: "must be L1, L2 or L3" }) }),
    severities: z
      .array(z.enum(SEVERITIES, { errorMap: () => ({ message: "each one must be sev1, sev2 or sev3" }) }))
      .min(1, "give at least one severity"),
    work_days: z
      .array(z.number().int().min(1, "1 is Monday").max(7, "7 is Sunday"))
      .min(1, "give at least one work day"),
    work_start: clock,
    work_end: clock,
    skills: z
      .array(
        z.object({
          skill: z.string().min(1, "skill is required"),
          proficiency: z.number().int().min(1, "proficiency is 1 to 5").max(5, "proficiency is 1 to 5"),
        }),
      )
      .max(20, "at most 20 skills"),
  })
  .refine((a) => a.work_start !== a.work_end, { path: ["work_end"], message: "must be different from work_start" });

export type NewAgent = {
  agent_id: string;
  name: string;
  email: string;
  region: (typeof REGIONS)[number];
  timezone: string;
  level: (typeof LEVELS)[number];
  severities: string[];
  work_days: number[];
  work_start: string;
  work_end: string;
  skills: { skill: string; proficiency: number }[];
};

// "Liam O'Connor" becomes "liam_oconnor", the same style as the seeded agents.
export function makeAgentId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .trim()
    .replace(/ +/g, "_")
    .slice(0, 40);
}

// forcedId is set when editing: the id in the URL wins, and a different agent_id in the body is an error.
export function validateAgent(
  input: unknown,
  known: { skills: Set<string> },
  forcedId?: string,
): { ok: true; value: NewAgent } | { ok: false; problems: Problem[] } {
  const parsed = AgentShape.safeParse(input);
  const problems: Problem[] = parsed.success
    ? []
    : parsed.error.issues.map((i) => ({ field: i.path.join(".") || "body", message: i.message }));

  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;

  if (forcedId && typeof raw.agent_id === "string" && raw.agent_id !== forcedId) {
    problems.push({ field: "agent_id", message: `must match the id in the URL ("${forcedId}")` });
  }
  if (Array.isArray(raw.work_days) && new Set(raw.work_days).size !== raw.work_days.length) {
    problems.push({ field: "work_days", message: "each day can be listed once" });
  }
  if (Array.isArray(raw.severities) && new Set(raw.severities).size !== raw.severities.length) {
    problems.push({ field: "severities", message: "each severity can be listed once" });
  }
  if (Array.isArray(raw.skills)) {
    const names = raw.skills
      .map((s) => (typeof s === "object" && s !== null ? (s as Record<string, unknown>).skill : undefined))
      .filter((s): s is string => typeof s === "string" && s !== "");
    const unknown = names.filter((s) => !known.skills.has(s));
    if (unknown.length > 0) problems.push({ field: "skills", message: `not in the skill catalogue: ${unknown.join(", ")}` });
    if (new Set(names).size !== names.length) problems.push({ field: "skills", message: "each skill can be listed once" });
  }

  if (problems.length > 0 || !parsed.success) return { ok: false, problems };

  const data = parsed.data;
  const agent_id = forcedId ?? data.agent_id ?? makeAgentId(data.name);
  if (agent_id === "") {
    return { ok: false, problems: [{ field: "agent_id", message: "could not be made from the name, please give one" }] };
  }
  return {
    ok: true,
    value: {
      agent_id,
      name: data.name,
      email: data.email,
      region: data.region,
      timezone: data.timezone,
      level: data.level,
      severities: data.severities,
      work_days: [...data.work_days].sort((a, b) => a - b),
      work_start: data.work_start,
      work_end: data.work_end,
      skills: data.skills,
    },
  };
}

// ---- skills ---------------------------------------------------------------------

// Skill names look like the seeded ones: lowercase words joined by dashes.
const SkillShape = z.object({
  skill: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use lowercase words joined by dashes, like query-performance")
    .max(40, "at most 40 characters"),
  description: z.string().trim().max(200, "at most 200 characters").default(""),
});

export type NewSkill = { skill: string; description: string };

export function validateSkill(
  input: unknown,
  forcedName?: string,
): { ok: true; value: NewSkill } | { ok: false; problems: Problem[] } {
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  // When editing, the name comes from the URL, so the body only needs a description.
  const parsed = SkillShape.safeParse(forcedName ? { ...raw, skill: forcedName } : raw);
  const problems: Problem[] = parsed.success
    ? []
    : parsed.error.issues.map((i) => ({ field: i.path.join(".") || "body", message: i.message }));
  if (forcedName && typeof raw.skill === "string" && raw.skill !== forcedName) {
    problems.push({ field: "skill", message: `must match the name in the URL ("${forcedName}")` });
  }
  if (problems.length > 0 || !parsed.success) return { ok: false, problems };
  return { ok: true, value: parsed.data };
}
