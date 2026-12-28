<div align="center">

# <img src="assets/icon.png" alt="" width="40" align="absmiddle"> moilolon.com

**My home page: one place that links to everything I make**

[![Open the site](https://img.shields.io/badge/Open%20the%20site-moilolon.com-8B7BFF?style=for-the-badge&logo=vercel&logoColor=white)](https://moilolon.com/)

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](#-how-it-works)
[![Vercel](https://img.shields.io/badge/Hosted%20on-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)

<img src="assets/cover.png" alt="The site name beside a page with a card per site" width="820">

</div>

---

## ✨ What this is

A single page at the root of the domain. It is a way in: a card per site that
lives under it, and the one sign-in they share.

| | Site | What it is |
|---|---|---|
| 👨🏻‍💻 | [portfolio.moilolon.com](https://portfolio.moilolon.com) | Experience, projects and a contact form |
| 📊 | [dashboard.moilolon.com](https://dashboard.moilolon.com) | Dashboards of home data |

---

## 🖼️ A look

The page with its two cards, in the system's theme.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/page-dark.png">
  <img src="assets/screenshots/page-light.png" alt="The home page: the site switcher and the language and theme buttons on top, the name ~/moilolon in large letters, and two cards below, Portfolio and Dashboards, each with a small drawing, its address and a line of text" width="820">
</picture>

The site switcher open, with the three sites under the domain.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/switcher-dark.png">
  <img src="assets/screenshots/switcher-light.png" alt="The home page with the site switcher open under the name in the corner: moilolon, Portfolio and Dashboards, each with its address, and a dot on the current site" width="820">
</picture>

---

## 📦 What it includes

| | What | What it does |
|---|---|---|
| 🏠 | `src/app/` | The page: a card per site, with Vercel Web Analytics and Speed Insights, and its look, dark and light |
| 🌗 | `src/lib/` | Theme, language and every text in English and Spanish |
| 🧭 | `public/nav.js` | The `<moilolon-nav>` site switcher and the `<moilolon-account>` button that the other sites load |
| 🔑 | `src/app/login/` and beside | The GitHub sign-in the sites share, sign-out and who is signed in |
| 🖼️ | `assets/` | The cover, icon and social preview, drawn by `draw-images.ps1`, and the captures of the page in `screenshots/` |
| 🗄️ | `supabase/` | The migrations and the sign-in settings of the Supabase project the sites share |
| 🤖 | `.github/` | Checks on every pull request, a link check (monthly, and when a file with links changes) and Dependabot |

---

## 🧭 How it works

- **Built once, served as files.** Vercel builds what is on `main` with Next.js, and the page
  comes out as static HTML: no function runs to serve it. It measures with Web
  Analytics and Speed Insights.
- **Dark and light, English and Spanish.** It starts with the system's theme and the
  browser's language. Both choices are kept in two cookies of the whole domain, so a
  choice made in one site holds in the others.
- **One switcher for every site.** `nav.js` defines the `<moilolon-nav>` element, the list
  of every site under the domain. The other sites load it from here, so a new site
  reaches all of them with nothing to publish there.
- **One sign-in for every site.** With GitHub, at `/login`, and only for the accounts on a
  list. The session is a cookie of the whole domain that JavaScript cannot read, made with
  [`@moilolon/auth`](https://github.com/moilolon/auth). Only these routes run a function; the
  page is still a file.
- **Adding a site:** first its host must be allowed in `@moilolon/auth`, which needs a release
  of that package and taking it here: without it the site has no sign-in. Then its entry in
  `public/nav.js`, which also gives it its card; its line of text and its drawing are optional, in
  `src/lib/strings.ts`, `src/lib/cards.ts` and `src/components/site-card.tsx`.

---

## ⚙️ Configuration

| Setting | Where | What it is |
|---|---|---|
| `moilolon-theme` | Cookie of `.moilolon.com` | `light` or `dark`, shared with the other sites |
| `moilolon-lang` | Cookie of `.moilolon.com` | `en` or `es`, shared with the other sites |
| Browser storage | Local storage | The same two choices, used when the cookie is not available (locally) |
| Node | Getting started | To run and build the site (the version in `package.json`) |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Environment (`.env.example`) | The Supabase project of the sign-in; the page builds and shows without them |
| `AUTH_COOKIE_DOMAIN` | Production only | The domain of the session cookies |

---

## 🚀 Getting started

```bash
npm install
npm run dev
```

Then open `http://localhost:3000/`. `npm run lint`, `npm test` and `npm run build` are the
checks.

---

<div align="center">
<sub><a href="https://moilolon.com">moilolon.com</a> · <a href="https://github.com/moilolon">@moilolon</a></sub>
</div>
