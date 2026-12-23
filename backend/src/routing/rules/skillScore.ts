import type { AgentSkill } from "../types.js";

export const MAX_PROFICIENCY = 5;

export type SkillResult = {
  score: number; 
  matched: AgentSkill[]; 
  missing: string[]; 
};

// Gives one agent a score for how well their skills fit the case
export function scoreSkills(required: string[], agentSkills: AgentSkill[]): SkillResult {
  const matched: AgentSkill[] = [];
  const missing: string[] = [];

  // go through each skill the case needs
  for (const skill of required) {
    const found = agentSkills.find((s) => s.skill === skill);
    if (found) {
      matched.push({ skill, proficiency: found.proficiency });
    } else {
      missing.push(skill);
    }
  }

  if (required.length === 0) {
    return { score: 0, matched, missing };
  }

  let total = 0;
  for (const m of matched) {
    total = total + m.proficiency;
  }

  // the best possible total is 5 for every required skill
  const score = total / (MAX_PROFICIENCY * required.length);
  return { score, matched, missing };
}

export type Candidate = { agent_id: string; skills: AgentSkill[] };

// Puts the candidates in order, best skill fit first
export function rankBySkill<T extends Candidate>(
  candidates: T[],
  required: string[],
  requireSkillMatch: boolean,
): {
  ranked: Array<{ candidate: T } & SkillResult>;
  excluded: Array<{ candidate: T; reason: string }>;
} {
  const ranked: Array<{ candidate: T } & SkillResult> = [];
  const excluded: Array<{ candidate: T; reason: string }> = [];

  for (const candidate of candidates) {
    const result = scoreSkills(required, candidate.skills);

    // if matches are required, leave out agents with none of the skills
    if (requireSkillMatch && result.matched.length === 0) {
      excluded.push({
        candidate,
        reason: `has none of the required skills (${required.join(", ")})`,
      });
    } else {
      ranked.push({ candidate, ...result });
    }
  }

  // highest score first. Equal scores stay in the same order they came in.
  ranked.sort((a, b) => b.score - a.score);

  return { ranked, excluded };
}