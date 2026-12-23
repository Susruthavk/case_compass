import { describe, expect, it, vi } from "vitest";
import { buildWebhookPayload, sendWebhook } from "./webhook.js";
import type { Decision, EngineCase } from "./engine.js";

const theCase: EngineCase = {
  case_id: "S2",
  received_at: new Date("2027-03-17T15:30:00Z"),
  severity: "sev1",
  required_skills: ["replication"],
  account_criticality: 5,
};

const decision: Decision = {
  case_id: "S2",
  rules_version: "v1",
  target_level: "L2",
  outcome: "assigned",
  assigned_agent_id: "carla",
  used_fallback: false,
  notify: true,
  considered: [],
  summary: "carla was chosen.",
};

const agents = [
  { agent_id: "omar", name: "Omar", email: "omar@example.com", level: "L2" },
  { agent_id: "carla", name: "Carla", email: "carla@example.com", level: "L2" },
];

describe("buildWebhookPayload", () => {
  it("builds the message for the winner", () => {
    expect(buildWebhookPayload(decision, theCase, agents)).toEqual({
      event: "case.assigned",
      case_id: "S2",
      severity: "sev1",
      received_at: "2027-03-17T15:30:00.000Z",
      agent: { agent_id: "carla", name: "Carla", email: "carla@example.com" },
      rules_version: "v1",
      summary: "carla was chosen.",
    });
  });

  it("returns null when the decision says not to notify", () => {
    expect(buildWebhookPayload({ ...decision, notify: false }, { ...theCase, severity: "sev3" }, agents)).toBeNull();
  });

  it("returns null when the case was escalated", () => {
    const escalated: Decision = { ...decision, outcome: "escalated", assigned_agent_id: null, notify: false };
    expect(buildWebhookPayload(escalated, theCase, agents)).toBeNull();
  });

  it("returns null when notify is true but nobody was assigned", () => {
    expect(buildWebhookPayload({ ...decision, assigned_agent_id: null }, theCase, agents)).toBeNull();
  });

  it("throws and names the agent when the winner is not in the list", () => {
    expect(() => buildWebhookPayload({ ...decision, assigned_agent_id: "ghost" }, theCase, agents)).toThrow(/ghost/);
  });
});

describe("sendWebhook (mocked)", () => {
  const payload = buildWebhookPayload(decision, theCase, agents)!;

  it("logs the message once and reports it as delivered but mocked", async () => {
    const log = vi.fn();
    const result = await sendWebhook(payload, log);
    expect(result).toEqual({ delivered: true, mocked: true });
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0].join(" "))).toContain("carla@example.com");
  });

  it("reports a failure instead of throwing", async () => {
    const result = await sendWebhook(payload, () => {
      throw new Error("log is broken");
    });
    expect(result.delivered).toBe(false);
    expect(result.error).toMatch(/broken/);
  });
});
