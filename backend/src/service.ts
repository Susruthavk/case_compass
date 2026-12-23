import { randomUUID } from "node:crypto";
import { getCase, insertRoutingRecord, listAgents, listCases, loadByAgent, updateCaseRouting } from "./queries.js";
import { routeCase, type Decision, type EngineAgent, type EngineCase } from "./routing/engine.js";
import { RoutingError } from "./routing/errors.js";
import { buildRoutingRecord } from "./routing/record.js";
import { buildWebhookPayload, sendWebhook, type WebhookPayload, type WebhookResult } from "./routing/webhook.js";
import type { Level, Severity } from "./routing/types.js";

export type RouteResult = {
  decision: Decision;
  record_id: string;
  notification: { payload: WebhookPayload; result: WebhookResult } | null;
};

// Routes one saved case end to end: decide, save the record, update the case, tell the agent.
// The order matters. The record is saved first, because it is the proof of what happened.
// The webhook is last, and a webhook problem never undoes the decision.
export async function routeCaseById(
  caseId: string,
  send: (payload: WebhookPayload) => Promise<WebhookResult> = sendWebhook,
): Promise<RouteResult> {
  const found = await getCase(caseId);
  if (!found) throw new RoutingError(404, "not_found", `No case "${caseId}"`);
  if (found.status !== "new") {
    throw new RoutingError(409, "already_routed", `Case "${caseId}" is already ${found.status}`);
  }
  if (found.criticality === null) {
    throw new RoutingError(422, "unknown_account", `Case "${caseId}" points to an account that does not exist`);
  }

  const people = await listAgents();
  const agents: EngineAgent[] = people.map((a) => ({
    agent_id: a.agent_id,
    name: a.name,
    level: a.level as Level,
    skills: a.skills,
    severities: a.severities,
    shift: { timezone: a.timezone, work_days: a.work_days, work_start: a.work_start, work_end: a.work_end },
    time_off: a.time_off.map((t) => ({ start_at: t.start_at, end_at: t.end_at })),
  }));

  const engineCase: EngineCase = {
    case_id: found.case_id,
    received_at: new Date(found.received_at),
    severity: found.severity as Severity,
    required_skills: found.required_skills,
    account_criticality: found.criticality,
  };

  const decision = routeCase(engineCase, agents, await loadByAgent());

  const record = buildRoutingRecord(decision, engineCase, randomUUID());
  await insertRoutingRecord(record);
  await updateCaseRouting(found, decision.outcome === "assigned" ? "assigned" : "needs_escalation", decision.assigned_agent_id);

  let notification: RouteResult["notification"] = null;
  const payload = buildWebhookPayload(decision, engineCase, people);
  if (payload) {
    let result: WebhookResult;
    try {
      result = await send(payload);
    } catch (err) {
      result = { delivered: false, mocked: true, error: err instanceof Error ? err.message : String(err) };
    }
    notification = { payload, result };
  }

  return { decision, record_id: record.record_id, notification };
}

// Routes every case that is still "new", oldest first, so the load builds up in the order cases arrived.
// Used at startup for the seeded cases. One broken case is logged and skipped, it never stops the others.
export async function routeAllNew(
  send: (payload: WebhookPayload) => Promise<WebhookResult> = sendWebhook,
): Promise<{ routed: number; failed: number }> {
  let routed = 0;
  let failed = 0;
  for (const waiting of await listCases("new")) {
    try {
      await routeCaseById(waiting.case_id, send);
      routed++;
    } catch (err) {
      failed++;
      console.error(`could not route ${waiting.case_id}:`, err);
    }
  }
  return { routed, failed };
}
