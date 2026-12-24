# AI usage log

This log says plainly what AI did and what I did. 

## Tools used

* Claude (chat). I used it for planning, scaffolding the project, code review, and for writing code, the frontend and the documentation templates. Claude also ran code in its own workspace to test files before I got them. I copied the files to my machine, ran everything myself, and committed and pushed every change myself.
* No other AI tools. No autocomplete tools in my editor. 

## Who wrote what

* Claude scaffolded the project: Docker Compose, the API skeleton, validation, the seed loader, the service that saves decisions and sends the mocked webhook, the manager queries, the create and edit endpoints, and the whole frontend.
* I wrote the routing rules and the engine that puts them together (working now, exclusions, target level, skill score, tie break, fallback). Claude reviewed them. 
* I went through the raw engineer export, found the missing fields and the inconsistent values, and wrote each one into docs/data_issues.md with what I did about it. Claude helped with the script that loads the cleaned data. 
* I chose least loaded over round robin for the tie break. My reason: Round-robin was rejected because it needs a mutable pointer and ignores current workload.So, I chose least loaded where ties on skill score are broken by open case count, then least recent assignment, then agent ID.
* I made the product decisions: what to cut, what the three stakeholder requests should get, and which board cards to create. These are in docs/decision_log.md, docs/cuts.md and docs/stakeholder_requests.md.

## Worked examples

### 1. Create and edit endpoints, and a bug found before it shipped (2026-12-23)

* Tool: Claude
* What I asked: the brief needs agents and skills to be created and edited, and my API only had read endpoints. I asked Claude to add them with validation.
* What Claude gave me: POST and PUT endpoints for agents and skills. An edit inserts a newer version row, because ClickHouse is built for appending, not updating (decision D13). Validation returns every problem at once, and has its own tests.
* What I checked: I read the new files and ran the tests (186 passing on my machine). In the browser I created a test agent, then edited it from L1 to L2 and saw the new level in the directory. That shows the edit works on real ClickHouse and not only in tests.
* What I kept, changed or threw away: I kept the design. While I was planning the frontend I noticed the API's CORS settings did not allow PUT. That would have made every edit fail in a browser even though the tests passed. It fixed that and I added a test.

### 2. The frontend, built by Claude and checked by me (2026-12-23)

* Tool: Claude
* What I asked: four screens (agent directory, availability timeline, case queue, routing explanation) plus a manager view, with loading, empty and error states and basic accessibility.
* What Claude gave me: a React app served by nginx, plain CSS, unit tests for the explanation and timeline logic, and an accessibility check with axe on every screen.
* What I checked: I looked at screenshots first. I found some errors and fixed design problems from them: table row headings styled like column headings, a blank cell where an agent had no severities, a duplicated error heading, and the skip link being skipped on the first Tab press. Then I ran the real stack in Docker and went through every screen myself. I created a case that routed to Carla Mendes, created an agent and edited an agent.
* What I kept, changed or threw away: I decided the cuts (no charts, no delete, no catalogue screen, no week view, no login; see docs/cuts.md). 

## Where I did not trust the output

* Claude's test counts. More than once Claude quoted a number of passing tests that was wrong. I stopped relying on its numbers and report only what my own terminal shows (186 backend tests in 15 files, 18 frontend tests in 2 files, also on a clean clone).
* "It works" from Claude's own workspace. Claude could not run Docker or a real ClickHouse there, so its checks used a stand in. I did not accept that as proof. I ran everything on my machine and went through every screen. That is how I found that an old backend from the night before was still running and answering with a 404 for the new endpoints.
* Data gaps. I did not let Claude guess missing data, such as Carla's Friday shift (D11). That decision is mine and it is written down. 

## How I checked AI written code

* Every rule module has its own tests: time zones, severity, skills, tie break, fallback to L3 and marking for escalation. 186 backend tests pass in Docker.
* I read the routing code I wrote and ran it against S1 to S5 and the extra cases.
* I ran the full stack with one command on a clean clone and checked all 15 seeded cases and every screen in a browser.
* The frontend has unit tests for the explanation and the timeline maths. Axe found no violations, and keyboard use were checked. I did not test with a real screen reader.
* The manager queries are plain SQL I can read and run, and the numbers add up against the case list.

