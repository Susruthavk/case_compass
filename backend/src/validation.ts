import { z } from "zod";
import { isoToDb } from "./time.js";

export const SEVERITIES = ["sev1", "sev2", "sev3"] as const;

// Shape check only. Whether the account and skills exist is checked next, against the database.
const NewCaseShape = z.object({
  case_id: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,40}$/, "use letters, numbers, underscore or dash, up to 40 characters")
    .optional(),
  account_id: z.string().min(1, "account_id is required"),
  severity: z.enum(SEVERITIES, { errorMap: () => ({ message: "must be sev1, sev2 or sev3" }) }),
  required_skills: z
    .array(z.string().min(1))
    .min(1, "give at least one required skill")
    .max(8, "at most 8 skills"),
  // Optional. Defaults to now. Offsets like +01:00 are accepted and converted to UTC.
  received_at: z.string().datetime({ offset: true, message: "must be an ISO date time, like 2027-03-15T14:30:00Z" }).optional(),
});

export type NewCase = {
  case_id?: string;
  account_id: string;
  severity: (typeof SEVERITIES)[number];
  required_skills: string[];
  received_at: string; // UTC, ClickHouse format
};

export type Problem = { field: string; message: string };

export type KnownData = {
  accountIds: Set<string>;
  skills: Set<string>;
  now?: Date;
};

export function validateNewCase(
  input: unknown,
  known: KnownData,
): { ok: true; value: NewCase } | { ok: false; problems: Problem[] } {
  const parsed = NewCaseShape.safeParse(input);
  const problems: Problem[] = parsed.success
    ? []
    : parsed.error.issues.map((i) => ({ field: i.path.join(".") || "body", message: i.message }));

  // Check against the database too, even if the shape check failed, so the caller
  // sees every problem in one response instead of fixing them one at a time.
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  if (typeof raw.account_id === "string" && raw.account_id !== "" && !known.accountIds.has(raw.account_id)) {
    problems.push({ field: "account_id", message: `unknown account "${raw.account_id}"` });
  }
  if (Array.isArray(raw.required_skills) && raw.required_skills.every((x) => typeof x === "string")) {
    const skills = raw.required_skills as string[];
    const unknownSkills = skills.filter((x) => !known.skills.has(x));
    if (unknownSkills.length > 0) {
      problems.push({ field: "required_skills", message: `not in the skill catalogue: ${unknownSkills.join(", ")}` });
    }
    if (new Set(skills).size !== skills.length) {
      problems.push({ field: "required_skills", message: "each skill can be listed once" });
    }
  }

  if (problems.length > 0 || !parsed.success) return { ok: false, problems };

  const data = parsed.data;
  const received = data.received_at ? new Date(data.received_at) : (known.now ?? new Date());
  return {
    ok: true,
    value: {
      case_id: data.case_id,
      account_id: data.account_id,
      severity: data.severity,
      required_skills: data.required_skills,
      received_at: isoToDb(received.toISOString()),
    },
  };
}
