import { useState } from "react";
import { api } from "../api";
import { Empty, ErrorBox, LevelBadge, Loading, PageHeader } from "../components/ui";
import { shiftText, skillList } from "../format";
import { useFetch, usePageTitle } from "../hooks";
import type { Agent } from "../types";
import AgentForm from "./AgentForm";

// Screen 1: agent directory with search, filters, and create or edit.
export default function Agents() {
  usePageTitle("Agent directory");
  const agents = useFetch(api.agents);
  const skills = useFetch(api.skills);
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("");
  const [level, setLevel] = useState("");
  const [skill, setSkill] = useState("");
  const [editing, setEditing] = useState<Agent | "new" | null>(null);
  const [saved, setSaved] = useState("");

  const all = agents.data ?? [];
  const q = search.trim().toLowerCase();
  const shown = all.filter((a) =>
    (!q || [a.name, a.agent_id, a.email].some((t) => t.toLowerCase().includes(q))) &&
    (!region || a.region === region) && (!level || a.level === level) && (!skill || a.skills.some((s) => s.skill === skill)));

  return (
    <div className="stack">
      <PageHeader title="Agent directory">Who is on the support team, what they can handle, and when they work. Edit a profile and the next routing decision uses it.</PageHeader>

      {saved && <div className="notice" role="status">{saved}</div>}

      {editing && skills.data && (
        <AgentForm
          key={editing === "new" ? "new" : editing.agent_id}
          agent={editing === "new" ? undefined : editing}
          skills={skills.data}
          onCancel={() => setEditing(null)}
          onSaved={(a) => { setEditing(null); setSaved(`${a.name} was saved.`); agents.reload(); }}
        />
      )}
      {editing && skills.error && <ErrorBox error={skills.error} onRetry={skills.reload} />}

      <section className="stack" aria-labelledby="list-heading">
        <div className="row row-between">
          <h2 id="list-heading">Agents</h2>
          <button type="button" className="button button-primary" onClick={() => { setSaved(""); setEditing("new"); }}>New agent</button>
        </div>

        <div className="card">
          <div className="form-grid" role="search" aria-label="Filter agents">
            <label className="field"><span className="label">Search</span>
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, id or email" /></label>
            <label className="field"><span className="label">Region</span>
              <select value={region} onChange={(e) => setRegion(e.target.value)}><option value="">All regions</option>{["AMER", "EMEA", "APAC"].map((r) => <option key={r}>{r}</option>)}</select></label>
            <label className="field"><span className="label">Level</span>
              <select value={level} onChange={(e) => setLevel(e.target.value)}><option value="">All levels</option>{["L1", "L2", "L3"].map((l) => <option key={l}>{l}</option>)}</select></label>
            <label className="field"><span className="label">Skill</span>
              <select value={skill} onChange={(e) => setSkill(e.target.value)}><option value="">Any skill</option>{(skills.data ?? []).map((s) => <option key={s.skill}>{s.skill}</option>)}</select></label>
          </div>
        </div>

        {agents.error ? (
          <ErrorBox error={agents.error} onRetry={agents.reload} />
        ) : agents.loading && !agents.data ? (
          <Loading label="Loading agents" />
        ) : all.length === 0 ? (
          <Empty title="No agents yet">Add the first agent with the New agent button.</Empty>
        ) : shown.length === 0 ? (
          <Empty title="No agents match these filters">Clear the search or pick another filter.</Empty>
        ) : (
          <div className="table-wrap" role="region" aria-label="Agents" tabIndex={0}>
            <table>
              <caption>Showing {shown.length} of {all.length} agents</caption>
              <thead>
                <tr><th scope="col">Name</th><th scope="col">Level</th><th scope="col">Region and time zone</th><th scope="col">Shift (local)</th>
                  <th scope="col">Severities</th><th scope="col">Skills (proficiency)</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr key={a.agent_id}>
                    <th scope="row">{a.name}<br /><span className="muted small">{a.email}</span></th>
                    <td><LevelBadge level={a.level} /></td>
                    <td>{a.region}<br /><span className="muted small">{a.timezone}</span></td>
                    <td>{shiftText(a)}</td>
                    <td>{a.severities.length > 0 ? a.severities.map((s) => s.replace("sev", "Sev ")).join(", ") : <span className="muted">none, cannot take cases</span>}</td>
                    <td>{skillList(a.skills)}</td>
                    <td><button type="button" className="button button-small" onClick={() => { setSaved(""); setEditing(a); window.scrollTo({ top: 0 }); }}>Edit<span className="sr-only"> {a.name}</span></button></td>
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
