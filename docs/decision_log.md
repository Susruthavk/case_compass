# Decision log

Every place where the brief was silent or ambiguous, what I decided, and why.

| # | Date | Decision | Why | Alternatives considered |
|---|------|----------|-----|-------------------------|
| D1 | 2026-12-21 | "Now" for routing is the case's received time, converted to each agent's local time. The real clock is never used. | Confirmed by the hiring team in reply to my question. Makes results repeatable and testable. | Real clock. Rejected: scenario week is in 2027 and results would change every minute. |
| D2 | 2026-12-21 | For cases created in the app, received time is an explicit field that defaults to the current time. Seeded cases use fixed timestamps. | The team left this choice to me. An explicit field lets a manager test any scenario. | Always use the server time. |
| D3 | 2026-12-21 | Routing rules live in code and config, not editable from the screens. | Confirmed acceptable by the hiring team. Keeps scope small and makes rules easy to find, change and test. | Rules editor UI (cut for scope, see board). |
| D4 | 2026-12-21 | One support manager role, no login. | The brief does not ask for authentication. | Basic auth (cut for scope). |
| D5 | 2026-12-21 | Changing data in ClickHouse is done by inserting a new row with a higher version into a ReplacingMergeTree table, and reading current state with FINAL. | ClickHouse is not built for row updates. See architecture notes. | Mutations (ALTER UPDATE): slow, discouraged. |

Add new rows as you go.
