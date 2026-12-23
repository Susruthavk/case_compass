import { readFileSync } from "node:fs";
import path from "node:path";
import { db } from "./db.js";
import { parseCsv } from "./csv.js";

// Where the clean seed files live. In Docker this is mounted at /seed.
export const SEED_DIR = process.env.SEED_DIR ?? path.resolve(process.cwd(), "../data/seed");

export type AgentRow = {
  agent_id: string;
  name: string;
  email: string;
  region: string;
  timezone: string;
  level: "L1" | "L2" | "L3";
  severities: string[];
  work_days: number[];
  work_start: string;
  work_end: string;
};
export type SkillRow = { skill: string; description: string };
export type AgentSkillRow = { agent_id: string; skill: string; proficiency: number };
export type TimeOffRow = { time_off_id: string; agent_id: string; start_at: string; end_at: string; note: string };
export type AccountRow = { account_id: string; name: string; criticality: number };
export type CaseRow = {
  case_id: string;
  account_id: string;
  severity: "sev1" | "sev2" | "sev3";
  required_skills: string[];
  received_at: string;
  status: "new";
  assigned_agent_id: null;
};

export type SeedData = {
  agents: AgentRow[];
  skills: SkillRow[];
  agent_skills: AgentSkillRow[];
  time_off: TimeOffRow[];
  accounts: AccountRow[];
  cases: CaseRow[];
};

// ---- small parsing helpers ------------------------------------------------

export function splitList(text: string): string[] {
  return text === "" ? [] : text.split("|").map((p) => p.trim());
}

// "2027-03-15T04:00:00Z" -> "2027-03-15 04:00:00.000" (what ClickHouse DateTime64 UTC accepts)
export function toClickHouseDateTime(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(iso)) {
    throw new Error(`Bad UTC timestamp "${iso}", expected like 2027-03-15T04:00:00Z`);
  }
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)}.000`;
}

function integer(value: string, label: string, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${label} must be a whole number from ${min} to ${max}, got "${value}"`);
  }
  return n;
}

function clock(value: string, label: string): string {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error(`${label} must be HH:MM, got "${value}"`);
  return value;
}

// ---- turn the CSV text into checked rows ---------------------------------

export function parseSeed(files: Record<keyof SeedData, string>): SeedData {
  const skills: SkillRow[] = parseCsv(files.skills).map((r) => ({ skill: r.skill, description: r.description }));
  const skillNames = new Set(skills.map((s) => s.skill));

  const agents: AgentRow[] = parseCsv(files.agents).map((r) => {
    if (!["L1", "L2", "L3"].includes(r.level)) throw new Error(`${r.agent_id}: level must be L1, L2 or L3, got "${r.level}"`);
    const severities = splitList(r.severities);
    for (const s of severities) {
      if (!["sev1", "sev2", "sev3"].includes(s)) throw new Error(`${r.agent_id}: unknown severity "${s}"`);
    }
    return {
      agent_id: r.agent_id,
      name: r.name,
      email: r.email,
      region: r.region,
      timezone: r.timezone,
      level: r.level as AgentRow["level"],
      severities,
      work_days: splitList(r.work_days).map((d) => integer(d, `${r.agent_id} work day`, 1, 7)),
      work_start: clock(r.work_start, `${r.agent_id} work_start`),
      work_end: clock(r.work_end, `${r.agent_id} work_end`),
    };
  });
  const agentIds = new Set(agents.map((a) => a.agent_id));

  const agent_skills: AgentSkillRow[] = parseCsv(files.agent_skills).map((r) => {
    if (!agentIds.has(r.agent_id)) throw new Error(`agent_skills: unknown agent "${r.agent_id}"`);
    if (!skillNames.has(r.skill)) throw new Error(`agent_skills: skill "${r.skill}" is not in the catalogue`);
    return {
      agent_id: r.agent_id,
      skill: r.skill,
      proficiency: integer(r.proficiency, `${r.agent_id} ${r.skill} proficiency`, 1, 5),
    };
  });

  const time_off: TimeOffRow[] = parseCsv(files.time_off).map((r) => {
    if (!agentIds.has(r.agent_id)) throw new Error(`time_off ${r.time_off_id}: unknown agent "${r.agent_id}"`);
    const start_at = toClickHouseDateTime(r.start_at);
    const end_at = toClickHouseDateTime(r.end_at);
    if (end_at <= start_at) throw new Error(`time_off ${r.time_off_id}: end must be after start`);
    return { time_off_id: r.time_off_id, agent_id: r.agent_id, start_at, end_at, note: r.note };
  });

  const accounts: AccountRow[] = parseCsv(files.accounts).map((r) => ({
    account_id: r.account_id,
    name: r.name,
    criticality: integer(r.criticality, `${r.account_id} criticality`, 0, 5),
  }));

  const accountIds = new Set(accounts.map((a) => a.account_id));
  const cases: CaseRow[] = parseCsv(files.cases).map((r) => {
    if (!accountIds.has(r.account_id)) throw new Error(`case ${r.case_id}: unknown account "${r.account_id}"`);
    if (!["sev1", "sev2", "sev3"].includes(r.severity)) throw new Error(`case ${r.case_id}: unknown severity "${r.severity}"`);
    const required_skills = splitList(r.required_skills);
    if (required_skills.length === 0) throw new Error(`case ${r.case_id}: needs at least one required skill`);
    for (const s of required_skills) {
      if (!skillNames.has(s)) throw new Error(`case ${r.case_id}: skill "${s}" is not in the catalogue`);
    }
    return {
      case_id: r.case_id,
      account_id: r.account_id,
      severity: r.severity as CaseRow["severity"],
      required_skills,
      received_at: toClickHouseDateTime(r.received_at),
      status: "new",
      assigned_agent_id: null,
    };
  });

  return { agents, skills, agent_skills, time_off, accounts, cases };
}

export function loadSeedFiles(dir: string = SEED_DIR): SeedData {
  const read = (name: string) => readFileSync(path.join(dir, `${name}.csv`), "utf8");
  return parseSeed({
    agents: read("agents"),
    skills: read("skills"),
    agent_skills: read("agent_skills"),
    time_off: read("time_off"),
    accounts: read("accounts"),
    cases: read("cases"),
  });
}

// ---- write to ClickHouse ---------------------------------------------------

async function isEmpty(table: string): Promise<boolean> {
  const result = await db.query({ query: `SELECT count() AS n FROM ${table}`, format: "JSONEachRow" });
  const rows = await result.json<{ n: string }>();
  return Number(rows[0]?.n ?? 0) === 0;
}

// Fills each table from the seed files, but only if that table is empty.
// Safe to run on every start: it never duplicates rows and never overwrites changes.
// To start fresh: docker compose down -v
export async function seedIfEmpty(): Promise<void> {
  const seed = loadSeedFiles();
  const version = Date.now(); // ReplacingMergeTree version column

  const tables: [keyof SeedData, Record<string, unknown>[]][] = [
    ["skills", seed.skills],
    ["agents", seed.agents],
    ["agent_skills", seed.agent_skills],
    ["time_off", seed.time_off],
    ["accounts", seed.accounts],
    ["cases", seed.cases],
  ];

  for (const [table, rows] of tables) {
    if (!(await isEmpty(table))) {
      console.log(`seed: ${table} already has data, skipping`);
      continue;
    }
    await db.insert({
      table,
      values: rows.map((row) => ({ ...row, version })),
      format: "JSONEachRow",
    });
    console.log(`seed: loaded ${rows.length} rows into ${table}`);
  }
}
