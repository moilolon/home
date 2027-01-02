# moilolon.com — Project Memory

Home page at the root of the domain: Next.js 16 (App Router, TypeScript), built by Vercel from
`main`; the page is static, written at build with no function. It also serves `nav.js`, the site
switcher every site under the domain loads, and it is where the sign-in the sites share lives.

`README.md` is the cover for visitors, laid out like every moilolon repo: *What this is*, *How
it works*, *Getting started* and the shared footer, with no folder tree, long code or roadmap.
The details below are for Claude. `docs/plan.md` is the build plan: ground rules, shape, how a phase is proven and merged,
spikes and phases (`.claude/rules/orchestration.md` has the roles and the process).

## Structure

- `src/app/page.tsx` (the page, a `<SiteCard>` per site), `src/lib/cards.ts` (which cards there
  are: one per site of `SITES` in `public/nav.js` but home, in that order, and the texts of each),
  `src/components/site-card.tsx` (how a card is drawn, and the drawing of each; `half` and `tall`
  set how much of the grid it takes, and only one with a drawing is `tall`),
  `src/components/frame.tsx` (the backdrop and the top bar of the front page, `/login` and
  `/no-access`; `shell.tsx` puts the box of the last two in it, and the 404 is Next.js's own,
  without it), `src/app/layout.tsx` (the `<head>`, the metadata and Vercel Web Analytics and Speed
  Insights), `src/app/globals.css`, the rest of `src/components/`, `src/lib/strings.ts` (the texts
  the page shows, once per language, written by `<Text>` and shown by the CSS according to
  `<html lang>`; the labels of the switcher and of the account button are in `nav.js`, and the
  `<title>` and the meta descriptions are in English only), `src/lib/preferences.ts` (theme and
  language: the script inlined in `<head>` that sets them before the first paint, and saving them),
  `public/nav.js` and `public/favicon.svg`.
- `npm run dev` serves it, and `npm run lint`, `npm test` and `npm run build` are what the checks
  run. Lint is ESLint Stylistic as in portfolio, and `public/nav.js` is outside it: it is served
  byte for byte.
- `/index.html` is kept: while the site was a folder served as it is, it was the page, and links
  to it may be out there. `next.config.ts` rewrites it to `/` (the same page with a 200, not a
  redirect), and Vercel serves the rewrite from its routes, so the page stays static. The other
  files of that folder (`styles.css`, `main.js`) are gone and answer 404; `nav.js` and
  `favicon.svg` are in `public/` at the same addresses.
- Theme and language are kept in the domain cookies `moilolon-theme` (`light`, `dark`) and
  `moilolon-lang` (`en`, `es`); every site reads them before its own saved settings and writes
  them on a change.
- `assets/screenshots.json` says how `capture.js` of the moilolon/workbench repo
  (`node capture.js <this folder> --apply`, run from workbench's checkout)
  takes the captures of the page (built and started with a command, Chrome without a window, in
  English):
  `cover.png` (narrow, dark) and the README's `page-` and `switcher-` pairs, `-light` and `-dark`
  (the second with the `<moilolon-nav>` switcher open, by `click`), in `assets/screenshots/`. Take
  them again when the page changes.
- `assets/draw-images.ps1` (`powershell -NoProfile -File assets/draw-images.ps1`) draws the README
  cover (`cover.png`: the capture `assets/screenshots/cover.png` inside the window, with
  `Draw-Screenshot`), the icon (`icon.png`, also the project's icon in Orca) and the GitHub social
  preview (`social-preview.png`, uploaded by hand in Settings); take the captures again first, then
  redraw it when what it shows changes.
- **Adding a site:** first its host must be allowed in `@moilolon/auth` (`DEFAULT_ALLOWED_HOSTS`),
  which needs a release of that package and taking it here: without it the site has no sign-in, and
  `src/lib/sites.test.ts` fails. Then its entry in the `SITES` list of `public/nav.js`, written
  like the others (one line, `id`, `title` and `url` in single quotes): `src/lib/sites.ts` reads it
  as text, and the same test fails when it misses an entry. The test keeps no list of its own. That
  entry gives the site its card, with its name and its address. For a line of text and a drawing
  too: its texts in `src/lib/strings.ts` (`<name>.title` and `<name>.text`, in both languages),
  their ids in `CARD_TEXTS` (`src/lib/cards.ts`) and its drawing in
  `src/components/site-card.tsx`, which the type check then asks for. That title is what the card
  shows instead of the name of `SITES`, which the switcher keeps showing: to rename a site, change
  both (`src/lib/cards.test.ts` fails when the English title is not that name). An id of
  `CARD_TEXTS` that is not in `SITES`, or a `nav.js` that cannot be read, fails the build. No test
  has to change: they take the sites from `SITES` and `CARD_TEXTS`. The README names the sites too:
  its table, *A look* and the captures.
- The names of the language switch, the theme button and the grid are texts too: a `<Text>` in a
  `.sr-only`, inside the button or pointed to with `aria-labelledby`. Never hide one with
  `display: none`, `hidden`, `aria-hidden` or `inert`: a name pointed to then joins the two
  languages, and the theme button, whose text is inside it, is left with no name.
- `src/components/pages.test.ts` draws the cards, the frame and the pages in Node, with hooks that
  compile the JSX and resolve `@/`; there is no browser in it, so it sees the HTML and not the CSS.
  `src/app/globals.test.ts` reads, as text, the rules of `globals.css` those names depend on.
- `.github/workflows/checks.yml` (job `checks`, the status the `main` ruleset requires) runs on
  every pull request: lint, tests and build, `node --check public/nav.js` (that file is outside
  lint, and the build only reads its `SITES`, as text; `src/lib/nav.test.ts` runs it), and lychee
  `--offline` on the local links and files of the page the build writes
  (`.next/server/app/index.html`), `public/nav.js` and the README; and, with `next start`, that
  `/index.html` answers 200 with the same bytes as `/`.
- `.github/workflows/links.yml` builds the page and checks with lychee that its links, those of
  `public/nav.js` and the README still answer: on the 1st of each month and on a pull request that
  touches `src/`, them or itself. A link that cannot be checked (a request-only host) goes in
  its `--exclude` list. A 429 counts as an answer: Vercel's bot checkpoint gives it to the
  runners on the moilolon.com sites.

## `nav.js`

Defines `<moilolon-nav>`, loaded by every site from `https://moilolon.com/nav.js`. The file is
`public/nav.js`, which Next.js serves at `/nav.js` as it is, byte for byte: do not format it or
move it, and keep its URL:

```html
<script src="https://moilolon.com/nav.js" defer></script>
<moilolon-nav current="dashboard"><a href="/">Dashboards</a></moilolon-nav>
```

`current` is the site's id in `SITES`; the inner content shows if the file does not load.

Its menu and the account's share `popup` (opening, closing, Escape, a click outside, and listening
to the page only while the element is in it) and `menuStyles` (the box, the hover of what is in it
and the focus ring): what is fixed in one is fixed in both. Two things are the account's alone: its
Escape does not go on to the page, and its menu is moved to stay inside the window. The names of
both follow `<html lang>` at once (`draw()` of each element). Everything is built with
`createElement`: the fake page of `src/lib/nav.test.ts` reads no HTML.

It also defines `<moilolon-account>`, a round button for the right end of a site's bar (home puts it
after the theme button, in `src/components/controls.tsx`): without a session a person icon that
links to the login, with one the GitHub avatar (only ever the `src` of an image, from `https`) and a
menu with the name, written as text, and "Sign out". When home does not say who it is (a 503, any
other error or no answer in 10 seconds, though a later one still counts) it is not nobody: a person
with a question mark, whose menu says that the session could not be checked and has the same "Sign
out". Only the element brings it: the switcher adds no account button, so a site without it shows
none (and may draw its own entry). Its menu is moved to stay inside the window, sideways and above
the button when it does not fit below, when it opens and when the window is resized. `/api/session`
is asked once per page and only when the `moilolon-session` cookie is there; while the answer is
unknown, again when the page is seen again, when the network is back and when another button comes
into the page, but never while a request still waits for its answer. "Sign out" is a `fetch` `POST`
to home's `/logout` that does not follow its redirect: the redirect is the sign-out done, and the
page is loaded again; anything else, or 15 seconds with no answer, is a failure, which the menu says
under the button (`role="alert"`) until it is closed or the session is known, and it can be tried
again. While it waits the button is `aria-disabled`, which keeps the focus. Its URLs are joined from
`HOME`, so that the link check does not visit them. `src/lib/nav.test.ts` checks it. Text colour is
inherited and the panel follows the page's `color-scheme`; `--moilolon-nav-surface`,
`--moilolon-nav-text` and `--moilolon-nav-border` override them.

## Login

The one sign-in of the sites, with GitHub, on `@moilolon/auth` (repo `moilolon/auth`): the session
is the package's, in `httpOnly` cookies of the domain, and there is no secret key in this repo.

- Routes: `/login` (the button; `?next=` is where to return), `POST /auth/signin` (starts the OAuth
  flow), `GET /auth/callback` (the one return URL Supabase knows), `POST /logout` (a GET answers
  405; the same CORS as `/api/session`, so that `nav.js` can tell whether it went well),
  `/no-access` (static) and `/api/session` (who is signed in: name, avatar and role, or nobody; no
  cache, and CORS with credentials only for the exact origin of an allowed host). home has no
  private route.
- `/api/session` says nobody (and removes `moilolon-session`, whether or not session cookies came)
  only when it is sure: no session, one that Supabase says is over when it is renewed (by the code
  of its answer: `refresh_token_not_found`…), a refresh token that Supabase says it will never take
  (`validation_failed` to its renewal), or a token that is not good (forged, an `alg` that is not
  its key's, or `bad_jwt`, `session_expired`, `session_not_found` or `user_not_found` from
  Supabase). The rule is the package's (`getVisitor`, `saysNobody`). `bad_jwt` counts although the
  refresh token may still be good (a revoked signing key, or a token that expires while its renewal
  gets a 429): then the visitor looks signed out until they sign in again, but a forged cookie does
  not keep the marker for ever. One limit is the package's, for a session that `…-signed-out` names
  and whose token is still good: when Supabase does not say whether it is over (a 429, a 5xx, a
  refusal), or says that it is but not whether the next one of the same person, with a token still
  good too, is, the package gives no session, and home says nobody. With a token that has run out in
  the place of either, what fails is its renewal, and it is a 503, as it is with no answer in time.
- Anything else (no answer, a 429, a 5xx, a refused publishable key, signing keys that cannot be
  read, a renewal that the hook or a ban refuses) is a 503, and the sites keep what they knew. One
  exception: when the renewal of an expired token is refused or fails so, and the browser also has an
  older copy of that session with a token still good, the package may answer from that copy, and home
  says who it is (auth's `CLAUDE.md`, *An older copy may say who is visiting*); not when the renewal
  gets no answer in time, as `src/proxy.ts` then tells the route that nobody is known. It is a 503
  too when Supabase says that the session is over but does not answer in time about another one kept
  beside it: the next request says nobody. In a 503 home changes no cookie of its own, but it may
  carry what the package wrote before the failure: the session it renewed, as the old refresh token
  is spent, or the removal of one that is over. The package's `getSession` gives `null` both for
  nobody and for a 503, so the route asks `getVisitor`, which tells them apart. So somebody the hook
  refuses for good (their row was removed) keeps the session cookie and, once their token runs out,
  gets a 503 on each visit until they sign out, which the account button offers them (*`nav.js`*), or
  until their user is deleted in Supabase Auth (*Remove them*, `.claude/rules/supabase.md`).
- When Supabase refuses a renewal to `src/proxy.ts` without saying that the session is over,
  `/api/session` goes by that refusal, which the package passes on in a request header, and mostly
  does not ask again. When it does not, the visitor of an expired token (with no older copy that
  answers) gets a 503 for that request even if Supabase would renew it, or say that the session is
  over, a moment later; the next request asks again. For how long it counts, and which refusals are
  asked for again all the same, is in auth's `CLAUDE.md` (*A renewal that Supabase refuses in
  `proxy.ts` is not asked for again* and *The limits that stay*).
- The back link of `/login` names the site `next` belongs to and goes to its root (not the page,
  which may be private); `src/lib/sites.ts` reads the names from `SITES` in `public/nav.js`, so
  its entries keep their one-line form.
- `src/proxy.ts` (beside `src/app/`, where Next.js looks for it) renews the session, only on
  `/login`, `/auth/*`, `/logout` and `/api/session`; its matcher is a literal.
- Cookies of the login besides the session: `moilolon-session` (readable, no secret: what `nav.js`
  looks at before asking `/api/session`, set at sign-in, removed at sign-out and when there is
  nobody for sure; its value is below) and `moilolon-next` (`httpOnly`, ten minutes: the `next`
  while the visitor is at GitHub, so that the return URL carries no query). Both are removed as the
  package removes its own: with `AUTH_COOKIE_DOMAIN`, first the one of the host alone and then the
  one of the domain. A sign-in also removes a marker of the host alone before it writes its own. The
  package has others beside that of the session, all `httpOnly` (auth's `CLAUDE.md`): a sign-out
  removes them, and leaves `sb-<ref>-auth-token-signed-out`, with the ids of the sessions
  signed out, those of an earlier sign-out that it still held too, and no token, for an hour: the
  least the package gives it, as an access token lasts less (`supabase/config.toml`).
- A sign-out is of this browser alone (scope `local`): it ends the sessions in the cookies home is
  sent, the kept copies and those of other people too, removes those cookies whatever happens, and
  leaves the person's sessions on other devices. The access token of an ended session is still signed
  and good until it runs out, so a site that only verifies it goes on seeing the person until then,
  but it reads no row: the policies ask for the session too (migration 006,
  `.claude/rules/supabase.md`, *Who may read what*). A session stays valid at Supabase, and home logs
  it, when its call fails (the package tries some of them a second time), or when the browser holds
  more than 33 and some of them cannot be verified. With more than 33 that Supabase signed, the
  package signs the people the rest belong to out everywhere. The other cases are in auth's
  `CLAUDE.md`, *The limits that stay*.
  One limit: a session in a cookie of another host alone (no `Domain`), which home is never sent,
  stays valid. It opens that site and, once that site renews it, every site, as the renewal is
  written for the domain; the next sign-out then ends it. Only a site that ran without
  `AUTH_COOKIE_DOMAIN` starts such a cookie, and Production has it. When the package removes one is
  in auth's `CLAUDE.md`, *The limits that stay*.
- The value of `moilolon-session` is the mark of the session, so that a site can tell that what it
  keeps is of another one: the first 128 bits, as 32 hex digits, of SHA-256 over
  `moilolon-session:` and the `session_id` claim (`sessionMark` in `src/lib/auth.ts`). It stays
  when the token is renewed, changes with each sign-in and says nothing of who it is. The callback
  and `/api/session` write the same one, only from a verified token. When there is a session and no
  mark can be read (the signing keys do not answer the callback, or no `session_id`), the callback
  writes a random value of the same form, which the next good `/api/session` corrects, and
  `/api/session` leaves the marker that came, or writes a random one if none did: never another in
  every answer, because dashboard asks again when it changes.
- `/api/session` writes the mark only when none came, when another one came, or when the verified
  token was issued in the last 30 seconds (`iat`, `JUST_ISSUED_SECONDS` in `src/lib/auth.ts`),
  whoever renewed it, so that the 400 days of the marker start over in a browser in use: the
  renewal is `src/proxy.ts`'s and the route is not told of it. Otherwise it writes nothing, so that
  a late answer does not put the mark of an earlier session over the one of whoever signed in
  meanwhile. Three limits: a late answer to a request handled in those 30 seconds still can; so can
  one to a request that came with `1`, with a random mark or with no marker, whatever the age of the
  token, and it lasts at most until the first good answer; and with the clocks of Supabase and home
  more than 30 seconds apart the days do not start over.
- The callback removes the PKCE verifier cookies however the sign-in ends, with the package's
  `clearVerifiers`; `signOut` removes them by itself.
- `next` always passes through the package's `safeNext`, and a POST from another web is refused
  (`src/lib/auth.ts`).
- The variables are in `.env.example`; `AUTH_COOKIE_DOMAIN` is set only in Production.
- Supabase only returns a sign-in to `moilolon.com` (`supabase/config.toml`), so the whole flow
  cannot be tried on a preview or in local. The tests (`src/lib/auth.test.ts`) run the routes
  against a fake Supabase.

## Supabase

`supabase/` holds the migrations and the Auth settings (`config.toml`) of the project every site
under the domain shares; `supabase` (the CLI) is a dev dependency, and `supabase/supabase.test.ts`
runs in `npm test`. What is in it, who may read what and how it is applied is in
`.claude/rules/supabase.md`.

## Git

The full workflow (commits, branches and pull requests) is in `.claude/rules/git-workflow.md`.

- **`gh`:** always as `GH_TOKEN=$(gh auth token --user moilolon) gh …`, command by command. gh's
  active account is the work one, which must not act on this repo; do not switch it. `git`
  already uses `moilolon` through the `includeIf` of `C:/Developer/PERSONAL/`.
