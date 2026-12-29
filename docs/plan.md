# Build plan

How this repo gets built when a request is too large for one pull request: what each phase
delivers, what it leaves out, where its files live, how it is proven, and what has to be answered
first. This file describes the current plan only; when the plan changes, the text changes with
it. What is built is what `main` holds; this file is the plan for the rest.

## 1. Ground rules

1. The front page is built, and the build is all it needs: Next.js 16 (App Router, TypeScript)
   writes it as static HTML, with Web Analytics and Speed Insights in its layout, so no function
   runs to serve it; Vercel builds `main`. The routes that do need a server are those of the
   sign-in (`CLAUDE.md`, *Login*). One more is a decision of the plan that asks for it, not of a
   phase.
2. `nav.js` is loaded by every site under the domain (`CLAUDE.md`, *`nav.js`*). Changing its
   tags, the attribute or the CSS variables changes those sites, which are outside this
   repository: it waits for the owner by the common rule (`.claude/rules/orchestration.md`).
3. Every text the page shows is in English and Spanish (`src/lib/strings.ts`; the labels of the
   switcher and of the account button, in `nav.js`).
4. Theme and language live in the domain cookies every site reads and writes (`CLAUDE.md`,
   *Structure*). Changing their names or their values changes those sites, which are outside this
   repository: it waits for the owner by the same rule.
5. Git as `.claude/rules/git-workflow.md` says.
6. A role exists when a migration adds it to `public.roles`. What it may read is the policy of each
   table, with the role written in it and the condition that the session of the token still exists
   (`private.session_is_open()`), and `contact_messages` is the owner's alone. Who has a role
   is a row of `allowed_users`, which is never in this repository except for the owner's.

## 2. What the environment allows

A phase that finds one of these facts wrong, or a new one, corrects this list in its pull request.

- Vercel deploys a preview of every pull request, and builds `main` as Next.js (`vercel.json`
  says so; the project was once "Other"). A preview can sit behind Vercel's deployment
  protection or bot checkpoint, which answers a runner with a 429: whoever proves a phase says
  whether they could read it, and if not, proves it with `next start` in local. The whole sign-in
  cannot be tried in either: `CLAUDE.md`, *Login*.
- `public/nav.js` is served at `/nav.js` byte for byte and is outside lint: dashboard and
  portfolio load it from production.
- How a change to `nav.js` reaches the other sites: `CLAUDE.md`, *`nav.js`*, and
  `.claude/rules/git-workflow.md`, *This repo*.
- Why the link check counts a 429 as an answer: `CLAUDE.md`, *Structure*.

## 3. Shape

Where everything is: `CLAUDE.md`, *Structure* for the page, *`nav.js`* and *Login*; and
`.claude/rules/supabase.md` for `supabase/`. What a phase that adds a site touches, and in what
order: *Adding a site*, in *Structure*. The entry in `SITES`, the texts and the drawing are lines
added to shared files: where two such phases conflict in them, both are kept. Of the version of
`@moilolon/auth` only one stays, and it has to allow both hosts. A phase that rewrites
`public/nav.js` or `src/app/globals.css` rewrites a shared file:
`.claude/rules/orchestration.md`, *A phase*, says what that asks of it.

## 4. How a phase is proven and merged

The roles, what a phase is and what waits for the owner are in `.claude/rules/orchestration.md`.
In this repo:

- **Checks:** the job `checks`, on every pull request, and the job `links`, only on a pull
  request that touches `src/`, `public/nav.js`, `README.md` or `links.yml` (`CLAUDE.md`,
  *Structure*).
- **Proof:** the preview Vercel deploys for the pull request, opened in both themes and both
  languages by whoever built it.
- **A migration** is applied and verified before its pull request is merged:
  `.claude/rules/supabase.md`, *Applying*.
- **Waits for the owner:** nothing beyond the common rule. A change to what `nav.js` shows or
  accepts is said in the pull request body (`.claude/rules/git-workflow.md`, *This repo*).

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
