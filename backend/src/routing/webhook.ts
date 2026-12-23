import type { Decision, EngineCase } from "./engine.js";
import type { Severity } from "./types.js";

// Rule 7: Sev-1 and Sev-2 cases tell the agent through a webhook. The webhook is MOCKED:
// nothing leaves the machine, the message is written to the log so you can see exactly what would be sent.

export type NotifyAgent = { agent_id: string; name: string; email: string };

export type WebhookPayload = {
  event: "case.assigned";
  case_id: string;
  severity: Severity;
  received_at: string; // ISO, UTC
  agent: NotifyAgent;
  rules_version: string;
  summary: string;
};

// Build the message to send, or null when nobody should be told.
export function buildWebhookPayload(decision: Decision, c: EngineCase, agents: NotifyAgent[]): WebhookPayload | null {
  // nobody to tell: sev3, escalated, or no agent
  if (!decision.notify || decision.assigned_agent_id === null) {
    return null;
  }

  // find the winner in the list of agents
  let winner: NotifyAgent | undefined;
  for (const agent of agents) {
    if (agent.agent_id === decision.assigned_agent_id) {
      winner = agent;
    }
  }

  if (winner === undefined) {
    throw new Error(`winner ${decision.assigned_agent_id} is not in the agent list`);
  }

  return {
    event: "case.assigned",
    case_id: c.case_id,
    severity: c.severity,
    received_at: c.received_at.toISOString(),
    // only the three fields the webhook needs, nothing else about the agent
    agent: { agent_id: winner.agent_id, name: winner.name, email: winner.email },
    rules_version: decision.rules_version,
    summary: decision.summary,
  };
}

export type WebhookResult = { delivered: boolean; mocked: true; error?: string };

const WEBHOOK_URL = process.env.WEBHOOK_URL ?? "https://hooks.example.invalid/support-agents";

// The mocked sender. It logs the message and says it was delivered.
// If sending ever fails it reports that instead of throwing, so a webhook problem can never undo a routing decision.
export async function sendWebhook(
  payload: WebhookPayload,
  log: (...args: unknown[]) => void = console.log,
): Promise<WebhookResult> {
  try {
    log(`[mock webhook] POST ${WEBHOOK_URL}`, JSON.stringify(payload));
    return { delivered: true, mocked: true };
  } catch (err) {
    return { delivered: false, mocked: true, error: err instanceof Error ? err.message : String(err) };
  }
}