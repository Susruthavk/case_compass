import type {
  Account, Agent, AgentInput, Availability, CaseDetail, CaseItem, CreatedCase, EscalationRow, OutcomeRow, Skill, WorkloadRow,
} from "./types";

// One problem the API found in a request, for example { field: "timezone", message: "must be ..." }.
export type Problem = { field: string; message: string };

export class ApiError extends Error {
  status: number;
  problems: Problem[];
  constructor(status: number, message: string, problems: Problem[] = []) {
    super(message);
    this.status = status;
    this.problems = problems;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Cannot reach the API. Check that the backend is running, then try again.");
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // not JSON, handled below
  }
  if (!res.ok) {
    const e = (data ?? {}) as { message?: string; details?: Problem[] };
    const problems = Array.isArray(e.details) ? e.details : [];
    const message =
      e.message ?? (problems.length > 0 ? "Some fields need fixing." : `The API answered with an error (${res.status}).`);
    throw new ApiError(res.status, message, problems);
  }
  return data as T;
}

export const api = {
  skills: () => request<Skill[]>("GET", "/api/skills"),
  accounts: () => request<Account[]>("GET", "/api/accounts"),
  agents: () => request<Agent[]>("GET", "/api/agents"),
  createAgent: (body: AgentInput) => request<Agent>("POST", "/api/agents", body),
  updateAgent: (id: string, body: AgentInput) => request<Agent>("PUT", `/api/agents/${encodeURIComponent(id)}`, body),
  availability: (at: string) => request<Availability>("GET", `/api/availability?at=${encodeURIComponent(at)}`),
  cases: () => request<CaseItem[]>("GET", "/api/cases"),
  caseDetail: (id: string) => request<CaseDetail>("GET", `/api/cases/${encodeURIComponent(id)}`),
  createCase: (body: { account_id: string; severity: string; required_skills: string[]; received_at?: string }) =>
    request<CreatedCase>("POST", "/api/cases", body),
  reportOutcomes: () => request<OutcomeRow[]>("GET", "/api/reports/outcomes"),
  reportWorkload: () => request<WorkloadRow[]>("GET", "/api/reports/workload"),
  reportEscalations: () => request<EscalationRow[]>("GET", "/api/reports/escalations"),
};
