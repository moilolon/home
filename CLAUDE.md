# moilolon.com — Project Memory

Static home page at the root of the domain, served by Vercel from `main` with no build step. It
also serves `nav.js`, the site switcher every site under the domain loads.

`README.md` is the cover for visitors, laid out like every moilolon repo: *What this is*, *How
it works*, *Getting started* and the shared footer, with no folder tree, long code or roadmap.
The details below are for Claude. `docs/plan.md` is the build plan: ground rules, shape, how a phase is proven and merged,
spikes and phases (`.claude/rules/orchestration.md` has the roles and the process).

## Structure

- `index.html` (the page, a `<a class="card">` per site; `half` and `tall` set how much of the
  grid it takes), `styles.css`, `main.js` (theme, language and the texts the page shows, once
  per language, asked for with `data-i18n`; the switcher's label is in `nav.js`, and the
  `<title>` and the meta descriptions are in English only), `nav.js`, `favicon.svg`.
- Theme and language are kept in the domain cookies `moilolon-theme` (`light`, `dark`) and
  `moilolon-lang` (`en`, `es`); every site reads them before its own saved settings and writes
  them on a change.
- `assets/screenshots.json` says how `node C:/Developer/PERSONAL/workbench/capture.js . --apply`
  takes the captures of the page (the folder served as it is, Chrome without a window): `cover.png`
  (narrow, dark) and the README's `page-` and `narrow-` pairs, `-light` and `-dark`, in
  `assets/screenshots/`. They follow the system theme and the browser's language (Spanish here), as
  no cookie is set; `capture.js` cannot click, so the open switcher is not captured. Take them again
  when the page changes.
- `assets/draw-images.ps1` (`powershell -NoProfile -File assets/draw-images.ps1`) draws the README
  cover (`cover.png`: the capture `assets/screenshots/cover.png` inside the window, with
  `Draw-Screenshot`), the icon (`icon.png`, also the project's icon in Orca) and the GitHub social
  preview (`social-preview.png`, uploaded by hand in Settings); take the captures again first, then
  redraw it when what it shows changes.
- **Adding a site:** its card in `index.html`, its texts in `main.js` and its entry in the
  `SITES` list of `nav.js`.
- `.github/workflows/checks.yml` (job `checks`, the status the `main` ruleset requires) runs on
  every pull request: `node --check` on the scripts and lychee `--offline` on the local links and
  files of `index.html`, `nav.js` and the README.
- `.github/workflows/links.yml` checks with lychee that the links of `index.html`, `nav.js` and
  the README still answer: on the 1st of each month and on a pull request that touches them. A
  link that cannot be checked (a request-only host) goes in its `--exclude` list. A 429 counts
  as an answer: Vercel's bot checkpoint gives it to the runners on the moilolon.com sites.

## `nav.js`

Defines `<moilolon-nav>`, loaded by every site from `https://moilolon.com/nav.js`:

```html
<script src="https://moilolon.com/nav.js" defer></script>
<moilolon-nav current="dashboard"><a href="/">Dashboards</a></moilolon-nav>
```

`current` is the site's id in `SITES`; the inner content shows if the file does not load. Text
colour is inherited and the panel follows the page's `color-scheme`; `--moilolon-nav-surface`,
`--moilolon-nav-text` and `--moilolon-nav-border` override them.

## Git

The full workflow (commits, branches and pull requests) is in `.claude/rules/git-workflow.md`.

- **`gh`:** always as `GH_TOKEN=$(gh auth token --user moilolon) gh …`, command by command. gh's
  active account is the work one, which must not act on this repo; do not switch it. `git`
  already uses `moilolon` through the `includeIf` of `C:/Developer/PERSONAL/`.
