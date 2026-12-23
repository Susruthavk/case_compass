# AI usage log

## Tools used
- Claude (chat): planning, project scaffolding, explanations, review.

## Worked examples

### 1. Project foundation 
- Tool: Claude
- What I did: I decided the work split (Claude scaffolds, I write the routing engine), set up the GitHub repo, project board and Docker, and ran everything on my machine. I tested the ClickHouse versioning myself: a plain SELECT showed two versions of a row and FINAL showed one.
- What Claude did: drafted the Docker Compose file, the schema and the backend skeleton from the assignment.
- Kept or changed: I read the schema and ran it with docker compose up. I kept the ReplacingMergeTree design and tested it myself: a plain SELECT showed two versions and FINAL showed one.

### 2. Data audit and seed files 
- What I did: I audited the raw export and wrote docs/data_issues.md, with 12 issues and my decision on each (for example Sofia's time zone, Arjun's skill capped at 5, Dev's swapped dates). I checked the results afterwards: Omar's time off is 11:00 to 16:00 UTC and docker compose up loads 10 agents.
- What Claude did: wrote the cleaning script and loader that apply my decisions.

### 3. API routes 
- What I did: tested the endpoints with curl and checked the validation errors.
- What Claude did: wrote the routes, validation and tests.