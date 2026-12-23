import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api";
import { Empty, ErrorBox, Field, groupProblems, Loading, PageHeader, SeverityBadge, StatusBadge } from "../components/ui";
import { STATUS_LABEL, formatUtc } from "../format";
import { useFetch, usePageTitle } from "../hooks";
import type { Account, Agent, CaseStatus, CreatedCase, Skill } from "../types";

// Screen 3: create a case and see where it went.
export default function Cases() {
  usePageTitle("Case queue");
  const cases = useFetch(api.cases);
  const accounts = useFetch(api.accounts);
  const skills = useFetch(api.skills);
  const agents = useFetch(api.agents);
  const [filter, setFilter] = useState<"all" | CaseStatus>("all");

  const nameOf = (id: string | null) => (id ? agents.data?.find((a) => a.agent_id === id)?.name ?? id : "");
  const shown = (cases.data ?? []).filter((c) => filter === "all" || c.status === filter).sort((a, b) => b.received_at.localeCompare(a.received_at));

  return (
    <div className="stack">
      <PageHeader title="Case queue">
        Create a case and see where it went. Every case is routed the moment it is created, and each decision has an explanation.
      </PageHeader>

      {accounts.error || skills.error ? (
        <ErrorBox error={(accounts.error ?? skills.error)!} onRetry={() => { accounts.reload(); skills.reload(); }} />
      ) : accounts.data && skills.data ? (
        <NewCaseForm accounts={accounts.data} skills={skills.data} agents={agents.data ?? []} onCreated={cases.reload} />
      ) : (
        <Loading label="Loading the form" />
      )}

      <section aria-labelledby="queue-heading" className="stack">
        <div className="row row-between">
          <h2 id="queue-heading">All cases</h2>
          <label className="row">
            <span className="label">Show</span>
            <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} style={{ width: "auto" }}>
              <option value="all">All statuses</option>
              {(Object.keys(STATUS_LABEL) as CaseStatus[]).map((s) => (
                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
              ))}
            </select>
          </label>
        </div>

        {cases.error ? (
          <ErrorBox error={cases.error} onRetry={cases.reload} />
        ) : cases.loading && !cases.data ? (
          <Loading label="Loading cases" />
        ) : shown.length === 0 ? (
          <Empty title={filter === "all" ? "No cases yet" : `No cases with status "${STATUS_LABEL[filter]}"`}>
            {filter === "all" ? "Create the first one with the form above." : "Pick another status to see more."}
          </Empty>
        ) : (
          <div className="table-wrap" role="region" aria-label="Cases" tabIndex={0}>
            <table>
              <caption>{shown.length} {shown.length === 1 ? "case" : "cases"}, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">Case</th><th scope="col">Account</th><th scope="col">Severity</th>
                  <th scope="col">Needs skills</th><th scope="col">Received</th><th scope="col">Status</th>
                  <th scope="col">Assigned to</th><th scope="col"><span className="sr-only">Details</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.case_id}>
                    <th scope="row">{c.case_id}</th>
                    <td>{c.account_name ?? c.account_id}{c.criticality !== null && <span className="muted"> (criticality {c.criticality})</span>}</td>
                    <td><SeverityBadge severity={c.severity} /></td>
                    <td>{c.required_skills.join(", ")}</td>
                    <td>{formatUtc(c.received_at)}</td>
                    <td><StatusBadge status={c.status} /></td>
                    <td>{nameOf(c.assigned_agent_id) || <span className="muted">nobody</span>}</td>
                    <td><Link to={`/cases/${c.case_id}`}>Why<span className="sr-only"> case {c.case_id}</span></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function NewCaseForm({ accounts, skills, agents, onCreated }: { accounts: Account[]; skills: Skill[]; agents: Agent[]; onCreated: () => void }) {
  const [accountId, setAccountId] = useState("");
  const [severity, setSeverity] = useState("sev3");
  const [picked, setPicked] = useState<string[]>([]);
  const [receivedDate, setReceivedDate] = useState("");
  const [receivedTime, setReceivedTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [created, setCreated] = useState<CreatedCase | null>(null);

  const problems = error instanceof ApiError ? groupProblems(error.problems) : {};
  const toggle = (s: string) => setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCreated(null);
    try {
      // Date and time are typed as UTC. Both empty means "now" (the API fills it in).
      const received_at = receivedDate ? `${receivedDate}T${receivedTime || "00:00"}:00Z` : undefined;
      const result = await api.createCase({ account_id: accountId, severity, required_skills: picked, received_at });
      setCreated(result);
      onCreated();
    } catch (err) {
      setError(err as Error);
    } finally {
      setBusy(false);
    }
  }

  const nameOf = (id: string | null) => agents.find((a) => a.agent_id === id)?.name ?? id ?? "";

  return (
    <form className="card stack" onSubmit={submit} noValidate aria-labelledby="new-case-heading">
      <h2 id="new-case-heading">New case</h2>
      <div className="form-grid">
        <Field label="Account" error={problems.account_id?.map((m) => (m === "account_id is required" ? "Choose an account" : m))}>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-invalid={!!problems.account_id}>
            <option value="">Choose an account</option>
            {accounts.map((a) => (
              <option key={a.account_id} value={a.account_id}>{a.name} (criticality {a.criticality})</option>
            ))}
          </select>
        </Field>
        <Field label="Severity" error={problems.severity}>
          <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="sev1">Sev 1, most urgent</option>
            <option value="sev2">Sev 2</option>
            <option value="sev3">Sev 3</option>
          </select>
        </Field>
        <Field label="Received date (UTC)" hint="Leave both empty to use the current time." error={problems.received_at}>
          <input type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} />
        </Field>
        <Field label="Received time (UTC)">
          <input type="time" value={receivedTime} onChange={(e) => setReceivedTime(e.target.value)} />
        </Field>
      </div>

      <fieldset>
        <legend>Skills the case needs</legend>
        <div className="checks">
          {skills.map((s) => (
            <label key={s.skill} className="check" title={s.description}>
              <input type="checkbox" checked={picked.includes(s.skill)} onChange={() => toggle(s.skill)} />
              {s.skill}
            </label>
          ))}
        </div>
        {problems.required_skills && <p className="field-error">{problems.required_skills.join(". ")}</p>}
      </fieldset>

      {error && !(error instanceof ApiError && error.problems.length > 0) && <ErrorBox error={error} />}
      {error instanceof ApiError && error.problems.length > 0 && (
        <p className="field-error" role="alert">Please fix the fields marked above, then create the case again.</p>
      )}

      <div className="row">
        <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Creating..." : "Create and route case"}</button>
      </div>

      {created && (
        <div className={created.routing?.decision.outcome === "escalated" ? "notice notice-warn" : "notice"} role="status">
          {created.routing_error ? (
            <>Case {created.case_id} was saved, but routing failed: {created.routing_error}. It stays waiting.</>
          ) : created.routing?.decision.outcome === "assigned" ? (
            <>Case {created.case_id} was assigned to <strong>{nameOf(created.routing.decision.assigned_agent_id)}</strong>. <Link to={`/cases/${created.case_id}`}>See why</Link></>
          ) : (
            <>Case {created.case_id} needs a person: nobody could take it. <Link to={`/cases/${created.case_id}`}>See why</Link></>
          )}
        </div>
      )}
    </form>
  );
}
