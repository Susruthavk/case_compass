# CaseCompass

Who should own this case, and why?

CaseCompass is a small support routing system built on ClickHouse. It reads agent profiles, skills and availability, applies routing rules to each new case, and stores a routing record that explains every decision.

## Run it

Requirements: Docker Desktop. Nothing else needs installing.

```
docker compose up --build
Note: the first run downloads images and installs packages, which takes a few minutes. After that it starts in seconds.

The first start takes a few minutes (it builds the images and downloads ClickHouse). Wait for these two lines in the log:

```
routed 15 waiting cases
CaseCompass API listening on port 3001
```

Then open:

- http://localhost:3000 the screens (case queue, agents, availability, manager view)
- http://localhost:3001/health the API health check (API and ClickHouse should both say ok)

The seed data is loaded automatically: 10 agents, 9 accounts (criticality 0 to 5) and 15 cases, including the five scenario cases S1 to S5 for the week of 15 to 19 March 2027. All 15 are routed when the backend starts, so the screens have decisions to show straight away. The API is documented in `docs/api.md`.

To start again from nothing: `docker compose down -v`, then `docker compose up --build`. The database schema runs only the first time ClickHouse starts with an empty data volume.

## Run the tests

```
docker compose build backend
docker compose run --rm backend npm test
docker compose --profile test run --rm frontend-test
```

The backend tests cover every routing rule, time zones, the fallback path, validation and the HTTP API. The frontend tests cover the explanation grouping and the time zone maths for the timeline.

## Try it

1. Open http://localhost:3000. The case queue lists all 15 seeded cases. Open **Why** on S2, S3 and S4 to see a decision, an escalation and a case nobody could take.
2. Create a case in the form. It is routed immediately.
3. On **Availability**, move the time to see who is working across regions and who is on time off.
4. On **Agents**, edit someone's skills or severities, then create another case and see the decision change.

## Project layout

- `backend/` API and routing engine (TypeScript, Node.js)
- `frontend/` the screens (React, Vite, served by nginx)
- `db/init/` ClickHouse schema
- `data/seed/` clean seed files, loaded into empty tables at startup
- `data/raw/` the raw engineer export, kept untouched
- `docs/` decision log, data issues, stakeholder requests, AI log

## Status

See the project board for what was built, what was cut, and why.
