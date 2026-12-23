import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api";
import { ErrorBox, Field, groupProblems } from "../components/ui";
import { dayName } from "../format";
import type { Agent, AgentInput, Level, Severity, Skill } from "../types";

const REGIONS = ["AMER", "EMEA", "APAC"];
const LEVELS: Level[] = ["L1", "L2", "L3"];
const SEVERITIES: Severity[] = ["sev1", "sev2", "sev3"];
const ZONES: string[] = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];

// Create (agent is undefined) or edit one agent: profile, severities, shift and skills with proficiency.
export default function AgentForm({ agent, skills, onSaved, onCancel }: {
  agent?: Agent; skills: Skill[]; onSaved: (a: Agent) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(agent?.name ?? "");
  const [email, setEmail] = useState(agent?.email ?? "");
  const [region, setRegion] = useState(agent?.region ?? "AMER");
  const [timezone, setTimezone] = useState(agent?.timezone ?? "");
  const [level, setLevel] = useState<Level>(agent?.level ?? "L1");
  const [severities, setSeverities] = useState<Severity[]>(agent?.severities ?? ["sev3"]);
  const [days, setDays] = useState<number[]>(agent?.work_days ?? [1, 2, 3, 4, 5]);
  const [start, setStart] = useState(agent?.work_start ?? "09:00");
  const [end, setEnd] = useState(agent?.work_end ?? "17:00");
  const [prof, setProf] = useState<Record<string, number>>(Object.fromEntries((agent?.skills ?? []).map((s) => [s.skill, s.proficiency])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const problems = error instanceof ApiError ? groupProblems(error.problems) : {};
  const flip = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body: AgentInput = {
      name, email, region, timezone, level, severities, work_days: days, work_start: start, work_end: end,
      skills: Object.entries(prof).map(([skill, proficiency]) => ({ skill, proficiency })),
    };
    try {
      const saved = agent ? await api.updateAgent(agent.agent_id, body) : await api.createAgent(body);
      onSaved(saved);
    } catch (err) {
      setError(err as Error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card stack" onSubmit={submit} noValidate aria-labelledby="agent-form-heading">
      <h2 id="agent-form-heading">{agent ? `Edit ${agent.name}` : "New agent"}</h2>

      <div className="form-grid">
        <Field label="Name" error={problems.name}><input type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
        <Field label="Email" error={problems.email}><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" /></Field>
        <Field label="Region" error={problems.region}>
          <select value={region} onChange={(e) => setRegion(e.target.value)}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select>
        </Field>
        <Field label="Level" error={problems.level}>
          <select value={level} onChange={(e) => setLevel(e.target.value as Level)}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
        </Field>
        <Field label="Time zone" hint="For example Europe/Berlin" error={problems.timezone}>
          <input type="text" list="zones" value={timezone} onChange={(e) => setTimezone(e.target.value)} autoComplete="off" />
          <datalist id="zones">{ZONES.map((z) => <option key={z} value={z} />)}</datalist>
        </Field>
        <Field label="Shift starts (local)" error={problems.work_start}><input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="Shift ends (local)" hint="Earlier than the start means an overnight shift." error={problems.work_end}>
          <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>

      <fieldset>
        <legend>Work days</legend>
        <div className="checks">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <label key={d} className="check"><input type="checkbox" checked={days.includes(d)} onChange={() => setDays(flip(days, d))} />{dayName(d)}</label>
          ))}
        </div>
        {problems.work_days && <p className="field-error">{problems.work_days.join(". ")}</p>}
      </fieldset>

      <fieldset>
        <legend>Severities this agent can take</legend>
        <div className="checks">
          {SEVERITIES.map((s) => (
            <label key={s} className="check"><input type="checkbox" checked={severities.includes(s)} onChange={() => setSeverities(flip(severities, s))} />{s.replace("sev", "Sev ")}</label>
          ))}
        </div>
        {problems.severities && <p className="field-error">{problems.severities.join(". ")}</p>}
      </fieldset>

      <fieldset>
        <legend>Skills and proficiency (1 basic, 5 expert)</legend>
        <div className="skill-grid">
          {skills.map((s) => {
            const on = s.skill in prof;
            return (
              <div key={s.skill} className="skill-pick">
                <label className="check">
                  <input type="checkbox" checked={on} onChange={() => setProf((p) => { const n = { ...p }; if (on) delete n[s.skill]; else n[s.skill] = 3; return n; })} />
                  {s.skill}
                </label>
                {on && (
                  <label className="row">
                    <span className="sr-only">Proficiency for {s.skill}</span>
                    <select value={prof[s.skill]} onChange={(e) => setProf((p) => ({ ...p, [s.skill]: Number(e.target.value) }))}>
                      {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
                    </select>
                  </label>
                )}
              </div>
            );
          })}
        </div>
        {problems.skills && <p className="field-error">{problems.skills.join(". ")}</p>}
      </fieldset>

      {error && !(error instanceof ApiError && error.problems.length > 0) && <ErrorBox error={error} />}
      {error instanceof ApiError && error.problems.length > 0 && (
        <p className="field-error" role="alert">Please fix the fields marked above, then save again.</p>
      )}

      <div className="row">
        <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Saving..." : agent ? "Save changes" : "Create agent"}</button>
        <button type="button" className="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
