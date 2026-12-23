# Cut list

What was left out, and why. Each cut was a decision, written down when it was made. The brief asks for a smaller finished system over a larger half working one.

| Cut | Why | Cost to add later |
|---|---|---|
| Delete an agent | Not needed for routing or the screens. Edit and create cover the flow. | Small: add a deleted row version. The read queries already hide deleted rows. |
| Create and edit time off (API and screen) | The timeline shows the seeded time off. Entering time off is data entry, and the engine already reads it. | Medium: endpoint, validation, form. |
| Add or edit skills in the catalogue from a screen | The API can do it (`POST` and `PUT /api/skills`). Eight seeded skills cover the scenario. | Small: one form. |
| Round robin tie break | Least loaded was chosen (decision D7). The setting exists in `config.ts`. | Small, but needs a "last assigned" value per agent. |
| Week view on the availability screen | One UTC day with a time picker answers "who is working now". | Medium. |
| Pagination and sorting on tables | 10 agents and 15 cases. | Small. |
| Sign in and roles | Not part of the brief. | Large. |
| A real webhook | The brief asks for a mocked one. The message is written to the backend log. | Small: replace one function. |
| Manual reassign of a case | Routing records are append only, and a manual change needs its own record type. | Medium. |
| Round trip tests of the screens | The screens were checked by hand and with automated accessibility checks. The logic they depend on (grouping, time zones) has unit tests. | Medium. |

## Stakeholder requests

Decisions are in `docs/stakeholder_requests.md`.
