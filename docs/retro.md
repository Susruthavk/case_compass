# Retro

## Estimate and actual

* Brief's timebox: about 6 to 10 hours.
* My estimate when I started: I did not make a written estimate before starting. I should have.
* Actual so far: about 8 hours over four days (about 1 hour on Friday reading the brief and asking questions, none on Monday, about 4 on Tuesday, and about 3 on Wednesday). The Notion page, this retro and the final check add about 2 more hours, so I expect about 10 hours in total. 
* Where the extra time went: the data audit and cleanup, the routing rules and engine (which I wrote and had to learn properly), the API, the frontend with its states and accessibility checks, and running everything on a real stack and a clean clone. I also built more than the minimum, for example create and edit endpoints, a manager view and three stakeholder decisions.

## What went well

* The routing engine is one pure function with a test for every rule, so a rules change is quick and safe. 
* Every rule has a reason that is stored in the routing record, so the Why screen is just a view of what the engine already decided.
* I tested on a real stack and on a clean clone, not only in unit tests. That caught problems the tests did not, such as an old backend still running.

## What went badly

* The board was created after the first scaffold, not before any code. The brief asks for the board first, and this was late.
* The decision log had no card of its own. I kept it as a file and filled it as I went.
* The create and edit endpoints were missing from the board until the end. I added the card after the work was done.
* Frontend work took longer than I planned because each screen also needed loading, empty and error states and an accessibility check.

## What I would change

* Create the board and the cards, with acceptance criteria, before writing any code.
* Decide the cuts earlier. I made the cut list late, when most of the time was already gone.

## Cuts

See docs/cuts.md. The three stakeholder requests have decisions in docs/stakeholder_requests.md. All three are accepted and none is built.