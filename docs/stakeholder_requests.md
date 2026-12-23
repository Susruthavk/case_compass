# Stakeholder requests

For each request: build, defer, or push back, with reasoning. These decisions are mirrored on the project board (cards 26 to 28). None is built yet. They are documented decisions.

## Head of Support
Request: for a criticality 5 account, if no L2 is free, give it to whoever is online at any level.

- Decision: Yes, not built.
- Reasoning: It fits the fallback order in rule 6. After L2 and L3, the router would try any L1 who is working now. The working now, time off and severity checks stay, so a case never goes to someone who is away or not allowed to take that severity. The change is small and would go in the fallback module, with a test.
- Trade offs: An L1 may get a critical account case they are not trained for. The routing record would say it was a last resort, so a manager can see it. Example in the seed data: case C09, which is currently marked for escalation.

## EMEA Support Manager
Request: stop sending EMEA L1s severity 2 cases after 15:00 their time.

- Decision: Yes, not built.
- Reasoning: It would be a new exclusion rule next to the existing ones. It uses each agent's own time zone (Europe/Berlin and Europe/London are both EMEA), with the 15:00 cutoff in config so it is easy to change. The reason shows in the routing record like every other exclusion.
- Trade offs: Severity 2 cases after 15:00 would go to L2 or be marked for escalation instead, so L2 load and the escalation rate would go up. If no one is left, the case is escalated and never left unassigned. Example in the seed data: case C08, which today goes to Sofia Lindqvist at 14:45 UTC (15:45 Berlin).

## RevOps
Request: billing cases should skip the level system and go to whoever has the highest billing skill.

- Decision: Yes with a guard, not built.
- Reasoning: The level step is skipped for billing cases, but the working now, time off and severity checks stay. Skipping those too could send a case to someone on leave, which breaks the rule that a case is never silently unassigned. Candidates would be ranked by billing proficiency, with the existing tie break.
- Trade offs: Billing specialists may get all billing work and become overloaded, and an L1 could get a billing case on a criticality 5 account. Open question for RevOps: should a Sev 1 billing case on a criticality 5 account also skip levels? Example in the seed data: case C01.