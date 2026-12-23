import { isoToDb } from "../time.js";
import type { Decision, EngineCase } from "./engine.js";

// One row for the routing_records table (rule 8). The table is append only: we add rows, never change them.
export type RoutingRecordRow = {
  record_id: string;
  case_id: string;
  received_at: string; // database format: "2027-03-15 14:30:00.000" (UTC)
  outcome: "assigned" | "escalated";
  target_level: string;
  assigned_level: string; // the level of the winner, or "none" when escalated
  winner_agent_id: string | null;
  used_fallback: 0 | 1;
  candidates: string; // JSON text of decision.considered: everyone looked at, with status, reason and score
  explanation: string; // the decision summary
  rules_version: string;
};

// Turn a decision into a row. Nothing is saved here, this only builds the row.
export function buildRoutingRecord(decision: Decision, c: EngineCase, recordId: string): RoutingRecordRow {
  // find the agent who won, and use their level
  // if nobody won (escalated), the level is "none"
  let assignedLevel = "none";
  for (const item of decision.considered) {
    if (item.status === "winner") {
      assignedLevel = item.level;
    }
  }

  return {
    record_id: recordId,
    case_id: c.case_id,
    received_at: isoToDb(c.received_at.toISOString()),
    outcome: decision.outcome,
    target_level: decision.target_level,
    assigned_level: assignedLevel,
    winner_agent_id: decision.assigned_agent_id,
    used_fallback: decision.used_fallback ? 1 : 0, // the table stores 1 or 0
    candidates: JSON.stringify(decision.considered), // everyone we looked at, as text
    explanation: decision.summary,
    rules_version: decision.rules_version,
  };
}