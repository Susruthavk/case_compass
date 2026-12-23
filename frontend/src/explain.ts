import type { CaseDetail, Considered, RoutingRecord } from "./types";

// Turns the list of agents the engine looked at into the groups the explanation screen shows.
export type Groups = {
  winner: Considered | undefined;
  ranked: Considered[]; // were in the pool, did not win, best score first
  excluded: Considered[]; // failed a check (not working, on time off, severity, no skill)
  otherLevel: Considered[]; // eligible, but at a level this case could not use
};

export function groupConsidered(list: Considered[]): Groups {
  return {
    winner: list.find((c) => c.status === "winner"),
    ranked: list.filter((c) => c.status === "ranked").sort((a, b) => (b.score ?? 0) - (a.score ?? 0)),
    excluded: list.filter((c) => c.status === "excluded"),
    otherLevel: list.filter((c) => c.status === "not_in_pool"),
  };
}

// The one sentence at the top of the explanation screen.
export function verdictText(c: CaseDetail, record: RoutingRecord | undefined, nameOf: (id: string) => string): string {
  if (!record) {
    return c.status === "new" ? `Case ${c.case_id} is waiting to be routed.` : `Case ${c.case_id} has no routing record yet.`;
  }
  if (record.outcome === "escalated") {
    return `Case ${c.case_id} needs a person: nobody could take it.`;
  }
  const who = record.winner_agent_id ? nameOf(record.winner_agent_id) : "an agent";
  return `Case ${c.case_id} went to ${who}.`;
}

// Sev 1 and Sev 2 assignments send a (mocked) webhook to the agent. This is rule 7.
export function wasNotified(c: CaseDetail, record: RoutingRecord | undefined): boolean {
  return !!record && record.outcome === "assigned" && (c.severity === "sev1" || c.severity === "sev2");
}

export const scoreText = (score: number | null) => (score === null ? "" : score.toFixed(2));
