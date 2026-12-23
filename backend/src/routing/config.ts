// All routing settings live here. 

export const ROUTING_CONFIG = {
  // Bump this when a rule or setting changes.
  rulesVersion: "v1",

  // Rule 2: account criticality (0 to 5) decides the support level.
  levelByCriticality: { 0: "L1", 1: "L1", 2: "L1", 3: "L1", 4: "L2", 5: "L2" },

  // Rule 4: if true, agents with none of the required skills are excluded. If false, they rank last.
  requireSkillMatch: false,

  // Rule 5: how to break a tie between equal agents.
  tieBreak: "least_loaded", // or "round_robin"

  // Rule 6: when nobody at the target level is eligible, try the level next.
  fallbackLevel: "L3",

  // Rule 7: severities triggering the webhook.
  notifySeverities: ["sev1", "sev2"],
} as const;