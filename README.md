# CaseCompass

Who should own this case, and why?

CaseCompass is a small support routing system built on ClickHouse. It reads agent profiles, skills and availability, applies routing rules to each new case, and stores a routing record that explains every decision.

## Run it

Requirements: Docker Desktop.

```
docker compose up --build
```

Then open the health check at http://localhost:3001/health. You should see both the API and ClickHouse report ok.

Note: the database schema in `db/init` runs only the first time ClickHouse starts with a fresh data volume. To reset everything, run `docker compose down -v` and start again.

## Project layout

- `backend/` API and routing engine (TypeScript, Node.js)
- `frontend/` manager screens (React) (coming)
- `db/init/` ClickHouse schema and seed data
- `data/raw/` the raw engineer export, kept untouched
- `docs/` decision log, data issues, stakeholder requests, AI log

## Status

Foundation only. See the project board for what is planned, in progress and cut.
