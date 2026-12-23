import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { validateAgent, validateSkill } from "./agentValidation.js";
import {
  caseExists, getAgent, getCase, insertCase, listAccounts, listAgents, listCases, listRoutingRecords, listSkills,
  reportEscalations, reportOutcomes, reportWorkload, saveAgent, saveSkill,
} from "./queries.js";
import { RoutingError } from "./routing/errors.js";
import { isOnTimeOff } from "./routing/rules/exclusions.js";
import { isWorkingNow } from "./routing/rules/workingNow.js";
import { routeCaseById } from "./service.js";
import { localParts } from "./time.js";
import { validateNewCase } from "./validation.js";

// Express 4 does not catch errors from async handlers by itself, so every handler goes through this.
const handle = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch((err) => {
      if (err instanceof RoutingError) return res.status(err.status).json({ error: err.code, message: err.message });
      next(err);
    });
  };

export const api = Router();

// ---- reference data ----------------------------------------------------------

api.get("/skills", handle(async (_req, res) => res.json(await listSkills())));

api.get("/accounts", handle(async (_req, res) => res.json(await listAccounts())));

// Agent directory: each agent with skills and time off.
api.get("/agents", handle(async (_req, res) => res.json(await listAgents())));

// Availability across regions at one moment (?at=2027-03-17T15:30:00Z, default now).
// It returns the agent's local date, time and weekday, plus their shift and time off, and two answers
// (working_now, on_time_off) that come from the SAME rules the routing engine uses. The screen never
// works these out itself, so the screen and the engine cannot disagree. Whether an agent is eligible
// for a case is still the engine's job (severity, level, skills).
api.get("/availability", handle(async (req, res) => {
  const raw = typeof req.query.at === "string" ? req.query.at : undefined;
  const at = raw ? new Date(raw) : new Date();
  if (Number.isNaN(at.getTime())) {
    return res.status(400).json({ error: "validation_failed", details: [{ field: "at", message: "must be an ISO date time, like 2027-03-17T15:30:00Z" }] });
  }
  const agents = await listAgents();
  res.json({
    at: at.toISOString(),
    agents: agents.map((a) => ({
      agent_id: a.agent_id, name: a.name, region: a.region, level: a.level, timezone: a.timezone,
      ...localParts(at, a.timezone),
      working_now: isWorkingNow({ timezone: a.timezone, work_days: a.work_days, work_start: a.work_start, work_end: a.work_end }, at),
      on_time_off: isOnTimeOff(a.time_off, at),
      shift: { work_days: a.work_days, work_start: a.work_start, work_end: a.work_end },
      severities: a.severities,
      time_off: a.time_off,
    })),
  });
}));

// ---- create and edit: skills and agents -----------------------------------------

// Add a skill to the catalogue.
api.post("/skills", handle(async (req, res) => {
  const checked = validateSkill(req.body);
  if (!checked.ok) return res.status(400).json({ error: "validation_failed", details: checked.problems });
  const existing = await listSkills();
  if (existing.some((s) => s.skill === checked.value.skill)) {
    return res.status(409).json({ error: "conflict", message: `Skill "${checked.value.skill}" already exists` });
  }
  await saveSkill(checked.value);
  res.status(201).json(checked.value);
}));

// Change a skill's description. The name is the key, so it cannot change.
api.put("/skills/:skill", handle(async (req, res) => {
  const existing = await listSkills();
  if (!existing.some((s) => s.skill === req.params.skill)) {
    return res.status(404).json({ error: "not_found", message: `No skill "${req.params.skill}"` });
  }
  const checked = validateSkill(req.body, req.params.skill);
  if (!checked.ok) return res.status(400).json({ error: "validation_failed", details: checked.problems });
  await saveSkill(checked.value);
  res.json(checked.value);
}));

// Create an agent with their skills (and proficiency) and the severities they can take.
api.post("/agents", handle(async (req, res) => {
  const skills = await listSkills();
  const checked = validateAgent(req.body, { skills: new Set(skills.map((s) => s.skill)) });
  if (!checked.ok) return res.status(400).json({ error: "validation_failed", details: checked.problems });
  if (await getAgent(checked.value.agent_id)) {
    return res.status(409).json({ error: "conflict", message: `Agent "${checked.value.agent_id}" already exists` });
  }
  await saveAgent(checked.value);
  res.status(201).json(await getAgent(checked.value.agent_id));
}));

// Edit an agent. The whole profile is sent again, and the skill list replaces the old one.
api.put("/agents/:id", handle(async (req, res) => {
  const before = await getAgent(req.params.id);
  if (!before) return res.status(404).json({ error: "not_found", message: `No agent "${req.params.id}"` });
  const skills = await listSkills();
  const checked = validateAgent(req.body, { skills: new Set(skills.map((s) => s.skill)) }, req.params.id);
  if (!checked.ok) return res.status(400).json({ error: "validation_failed", details: checked.problems });
  const kept = new Set(checked.value.skills.map((s) => s.skill));
  const removed = before.skills.map((s) => s.skill).filter((s) => !kept.has(s));
  await saveAgent(checked.value, removed);
  res.json(await getAgent(req.params.id));
}));

// ---- cases -------------------------------------------------------------------

api.get("/cases", handle(async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  res.json(await listCases(status));
}));

api.get("/cases/:id", handle(async (req, res) => {
  const found = await getCase(req.params.id);
  if (!found) return res.status(404).json({ error: "not_found", message: `No case "${req.params.id}"` });
  res.json({ ...found, routing_records: await listRoutingRecords(found.case_id) });
}));

// Create a case and route it straight away. Validation errors come back as 400 with a list of fields and messages.
// The case is saved first. If routing then fails for an unexpected reason, the case stays "new",
// the answer says why in `routing_error`, and POST /api/cases/:id/route can try again.
api.post("/cases", handle(async (req, res) => {
  const [accounts, skills] = await Promise.all([listAccounts(), listSkills()]);
  const checked = validateNewCase(req.body, {
    accountIds: new Set(accounts.map((a) => a.account_id)),
    skills: new Set(skills.map((s) => s.skill)),
  });
  if (!checked.ok) return res.status(400).json({ error: "validation_failed", details: checked.problems });

  if (checked.value.case_id && (await caseExists(checked.value.case_id))) {
    return res.status(409).json({ error: "conflict", message: `Case "${checked.value.case_id}" already exists` });
  }
  const id = await insertCase(checked.value);
  try {
    const routing = await routeCaseById(id);
    res.status(201).json({ ...(await getCase(id)), routing });
  } catch (err) {
    console.error("routing failed for", id, err);
    res.status(201).json({ ...(await getCase(id)), routing: null, routing_error: err instanceof Error ? err.message : String(err) });
  }
}));

// Route a case that is still "new", for example one of the seeded scenario cases.
api.post("/cases/:id/route", handle(async (req, res) => {
  const routing = await routeCaseById(req.params.id);
  res.json({ ...(await getCase(req.params.id)), routing });
}));

// ---- routing records ---------------------------------------------------------

api.get("/routing-records", handle(async (req, res) => {
  const caseId = typeof req.query.case_id === "string" ? req.query.case_id : undefined;
  res.json(await listRoutingRecords(caseId));
}));

// ---- manager view ------------------------------------------------------------

// How routing went, per target level (cases, assigned, escalated, fallback used, escalation rate).
api.get("/reports/outcomes", handle(async (_req, res) => res.json(await reportOutcomes())));

// Who is carrying the work: assigned cases per agent, and how many were Sev-1 or Sev-2.
api.get("/reports/workload", handle(async (_req, res) => res.json(await reportWorkload())));

// Cases that still need a person to step in, most urgent first.
api.get("/reports/escalations", handle(async (_req, res) => res.json(await reportEscalations())));
