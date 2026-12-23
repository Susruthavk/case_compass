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
