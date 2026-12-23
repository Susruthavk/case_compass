# API reference

Base URL: `http://localhost:3001`. All responses are JSON. Times are UTC ISO strings, for example `2027-03-15T14:30:00.000Z`.

## Reading

| Endpoint | Returns |
|---|---|
| `GET /health` | API and ClickHouse status |
| `GET /api/skills` | The skill catalogue |
| `GET /api/accounts` | Accounts with criticality 0 to 5 |
| `GET /api/agents` | Agents with skills (and proficiency) and time off |
| `GET /api/availability?at=<ISO time>` | Each agent's local date, time and weekday at that moment, plus shift and time off. `at` defaults to now |
| `GET /api/cases?status=new` | Cases with account name and criticality. `status` is optional (`new`, `assigned`, `needs_escalation`) |
| `GET /api/cases/:id` | One case with its routing records |
| `POST /api/cases/:id/route` | Routes a case that is still `new` (for example a seeded scenario case). 404 if unknown, 409 if already routed |
| `GET /api/reports/outcomes` | Manager view: per target level, how many cases, assigned, escalated, fallback used, escalation rate |
| `GET /api/reports/workload` | Manager view: assigned cases per agent, and how many were Sev-1 or Sev-2 |
| `GET /api/reports/escalations` | Manager view: cases still needing a person to step in, most urgent first |
| `GET /api/routing-records?case_id=S1` | Routing records, newest first. `case_id` is optional |

`/api/availability` returns facts only. Who is eligible is decided by the routing rules, so the screen and the engine cannot disagree.

## Creating a case

```
curl -X POST http://localhost:3001/api/cases \
  -H "Content-Type: application/json" \
  -d '{"account_id":"acc_08","severity":"sev1","required_skills":["replication"],"received_at":"2027-03-17T15:30:00Z"}'
```

| Field | Rule |
|---|---|
| `account_id` | Required, must be an existing account |
| `severity` | Required: `sev1`, `sev2` or `sev3` |
| `required_skills` | Required, 1 to 8 skills from the catalogue, no repeats |
| `received_at` | Optional ISO date time (offsets like `+01:00` are converted to UTC). Defaults to now (see decision D1) |
| `case_id` | Optional (letters, numbers, `_`, `-`). Generated if left out |

Responses: `201` with the saved case, `400` with `{"error":"validation_failed","details":[{"field":"severity","message":"..."}]}` listing every problem, `409` if the `case_id` already exists.

A new case is saved with status `new`. The routing engine is called from this endpoint once it exists.

## What happens when a case is created

`POST /api/cases` saves the case, then routes it straight away:

1. The routing engine decides (rules 1 to 6, plus the `notify` flag for rule 7).
2. One row is added to `routing_records` (append only). It holds who was considered, why each agent was left out or ranked, and who won (rule 8).
3. The case row gets a newer version with status `assigned` or `needs_escalation`.
4. For Sev-1 and Sev-2 cases that were assigned, a mocked webhook is "sent": the message is written to the backend log, nothing leaves the machine.

The answer is the case plus a `routing` object (`decision`, `record_id`, `notification`). If routing fails for an unexpected reason, the case stays `new`, the answer has `routing: null` and a `routing_error`, and `POST /api/cases/:id/route` can try again. A failed webhook never undoes the decision.

## Seeded cases are routed at startup

The 15 seeded cases (S1 to S5 from the brief, C01 to C10 added to cover ties, fallback and escalation) start as `new`.
When the backend starts it routes every case that is still `new`, oldest first, so the load builds up in the order cases arrived and the screens have decisions to show right away. Restarting does not route anything twice, because only `new` cases are routed.

## Manager reports

The three `/api/reports/*` endpoints read the append only `routing_records` table (joined to current cases, accounts and agents with `FINAL`), so they answer from facts that never change.
