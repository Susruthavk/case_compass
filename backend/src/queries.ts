import { randomUUID } from "node:crypto";
import { db } from "./db.js";
import { dbToIso, isoToDb } from "./time.js";
import type { NewCase } from "./validation.js";
import type { RoutingRecordRow } from "./routing/record.js";

// Every table that changes over time is a ReplacingMergeTree.
// FINAL gives the newest version of each row, and is_deleted = 0 hides removed rows.
// These strings are exported so they can be tested against a real ClickHouse.
export const SQL = {
  skills: `SELECT skill, description FROM skills FINAL ORDER BY skill`,
  accounts: `SELECT account_id, name, criticality FROM accounts FINAL WHERE is_deleted = 0 ORDER BY account_id`,
  agents: `SELECT agent_id, name, email, region, timezone, toString(level) AS level, severities,
                  work_days, work_start, work_end
           FROM agents FINAL WHERE is_deleted = 0 ORDER BY region, agent_id`,
  agentSkills: `SELECT agent_id, skill, proficiency
                FROM agent_skills FINAL WHERE is_deleted = 0 ORDER BY agent_id, skill`,
  timeOff: `SELECT time_off_id, agent_id, start_at, end_at, note
            FROM time_off FINAL WHERE is_deleted = 0 ORDER BY agent_id, start_at`,
  cases: `SELECT c.case_id AS case_id, c.account_id AS account_id, a.name AS account_name,
                 a.criticality AS criticality, c.severity AS severity, c.required_skills AS required_skills,
                 c.received_at AS received_at, c.status AS status, c.assigned_agent_id AS assigned_agent_id
          FROM cases AS c FINAL
          LEFT JOIN (SELECT account_id, name, criticality FROM accounts FINAL WHERE is_deleted = 0) AS a
            ON a.account_id = c.account_id
          ORDER BY c.received_at, c.case_id`,
  routingRecords: `SELECT record_id, case_id, received_at, decided_at, toString(outcome) AS outcome,
                          target_level, assigned_level, winner_agent_id, used_fallback,
                          candidates, explanation, rules_version
                   FROM routing_records ORDER BY decided_at DESC, record_id`,
  // Load = how many cases an agent currently holds (used by the least loaded tie break).
  load: `SELECT assigned_agent_id AS agent_id, count() AS n
         FROM cases FINAL
         WHERE status = 'assigned' AND assigned_agent_id IS NOT NULL
         GROUP BY assigned_agent_id`,
} as const;

async function rows<T>(query: string, params?: Record<string, unknown>): Promise<T[]> {
  const result = await db.query({ query, query_params: params, format: "JSONEachRow" });
  return result.json<T>();
}

// ---- reads -----------------------------------------------------------------

export const listSkills = () => rows<{ skill: string; description: string }>(SQL.skills);

export const listAccounts = () => rows<{ account_id: string; name: string; criticality: number }>(SQL.accounts);

type AgentRow = {
  agent_id: string; name: string; email: string; region: string; timezone: string; level: string;
  severities: string[]; work_days: number[]; work_start: string; work_end: string;
};

export async function listAgents() {
  const [agents, skills, timeOff] = await Promise.all([
    rows<AgentRow>(SQL.agents),
    rows<{ agent_id: string; skill: string; proficiency: number }>(SQL.agentSkills),
    rows<{ time_off_id: string; agent_id: string; start_at: string; end_at: string; note: string }>(SQL.timeOff),
  ]);
  return agents.map((a) => ({
    ...a,
    skills: skills.filter((s) => s.agent_id === a.agent_id).map((s) => ({ skill: s.skill, proficiency: s.proficiency })),
    time_off: timeOff
      .filter((t) => t.agent_id === a.agent_id)
      .map((t) => ({ time_off_id: t.time_off_id, start_at: dbToIso(t.start_at), end_at: dbToIso(t.end_at), note: t.note })),
  }));
}

type CaseRow = {
  case_id: string; account_id: string; account_name: string | null; criticality: number | null;
  severity: string; required_skills: string[]; received_at: string; status: string; assigned_agent_id: string | null;
};

const shapeCase = (c: CaseRow) => ({ ...c, received_at: dbToIso(c.received_at) });

export async function listCases(status?: string) {
  const all = (await rows<CaseRow>(SQL.cases)).map(shapeCase);
  return status ? all.filter((c) => c.status === status) : all;
}

export async function getCase(caseId: string) {
  return (await listCases()).find((c) => c.case_id === caseId);
}

type RecordRow = {
  record_id: string; case_id: string; received_at: string; decided_at: string; outcome: string;
  target_level: string; assigned_level: string; winner_agent_id: string | null; used_fallback: number;
  candidates: string; explanation: string; rules_version: string;
};

export async function listRoutingRecords(caseId?: string) {
  const all = await rows<RecordRow>(SQL.routingRecords);
  return all
    .filter((r) => !caseId || r.case_id === caseId)
    .map((r) => ({
      ...r,
      received_at: dbToIso(r.received_at),
      decided_at: dbToIso(r.decided_at),
      used_fallback: r.used_fallback === 1,
      candidates: JSON.parse(r.candidates || "[]"),
    }));
}

// ---- writes ----------------------------------------------------------------

export async function caseExists(caseId: string): Promise<boolean> {
  const found = await rows<{ n: string }>(`SELECT count() AS n FROM cases FINAL WHERE case_id = {id:String}`, { id: caseId });
  return Number(found[0]?.n ?? 0) > 0;
}

export async function insertCase(input: NewCase) {
  const case_id = input.case_id ?? `C-${randomUUID().slice(0, 8)}`;
  await db.insert({
    table: "cases",
    values: [{
      case_id,
      account_id: input.account_id,
      severity: input.severity,
      required_skills: input.required_skills,
      received_at: input.received_at,
      status: "new",
      assigned_agent_id: null,
      version: Date.now(),
    }],
    format: "JSONEachRow",
  });
  return case_id;
}

// ---- routing writes ----------------------------------------------------------

// agent_id -> number of cases that agent currently holds
export async function loadByAgent(): Promise<Record<string, number>> {
  const found = await rows<{ agent_id: string; n: string }>(SQL.load);
  const load: Record<string, number> = {};
  for (const row of found) load[row.agent_id] = Number(row.n);
  return load;
}

// Routing decisions are facts, so this only ever adds a row.
export async function insertRoutingRecord(row: RoutingRecordRow) {
  await db.insert({ table: "routing_records", values: [row], format: "JSONEachRow" });
}

// A case changes status over time, so we add a newer version of its row (ReplacingMergeTree).
// +1 keeps this version above the one written a moment ago when the case was created.
export async function updateCaseRouting(
  c: { case_id: string; account_id: string; severity: string; required_skills: string[]; received_at: string },
  status: "assigned" | "needs_escalation",
  agentId: string | null,
) {
  await db.insert({
    table: "cases",
    values: [{
      case_id: c.case_id,
      account_id: c.account_id,
      severity: c.severity,
      required_skills: c.required_skills,
      received_at: isoToDb(c.received_at),
      status,
      assigned_agent_id: agentId,
      version: Date.now() + 1,
    }],
    format: "JSONEachRow",
  });
}
