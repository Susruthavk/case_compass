// All routing settings live here. 

export const ROUTING_CONFIG = {
  // Bump this when a rule or setting changes. 
  rulesVersion: "v1",

  // Rule 2: account criticality (0 to 5) to decide the support level.
  levelByCriticality: { 0: "L1", 1: "L1", 2: "L1", 3: "L1", 4: "L2", 5: "L2" },

  // Rule 5: breaking a tie between equal agents.
  tieBreak: "least_loaded", // or "round_robin"

  // Rule 6: level to go when nobody at target level is eligible.
  fallbackLevel: "L3",

  // Rule 7: severities triggering the webhook.
  notifySeverities: ["sev1", "sev2"],
} as const;