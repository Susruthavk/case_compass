import { ROUTING_CONFIG } from "./config.js";
import { localParts } from "../time.js";
import { targetLevel } from "./rules/targetLevel.js";
import { isWorkingNow } from "./rules/workingNow.js";
import { isOnTimeOff, canTakeSeverity } from "./rules/exclusions.js";
import { rankBySkill } from "./rules/skillScore.js";
import { pickWinner, type TieBreak } from "./rules/tieBreak.js";
import { choosePool } from "./rules/fallback.js";
import type { AgentSkill, Level, Severity, Shift, TimeOffWindow } from "./types.js";

const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// One agent, with everything the rules need to know about them.
export type EngineAgent = {
  agent_id: string;
  name: string;
  level: Level;
  skills: AgentSkill[];
  severities: string[]; // severities this agent may take. An empty list means none.
  shift: Shift;
  time_off: TimeOffWindow[];
};

// One case to route. `received_at` is the "now" for every check (Pav confirmed this).
export type EngineCase = {
  case_id: string;
  received_at: Date;
  severity: Severity;
  required_skills: string[];
  account_criticality: number;
};

// The settings the engine reads. Normally ROUTING_CONFIG. Tests pass their own.
export type Settings = {
  rulesVersion: string;
  requireSkillMatch: boolean;
  tieBreak: TieBreak;
  fallbackLevel: Level;
  notifySeverities: readonly string[];
};

// What happened to one agent. Every agent we looked at gets exactly one of these (rule 8).
//  excluded     = failed a check (not working now, on time off, severity not allowed, no skill match)
//  not_in_pool  = passed the checks but is at a level this case cannot use
//  ranked       = was in the pool and ranked, but did not win
//  winner       = got the case
export type Considered = {
  agent_id: string;
  level: Level;
  status: "excluded" | "not_in_pool" | "ranked" | "winner";
  reason: string; // one plain sentence
  score: number | null; // skill score when the agent was ranked, otherwise null
};

export type Decision = {
  case_id: string;
  rules_version: string;
  target_level: Level;
  outcome: "assigned" | "escalated";
  assigned_agent_id: string | null; // null when escalated
  used_fallback: boolean;
  notify: boolean; // true when assigned and the severity is in notifySeverities (rule 7)
  considered: Considered[]; // one entry per agent, in the same order as the input
  summary: string; // one or two sentences a manager can read in a few seconds
};

// Routes one case. It only decides. It does not write to the database or send anything.
// That keeps it easy to test and easy to explain.
export function routeCase(
  c: EngineCase,
  agents: EngineAgent[],
  loadByAgent: Record<string, number>,
  settings: Settings = ROUTING_CONFIG,
): Decision {
  // rules 1 and 2: which level does this case need
  const target = targetLevel(c.account_criticality);

  // what happened to each agent, kept by agent id
  const notes = new Map<string, Considered>();

  // small helper to write down what happened to one agent
  function note(agent: EngineAgent, status: Considered["status"], reason: string, score: number | null) {
    notes.set(agent.agent_id, { agent_id: agent.agent_id, level: agent.level, status, reason, score });
  }

  // rule 3: keep agents who are working now, not on time off, and allowed this severity
  // anyone left out gets a reason written down
  const eligible: EngineAgent[] = [];
  for (const agent of agents) {
    if (!isWorkingNow(agent.shift, c.received_at)) {
      const p = localParts(c.received_at, agent.shift.timezone);
      // name the weekday too, so "14:30 on a day off" does not look like it is inside the shift
      const days = [...agent.shift.work_days].sort((a, b) => a - b).map((d) => DAY_NAMES[d]).join(", ");
      note(
        agent,
        "excluded",
        `Not working now: it is ${DAY_NAMES[p.local_weekday]} ${p.local_time} in ${agent.shift.timezone}, and the shift is ${days} ${agent.shift.work_start} to ${agent.shift.work_end}.`,
        null,
      );
    } else if (isOnTimeOff(agent.time_off, c.received_at)) {
      note(agent, "excluded", "On time off.", null);
    } else if (!canTakeSeverity(agent.severities, c.severity)) {
      note(agent, "excluded", `Not allowed to take ${c.severity} cases.`, null);
    } else {
      eligible.push(agent);
    }
  }

  // rule 6: pick the group of agents (target level, else fallback level, else nobody)
  const choice = choosePool(eligible, target, settings.fallbackLevel);

  // agents who passed the checks but are at the wrong level
  for (const agent of eligible) {
    if (!choice.pool.includes(agent)) {
      if (agent.level === settings.fallbackLevel) {
        note(
          agent,
          "not_in_pool",
          `Eligible, but ${target} agents were available. ${agent.level} is only used when no ${target} agent can take the case.`,
          null,
        );
      } else {
        note(agent, "not_in_pool", `Eligible, but this case needs ${target} agents, so ${agent.level} agents are not used for it.`, null);
      }
    }
  }

  // small helper to build the final answer. Every agent is listed in the order we got them.
  function finish(outcome: "assigned" | "escalated", winnerId: string | null, summary: string): Decision {
    const considered: Considered[] = [];
    for (const agent of agents) {
      considered.push(notes.get(agent.agent_id)!);
    }
    return {
      case_id: c.case_id,
      rules_version: settings.rulesVersion,
      target_level: target,
      outcome,
      assigned_agent_id: winnerId,
      used_fallback: choice.usedFallback,
      // rule 7: only tell someone when a person got the case and it is serious enough
      notify: outcome === "assigned" && settings.notifySeverities.includes(c.severity),
      considered,
      summary,
    };
  }

  // nobody at the target level or the fallback level, so escalate
  if (choice.escalate) {
    return finish("escalated", null, choice.reason);
  }

  // rule 4: rank the group by skill
  const ranking = rankBySkill(choice.pool, c.required_skills, settings.requireSkillMatch);
  for (const item of ranking.excluded) {
    note(item.candidate, "excluded", `Left out: ${item.reason}.`, null);
  }

  // the skill check left nobody, so escalate
  if (ranking.ranked.length === 0) {
    return finish("escalated", null, `${choice.reason} Nobody has a required skill, so the case is marked for escalation.`);
  }

  // rule 5: pick the winner, breaking ties
  const pick = pickWinner(ranking.ranked, loadByAgent, settings.tieBreak);
  const winner = pick.winner;
  if (winner === null) {
    return finish("escalated", null, "Could not choose a winner, so the case is marked for escalation.");
  }

  // rule 8: write down what happened to everyone who was ranked
  for (const item of ranking.ranked) {
    const id = item.candidate.agent_id;
    if (id === winner.agent_id) {
      note(item.candidate, "winner", `Won. ${pick.reason}`, item.score);
    } else if (pick.tied.includes(id)) {
      const load = loadByAgent[id] ?? 0;
      note(item.candidate, "ranked", `Tied on skill score ${item.score.toFixed(2)} but lost on load (${load} open).`, item.score);
    } else if (item.score === 0) {
      note(item.candidate, "ranked", "No matching skill (score 0.00), so ranked behind agents who have one.", item.score);
    } else {
      note(item.candidate, "ranked", `Skill score ${item.score.toFixed(2)}, lower than the winner.`, item.score);
    }
  }

  return finish("assigned", winner.agent_id, `${choice.reason} ${winner.name} was chosen. ${pick.reason}`);
}
