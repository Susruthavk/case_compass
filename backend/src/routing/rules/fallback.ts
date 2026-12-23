import type { Level } from "../types.js";

// Rule 6: work out which group of agents this case can go to.
// `eligible` only has agents who already passed the checks
export function choosePool<T extends { level: Level }>(
  eligible: T[],
  targetLevel: Level,
  fallbackLevel: Level,
): { pool: T[]; poolLevel: Level | null; usedFallback: boolean; escalate: boolean; reason: string } {
  // step 1: who is eligible at the target level
  const atTarget: T[] = [];
  for (const agent of eligible) {
    if (agent.level === targetLevel) {
      atTarget.push(agent);
    }
  }

  if (atTarget.length > 0) {
    const word = atTarget.length === 1 ? "agent" : "agents";
    return {
      pool: atTarget,
      poolLevel: targetLevel,
      usedFallback: false,
      escalate: false,
      reason: `${atTarget.length} eligible ${targetLevel} ${word} at the target level.`,
    };
  }

  // step 2: nobody at the target level, so look at the fallback level
  // a stakeholder request like "give it to anyone online" would be added here, before escalating
  const atFallback: T[] = [];
  for (const agent of eligible) {
    if (agent.level === fallbackLevel) {
      atFallback.push(agent);
    }
  }

  if (atFallback.length > 0) {
    return {
      pool: atFallback,
      poolLevel: fallbackLevel,
      usedFallback: true,
      escalate: false,
      reason: `No eligible ${targetLevel} agents, so fell back to ${fallbackLevel} (${atFallback.length} eligible).`,
    };
  }

  return {
    pool: [],
    poolLevel: null,
    usedFallback: false,
    escalate: true,
    reason: `No eligible ${targetLevel} or ${fallbackLevel} agents, so the case is marked for escalation.`,
  };
}