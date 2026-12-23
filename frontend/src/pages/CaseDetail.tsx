import { Link, useParams } from "react-router-dom";
import { api, ApiError } from "../api";
import { ErrorBox, Empty, LevelBadge, Loading, SeverityBadge, StatusBadge } from "../components/ui";
import { formatUtc } from "../format";
import { groupConsidered, scoreText, verdictText, wasNotified } from "../explain";
import { useFetch, usePageTitle } from "../hooks";
import type { Agent, Considered } from "../types";

// Screen 4: why did this case go where it did? Built to be read in under 30 seconds:
// 1. the answer, 2. one sentence of why, 3. the short list of who else was in the running, 4. everyone else.
export default function CaseDetailPage() {
  const { id = "" } = useParams();
  usePageTitle(`Case ${id}`);
  const detail = useFetch(() => api.caseDetail(id), [id]);
  const agents = useFetch(api.agents);

  if (detail.error) {
    const notFound = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <div className="stack">
        <BackLink />
        {notFound ? <Empty title={`No case called "${id}"`}>Check the case id, or go back to the queue.</Empty> : <ErrorBox error={detail.error} onRetry={detail.reload} />}
      </div>
    );
  }
  if (!detail.data) return <div className="stack"><BackLink /><Loading label="Loading the decision" /></div>;

  const c = detail.data;
  const record = c.routing_records[0]; // newest first
  const nameOf = (agentId: string) => agents.data?.find((a: Agent) => a.agent_id === agentId)?.name ?? agentId;
  const groups = groupConsidered(record?.candidates ?? []);
  const escalated = record?.outcome === "escalated";

  return (
    <div className="stack">
      <BackLink />

      <section className={`card verdict ${escalated ? "verdict-escalated" : ""}`} aria-labelledby="verdict">
        <h1 id="verdict">{verdictText(c, record, nameOf)}</h1>
        <div className="facts">
          <span>{c.account_name ?? c.account_id}{c.criticality !== null && ` (criticality ${c.criticality})`}</span>
          <SeverityBadge severity={c.severity} />
          <StatusBadge status={c.status} />
          <span>Needs {c.required_skills.join(", ")}</span>
          <span>Received {formatUtc(c.received_at)}</span>
        </div>
        {record ? (
          <>
            <p className="why"><strong>Why:</strong> {record.explanation}</p>
            <div className="badges">
              <span className="badge badge-level">Target level {record.target_level}</span>
              {record.used_fallback && <span className="badge badge-sev2">Fell back to L3</span>}
              {wasNotified(c, record) && <span className="badge badge-status-assigned">Agent notified (mock webhook)</span>}
              {escalated && <span className="badge badge-status-needs_escalation">Marked for escalation</span>}
              <span className="badge badge-sev3">Rules {record.rules_version}</span>
            </div>
          </>
        ) : (
          <p className="muted">This case has not been routed, so there is nothing to explain yet.</p>
        )}
      </section>

      {record && (
        <>
          {groups.winner && (
            <section className="card" aria-labelledby="winner-h">
              <h2 id="winner-h">Chosen</h2>
              <ul className="agent-list"><AgentRow c={groups.winner} nameOf={nameOf} winner /></ul>
            </section>
          )}

          {groups.ranked.length > 0 && (
            <section className="card" aria-labelledby="ranked-h">
              <h2 id="ranked-h">Also in the running, ranked lower</h2>
              <ul className="agent-list">{groups.ranked.map((x) => <AgentRow key={x.agent_id} c={x} nameOf={nameOf} />)}</ul>
            </section>
          )}

          {groups.excluded.length > 0 && (
            <section className="card" aria-labelledby="excluded-h">
              <h2 id="excluded-h">Not eligible ({groups.excluded.length})</h2>
              <ul className="agent-list">{groups.excluded.map((x) => <AgentRow key={x.agent_id} c={x} nameOf={nameOf} />)}</ul>
            </section>
          )}

          {groups.otherLevel.length > 0 && (
            <section className="card">
              <details>
                <summary>At other levels, not needed ({groups.otherLevel.length})</summary>
                <ul className="agent-list">{groups.otherLevel.map((x) => <AgentRow key={x.agent_id} c={x} nameOf={nameOf} />)}</ul>
              </details>
            </section>
          )}

          <p className="muted small">Decided {formatUtc(record.decided_at)}. Record {record.record_id}. Records are never changed after they are written.</p>
        </>
      )}
    </div>
  );
}

function BackLink() {
  return <p><Link to="/cases">Back to the case queue</Link></p>;
}

function AgentRow({ c, nameOf, winner }: { c: Considered; nameOf: (id: string) => string; winner?: boolean }) {
  return (
    <li className={winner ? "winner-row" : undefined}>
      <span className="agent-name">{nameOf(c.agent_id)} <LevelBadge level={c.level} /></span>
      <span>{c.reason}</span>
      <span className="score">{c.score !== null && <><span className="sr-only">Skill score </span>{scoreText(c.score)}</>}</span>
    </li>
  );
}
