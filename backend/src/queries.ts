import { randomUUID } from "node:crypto";
import { db } from "./db.js";
import { dbToIso, isoToDb } from "./time.js";
import type { NewAgent, NewSkill } from "./agentValidation.js";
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
  // Manager view 1: how routing went, per target level.
  reportOutcomes: `SELECT target_level,
                          count() AS cases,
                          countIf(outcome = 'assigned') AS assigned,
                          countIf(outcome = 'escalated') AS escalated,
                          countIf(used_fallback = 1) AS fallback_used,
                          round(countIf(outcome = 'escalated') / count(), 2) AS escalation_rate
                   FROM routing_records
                   GROUP BY target_level
                   ORDER BY target_level`,
  // Manager view 2: who is carrying the work.
  reportWorkload: `SELECT r.winner_agent_id AS agent_id, a.name AS name, a.level AS level, a.region AS region,
                          count() AS cases,
                          countIf(c.severity IN ('sev1', 'sev2')) AS urgent_cases
                   FROM routing_records AS r
                   LEFT JOIN (SELECT case_id, severity FROM cases FINAL) AS c ON c.case_id = r.case_id
                   LEFT JOIN (SELECT agent_id, name, toString(level) AS level, region
                              FROM agents FINAL WHERE is_deleted = 0) AS a ON a.agent_id = r.winner_agent_id
                   WHERE r.outcome = 'assigned'
                   GROUP BY agent_id, name, level, region
                   ORDER BY cases DESC, agent_id`,
  // Manager view 3: cases that still need a person to step in (most urgent first).
  reportEscalations: `SELECT r.case_id AS case_id, c.severity AS severity, c.account_id AS account_id,
                             acc.name AS account_name, acc.criticality AS criticality,
                             r.target_level AS target_level, r.received_at AS received_at, r.explanation AS explanation
                      FROM routing_records AS r
                      INNER JOIN (SELECT case_id, severity, account_id, status FROM cases FINAL) AS c ON c.case_id = r.case_id
                      LEFT JOIN (SELECT account_id, name, criticality FROM accounts FINAL WHERE is_deleted = 0) AS acc
                        ON acc.account_id = c.account_id
                      WHERE r.outcome = 'escalated' AND c.status = 'needs_escalation'
                      ORDER BY c.severity, r.received_at`,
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

// ---- agent and skill writes ----------------------------------------------------
// Nothing is updated in place. An edit adds a newer version of the row (ReplacingMergeTree),
// and a skill taken away from an agent is added again with is_deleted = 1.

export async function getAgent(agentId: string) {
  return (await listAgents()).find((a) => a.agent_id === agentId);
}

// removedSkills are skills the agent had before and no longer has.
export async function saveAgent(agent: NewAgent, removedSkills: string[] = []) {
  const version = Date.now();
  const skillRows = [
    ...agent.skills.map((s) => ({ agent_id: agent.agent_id, skill: s.skill, proficiency: s.proficiency, is_deleted: 0, version })),
    ...removedSkills.map((skill) => ({ agent_id: agent.agent_id, skill, proficiency: 1, is_deleted: 1, version })),
  ];
  // ClickHouse has no transaction across tables. Skills go in first, then the profile row.
  if (skillRows.length > 0) await db.insert({ table: "agent_skills", values: skillRows, format: "JSONEachRow" });
  await db.insert({
    table: "agents",
    values: [{
      agent_id: agent.agent_id, name: agent.name, email: agent.email, region: agent.region, timezone: agent.timezone,
      level: agent.level, severities: agent.severities, work_days: agent.work_days,
      work_start: agent.work_start, work_end: agent.work_end, is_deleted: 0, version,
    }],
    format: "JSONEachRow",
  });
}

export async function saveSkill(input: NewSkill) {
  await db.insert({ table: "skills", values: [{ ...input, version: Date.now() }], format: "JSONEachRow" });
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

// ---- manager reports ---------------------------------------------------------
// ClickHouse sends counts as text in JSON, so they are turned into numbers here.

export async function reportOutcomes() {
  const found = await rows<Record<string, string | number>>(SQL.reportOutcomes);
  return found.map((r) => ({
    target_level: String(r.target_level),
    cases: Number(r.cases),
    assigned: Number(r.assigned),
    escalated: Number(r.escalated),
    fallback_used: Number(r.fallback_used),
    escalation_rate: Number(r.escalation_rate),
  }));
}

export async function reportWorkload() {
  const found = await rows<Record<string, string | number>>(SQL.reportWorkload);
  return found.map((r) => ({
    agent_id: String(r.agent_id),
    name: String(r.name),
    level: String(r.level),
    region: String(r.region),
    cases: Number(r.cases),
    urgent_cases: Number(r.urgent_cases),
  }));
}

export async function reportEscalations() {
  const found = await rows<Record<string, string | number>>(SQL.reportEscalations);
  return found.map((r) => ({
    case_id: String(r.case_id),
    severity: String(r.severity),
    account_id: String(r.account_id),
    account_name: String(r.account_name),
    criticality: Number(r.criticality),
    target_level: String(r.target_level),
    received_at: dbToIso(String(r.received_at)),
    explanation: String(r.explanation),
  }));
}
