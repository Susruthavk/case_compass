import { api } from "../api";
import { Empty, ErrorBox, LevelBadge, Loading, PageHeader, SeverityBadge } from "../components/ui";
import { formatUtc } from "../format";
import { useFetch, usePageTitle } from "../hooks";
import { Link } from "react-router-dom";

// The manager view: three analytical queries on the routing records.
export default function Manager() {
  usePageTitle("Manager view");
  const outcomes = useFetch(api.reportOutcomes);
  const workload = useFetch(api.reportWorkload);
  const escalations = useFetch(api.reportEscalations);

  return (
    <div className="stack">
      <PageHeader title="Manager view">How routing is going, who is carrying the work, and which cases still need a person. Each table is a query on the routing records.</PageHeader>

      <Section title="How routing went, by target level" state={outcomes} emptyText="No routing decisions yet.">
        {(rows) => (
          <table>
            <thead><tr><th scope="col">Target level</th><th scope="col" className="num">Cases</th><th scope="col" className="num">Assigned</th><th scope="col" className="num">Escalated</th><th scope="col" className="num">Fell back to L3</th><th scope="col" className="num">Escalation rate</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.target_level}><th scope="row">{r.target_level}</th><td className="num">{r.cases}</td><td className="num">{r.assigned}</td><td className="num">{r.escalated}</td><td className="num">{r.fallback_used}</td><td className="num">{(r.escalation_rate * 100).toFixed(1)}%</td></tr>
            ))}</tbody>
          </table>
        )}
      </Section>

      <Section title="Who is carrying the work" state={workload} emptyText="No cases have been assigned yet.">
        {(rows) => (
          <table>
            <thead><tr><th scope="col">Agent</th><th scope="col">Level</th><th scope="col">Region</th><th scope="col" className="num">Cases</th><th scope="col" className="num">Sev 1 or Sev 2</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.agent_id}><th scope="row">{r.name}</th><td><LevelBadge level={r.level} /></td><td>{r.region}</td><td className="num">{r.cases}</td><td className="num">{r.urgent_cases}</td></tr>
            ))}</tbody>
          </table>
        )}
      </Section>

      <Section title="Cases that still need a person" state={escalations} emptyText="Nothing is waiting for a person. Every case found an agent.">
        {(rows) => (
          <table>
            <thead><tr><th scope="col">Case</th><th scope="col">Severity</th><th scope="col">Account</th><th scope="col">Target level</th><th scope="col">Received</th><th scope="col">Why</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.case_id}>
                <th scope="row"><Link to={`/cases/${r.case_id}`}>{r.case_id}</Link></th>
                <td><SeverityBadge severity={r.severity} /></td>
                <td>{r.account_name} <span className="muted">(criticality {r.criticality})</span></td>
                <td>{r.target_level}</td><td>{formatUtc(r.received_at)}</td><td>{r.explanation}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Section>
    </div>
  );
}

function Section<T>({ title, state, emptyText, children }: {
  title: string;
  state: { data?: T[]; error?: Error; loading: boolean; reload: () => void };
  emptyText: string;
  children: (rows: T[]) => React.ReactNode;
}) {
  return (
    <section aria-label={title} className="stack">
      <h2>{title}</h2>
      {state.error ? <ErrorBox error={state.error} onRetry={state.reload} />
        : !state.data ? <Loading />
        : state.data.length === 0 ? <Empty title={emptyText} />
        : <div className="table-wrap" role="region" aria-label={title} tabIndex={0}>{children(state.data)}</div>}
    </section>
  );
}
