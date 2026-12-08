# Build plan

How this repo gets built when a request is too large for one pull request: what each phase
delivers, what it leaves out, where its files live, how it is proven, and what has to be answered
first. This file describes the current plan only; when the plan changes, the text changes with
it. What is built is what `main` holds; this file is the plan for the rest.

## 1. Ground rules

1. The page is static: no build step, no framework and no package. Vercel serves the files of
   `main` as they are and adds Web Analytics and Speed Insights.
2. `nav.js` is loaded by every site under the domain. Its tag, its attribute and its CSS
   variables (`CLAUDE.md`, *`nav.js`*) do not change without a phase for the sites that use it.
3. Every text the page shows is in English and Spanish (`main.js`; the switcher's label, in
   `nav.js`).
4. Theme and language live in the domain cookies every site shares: their names and their values
   stay.
5. Git as `.claude/rules/git-workflow.md` says.

## 2. What the environment allows

A phase that finds one of these facts wrong, or a new one, corrects this list in its pull request.

- Vercel deploys a preview of every pull request.
- How a change to `nav.js` reaches the other sites: `CLAUDE.md`, *`nav.js`*, and
  `.claude/rules/git-workflow.md`, *This repo*.
- Why the link check counts a 429 as an answer: `CLAUDE.md`, *Structure*.

## 3. Shape

Where everything is: `CLAUDE.md`, *Structure*. A phase that adds a site adds its card
(`index.html`), its texts (`main.js`) and its entry in `SITES` (`nav.js`): lines added to shared
files, so two such phases conflict only there and both are kept. A phase that rewrites `nav.js` or
`styles.css` rewrites a shared file: `.claude/rules/orchestration.md`, *A phase*, says what that
asks of it.

## 4. How a phase is proven and merged

The roles, what a phase is and what waits for the owner are in `.claude/rules/orchestration.md`.
In this repo:

- **Checks:** the jobs `checks` and `links` (`CLAUDE.md`, *Structure*).
- **Proof:** the preview Vercel deploys for the pull request, opened in both themes and both
  languages by whoever built it.
- **Waits for the owner**, beyond the common rule: any change to what `nav.js` shows or accepts,
  since it reaches every site.

## 5. Spikes

A spike delivers yes or no with the proof, and what changes if the answer is no. Spike code is
thrown away; an answered spike moves to the second table with what follows from it.

### Open

| Id | Question | Before | If no |
| --- | --- | --- | --- |

None is open.

### Answered

| Id | Question | Answer | What follows |
| --- | --- | --- | --- |

None yet.

## 6. Phases

No phase is planned. A request too large for one pull request becomes phases here first.

## 7. Task graph

No task is planned. A plan's phases go here as a graph, with the waves that run in parallel and
what each one waits for from the owner.
