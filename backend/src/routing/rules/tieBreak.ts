export type TieBreak = "least_loaded" | "round_robin";

// Rule 5: pick the winner from agents already ranked by skill (best first).
// Among them the least loaded wins. If still tied, the first agent_id in the alphabet wins.
export function pickWinner<T extends { agent_id: string }>(
  ranked: Array<{ candidate: T; score: number }>,
  loadByAgent: Record<string, number>,
  tieBreak: TieBreak,
): { winner: T | null; tied: string[]; reason: string } {
  if (tieBreak !== "least_loaded") {
    throw new Error(`tie break ${tieBreak} is not built, only least_loaded is`);
  }

  // nobody to choose from
  if (ranked.length === 0) {
    return { winner: null, tied: [], reason: "Nobody to choose from." };
  }

  // sorted the list, so that the first one has the best score
  const best = ranked[0].score;

  // collect everyone who has the best score
  const tiedOnes: Array<{ candidate: T; score: number }> = [];
  for (const item of ranked) {
    if (Math.abs(item.score - best) < 0.000000001) {
      tiedOnes.push(item);
    }
  }

  // the ids of everyone who is tied
  const tied: string[] = [];
  for (const item of tiedOnes) {
    tied.push(item.candidate.agent_id);
  }

  // only one agent has the best score, so no tie to break
  if (tiedOnes.length === 1) {
    return {
      winner: tiedOnes[0].candidate,
      tied,
      reason: `Best skill score (${best.toFixed(2)}), no tie.`,
    };
  }

  function loadOf(id: string): number {
    return loadByAgent[id] ?? 0;
  }

  // start with the first one, then swap if found the best one
  let winner = tiedOnes[0].candidate;
  for (const item of tiedOnes) {
    const c = item.candidate;
    if (loadOf(c.agent_id) < loadOf(winner.agent_id)) {
      winner = c;
    } else if (loadOf(c.agent_id) === loadOf(winner.agent_id) && c.agent_id < winner.agent_id) {
      winner = c;
    }
  }

  const n = loadOf(winner.agent_id);
  const caseWord = n === 1 ? "case" : "cases";
  return {
    winner,
    tied,
    reason: `Tied on skill score ${best.toFixed(2)} with ${tied.join(", ")}. Least loaded wins: ${winner.agent_id} has ${n} open ${caseWord}.`,
  };
}