import { ROUTING_CONFIG } from "../config.js";
import type { Level } from "../types.js";

// Input: the account criticality (0 to 5).
// Output: the support level the case should go to (L1 or L2), read from the config.
export function targetLevel(criticality: number): Level {
  if (!Number.isInteger(criticality) || criticality < 0 || criticality > 5) {
    throw new Error(`criticality must be a whole number from 0 to 5, got ${criticality}`);
  }
  return ROUTING_CONFIG.levelByCriticality[criticality as 0 | 1 | 2 | 3 | 4 | 5];
}