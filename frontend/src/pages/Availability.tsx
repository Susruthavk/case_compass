import { useState } from "react";
import { api } from "../api";
import { Empty, ErrorBox, LevelBadge, Loading, PageHeader } from "../components/ui";
import { formatUtc, shiftText } from "../format";
import { useFetch, usePageTitle } from "../hooks";
import { clipToDay, percentOfDay, shiftWindows, startOfUtcDay } from "../timeline";
import type { AvailabilityAgent } from "../types";

// The seed data covers the week of 15 to 19 March 2027, so that is where the screen opens.
const SCENARIO = { date: "2027-03-17", time: "15:30" };
const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);

// Screen 2: who works when, across regions, with time off. One UTC day, with a marker at the chosen moment.
export default function Availability() {
  usePageTitle("Availability");
  const [date, setDate] = useState(SCENARIO.date);
  const [time, setTime] = useState(SCENARIO.time);
  const at = date && time ? `${date}T${time}:00Z` : "";
  const data = useFetch(() => (at ? api.availability(at) : Promise.reject(new Error("Pick a date and a time."))), [at]);

  const useNow = () => {
    const n = new Date().toISOString();
    setDate(n.slice(0, 10));
    setTime(n.slice(11, 16));
  };

  const dayStart = at ? startOfUtcDay(new Date(at).getTime()) : 0;
  const regions = ["AMER", "EMEA", "APAC"];

  return (
    <div className="stack">
      <PageHeader title="Availability">
        Who is working, and who is off, across regions at one moment. Shifts are shown in UTC so regions line up. The answers come from the same rules the router uses.
      </PageHeader>

      <div className="card">
        <div className="row">
          <label className="field"><span className="label">Date (UTC)</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field"><span className="label">Time (UTC)</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
          <button type="button" className="button" onClick={() => { setDate(SCENARIO.date); setTime(SCENARIO.time); }}>Scenario week (Wed 17 Mar)</button>
          <button type="button" className="button" onClick={useNow}>Now</button>
        </div>
        <p className="hint" style={{ marginTop: 8 }}>The sample data covers 15 to 19 March 2027.</p>
      </div>

      {data.error ? (
        <ErrorBox error={data.error} onRetry={data.reload} />
      ) : !data.data ? (
        <Loading label="Loading availability" />
      ) : data.data.agents.length === 0 ? (
        <Empty title="No agents yet">Add agents in the directory to see their shifts here.</Empty>
      ) : (
        <>
          <div className="legend" aria-hidden="true">
            <span><span className="swatch swatch-shift" />On shift</span>
            <span><span className="swatch swatch-off" />Time off</span>
            <span><span className="swatch swatch-now" />Chosen moment ({hhmm(new Date(data.data.at).getTime())} UTC)</span>
          </div>
          <section className="timeline" aria-label={`Availability on ${formatUtc(data.data.at)}`}>
            <div className="tl-grid">
              <div className="tl-head">
                <div className="tl-who"><strong>{formatUtc(data.data.at)}</strong></div>
                <div className="tl-axis" aria-hidden="true">
                  {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
                    <span key={h} style={{ left: `${(h / 24) * 100}%` }}>{String(h % 24).padStart(2, "0")}:00</span>
                  ))}
                </div>
              </div>
              {regions.map((r) => {
                const rows = data.data!.agents.filter((a) => a.region === r);
                if (rows.length === 0) return null;
                return (
                  <div key={r}>
                    <div className="tl-region">{r}</div>
                    {rows.map((a) => <Row key={a.agent_id} a={a} dayStart={dayStart} at={new Date(data.data!.at).getTime()} />)}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function statusOf(a: AvailabilityAgent): string {
  if (a.on_time_off) return "On time off";
  return a.working_now ? "Working now" : "Off shift";
}

function Row({ a, dayStart, at }: { a: AvailabilityAgent; dayStart: number; at: number }) {
  const bars = shiftWindows({ timezone: a.timezone, ...a.shift }, dayStart);
  const offs = a.time_off.map((t) => clipToDay(t.start_at, t.end_at, dayStart)).filter((w): w is NonNullable<typeof w> => w !== null);
  const status = statusOf(a);
  const summary = `${a.name}, ${a.level}, ${status}. Local time ${a.local_time}. Shift ${shiftText(a.shift)} in ${a.timezone}.`;
  return (
    <div className="tl-row">
      <div className="tl-who">
        <strong>{a.name} <LevelBadge level={a.level} /></strong>
        <span className={a.working_now && !a.on_time_off ? "" : "muted"}>{status}</span>
        <span className="muted"> · local {a.local_time}</span>
        <br /><span className="muted small">{shiftText(a.shift)} ({a.timezone})</span>
      </div>
      <div className="tl-track" role="img" aria-label={summary}>
        {bars.map((w, i) => (
          <div key={i} className="tl-bar" title={`On shift ${hhmm(w.start)} to ${hhmm(w.end === dayStart + 86400000 ? w.end - 60000 : w.end)} UTC`}
            style={{ left: `${percentOfDay(w.start, dayStart)}%`, width: `${percentOfDay(w.end, dayStart) - percentOfDay(w.start, dayStart)}%` }} />
        ))}
        {offs.map((w, i) => (
          <div key={i} className="tl-off" title={`Time off ${hhmm(w.start)} to ${hhmm(w.end)} UTC`}
            style={{ left: `${percentOfDay(w.start, dayStart)}%`, width: `${percentOfDay(w.end, dayStart) - percentOfDay(w.start, dayStart)}%` }} />
        ))}
        <div className="tl-marker" style={{ left: `${percentOfDay(at, dayStart)}%` }} />
      </div>
    </div>
  );
}
