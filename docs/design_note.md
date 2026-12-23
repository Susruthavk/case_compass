# Design note

## Who the screens are for

Two people. A **support manager** who wants to know who is carrying the work and what needs a person. An **agent or team lead** who wants to know why a case went where it did. The screens are built around those two questions, not around the database tables.

## The four screens

| Screen | Question it answers | Main design choice |
|---|---|---|
| Agent directory | Who is on the team and what can they handle? | One table with search and three filters. Create and edit open a form above the table, so the list stays in view. |
| Availability | Who is working across regions right now, and who is off? | One UTC day as a timeline, so regions line up. A marker shows the chosen moment. The words "Working now", "Off shift", "On time off" come from the API, which uses the same rules as the router. |
| Case queue | Where did my case go? | Create form on top, newest cases below, each with a **Why** link. After creating a case, the result and a link appear right under the button. |
| Routing explanation | Why did this case go to that person? | Built to be read in under 30 seconds (see below). |

A fifth page, **Manager view**, shows the three analytical queries as tables.

## The explanation screen, top to bottom

1. **The answer** as one sentence: "Case S2 went to Carla Mendes." or "Case S3 needs a person: nobody could take it."
2. **The reason** in one line, in a highlighted box. This is the engine's own summary, so the words are the same everywhere.
3. **Badges** for the facts that changed the outcome: target level, fell back to L3, agent notified, marked for escalation.
4. **Chosen**, then **ranked lower** with scores, then **not eligible** with one plain sentence each. The agents at other levels are folded away, because they are the least useful to read.

The rule behind it: the most important thing is first, and every line the engine writes is already a full sentence, so nothing has to be decoded.

## Visual system

- **No UI library.** About 300 lines of CSS with variables for colour, spacing and radius, so every screen uses the same ones. A reviewer can read all of it.
- **Colour never carries meaning alone.** Severity, status and level are badges with words. Colour only adds to the words.
- **Contrast.** Text and badge colours were picked to pass WCAG AA (4.5 to 1).
- **One badge shape, one table style, one form style, one set of states.** Loading, empty and error look the same on every screen and come from one small file (`components/ui.tsx`).

## States

Every screen that loads data has all three:

- **Loading:** a spinner and words, announced to screen readers.
- **Empty:** says what is missing and what to do about it ("No cases yet. Create the first one with the form above.").
- **Error:** says what happened, shows the API's own message, lists any fields that need fixing, and has a **Try again** button. If the backend is down it says so in plain words.

## Accessibility

What was done:

- Skip link, landmarks (header, nav, main), one `h1` per screen, focus moves to the page content after navigating.
- Every form control has a visible label. Errors appear next to the field and are part of its accessible name, so a screen reader reads "Name, name is required".
- Visible keyboard focus everywhere. Scrollable tables can be reached with the keyboard.
- Tables use proper headers (`th` with scope). The timeline rows have a text summary for screen readers, and the same facts are in text beside each bar.
- Reduced motion is respected.

How it was checked: automated checks with axe-core (WCAG 2.0 and 2.1, levels A and AA) on every screen, including with form errors showing, with no violations. Keyboard use was checked in a browser test. **It was not tested with a real screen reader**, and automated checks find only part of the problems.

## What was left out

See `docs/cuts.md`.
