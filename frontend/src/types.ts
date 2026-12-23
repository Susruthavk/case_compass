// Shapes of the data the API returns. They match backend/src/queries.ts and routes.ts.

export type Level = "L1" | "L2" | "L3";
export type Severity = "sev1" | "sev2" | "sev3";
export type CaseStatus = "new" | "assigned" | "needs_escalation";

export type Skill = { skill: string; description: string };
export type Account = { account_id: string; name: string; criticality: number };
export type AgentSkill = { skill: string; proficiency: number };
export type TimeOff = { time_off_id: string; start_at: string; end_at: string; note: string };

export type Agent = {
  agent_id: string;
  name: string;
  email: string;
  region: string;
  timezone: string;
  level: Level;
  severities: Severity[];
  work_days: number[];
  work_start: string;
  work_end: string;
  skills: AgentSkill[];
  time_off: TimeOff[];
};

// The body sent when creating or editing an agent.
export type AgentInput = Omit<Agent, "time_off" | "agent_id"> & { agent_id?: string };

export type CaseItem = {
  case_id: string;
  account_id: string;
  account_name: string | null;
  criticality: number | null;
  severity: Severity;
  required_skills: string[];
  received_at: string;
  status: CaseStatus;
  assigned_agent_id: string | null;
};

// One agent the engine looked at (rule 8).
export type Considered = {
  agent_id: string;
  level: Level;
  status: "excluded" | "not_in_pool" | "ranked" | "winner";
  reason: string;
  score: number | null;
};

export type RoutingRecord = {
  record_id: string;
  case_id: string;
  received_at: string;
  decided_at: string;
  outcome: "assigned" | "escalated";
  target_level: Level;
  assigned_level: string;
  winner_agent_id: string | null;
  used_fallback: boolean;
  candidates: Considered[];
  explanation: string;
  rules_version: string;
};

export type CaseDetail = CaseItem & { routing_records: RoutingRecord[] };

export type RoutingResult = {
  decision: { outcome: "assigned" | "escalated"; assigned_agent_id: string | null; summary: string; notify: boolean };
  record_id: string;
};
export type CreatedCase = CaseItem & { routing: RoutingResult | null; routing_error?: string };

export type AvailabilityAgent = {
  agent_id: string;
  name: string;
  region: string;
  level: Level;
  timezone: string;
  local_date: string;
  local_time: string;
  local_weekday: number;
  working_now: boolean;
  on_time_off: boolean;
  shift: { work_days: number[]; work_start: string; work_end: string };
  severities: Severity[];
  time_off: TimeOff[];
};
export type Availability = { at: string; agents: AvailabilityAgent[] };

export type OutcomeRow = {
  target_level: string; cases: number; assigned: number; escalated: number; fallback_used: number; escalation_rate: number;
};
export type WorkloadRow = { agent_id: string; name: string; level: string; region: string; cases: number; urgent_cases: number };
export type EscalationRow = {
  case_id: string; severity: Severity; account_id: string; account_name: string; criticality: number;
  target_level: string; received_at: string; explanation: string;
};
