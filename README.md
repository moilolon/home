<div align="center">

# <img src="assets/icon.png" alt="" width="40" align="absmiddle"> moilolon.com

**My home page: one place that links to everything I make**

[![Open the site](https://img.shields.io/badge/Open%20the%20site-moilolon.com-8B7BFF?style=for-the-badge&logo=vercel&logoColor=white)](https://moilolon.com/)

[![No build](https://img.shields.io/badge/HTML%20%C2%B7%20CSS%20%C2%B7%20JS-no%20build-E34F26?style=for-the-badge&logo=html5&logoColor=white)](#-how-it-works)
[![Vercel](https://img.shields.io/badge/Hosted%20on-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)

<img src="assets/cover.png" alt="The site name beside a page with a card per site" width="820">

</div>

---

## ✨ What this is

A single static page at the root of the domain. It is only a way in: a card per site that
lives under it.

| | Site | What it is |
|---|---|---|
| 👨🏻‍💻 | [portfolio.moilolon.com](https://portfolio.moilolon.com) | Experience, projects and a contact form |
| 📊 | [dashboard.moilolon.com](https://dashboard.moilolon.com) | Dashboards of home data |

---

## 🖼️ A look

The page with its two cards, in the system's theme, as the browser shows it (here in Spanish,
the browser's language when the captures were taken).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/page-dark.png">
  <img src="assets/screenshots/page-light.png" alt="The home page in a wide window: the site switcher and the language and theme buttons on top, the name ~/moilolon in large letters, and two cards below, Portfolio and Dashboards, each with a small drawing, its address and a line of text in Spanish" width="820">
</picture>

In a narrow window the same page keeps the two cards side by side and the controls on top.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/narrow-dark.png">
  <img src="assets/screenshots/narrow-light.png" alt="The top of the home page in a narrow window, zoomed in: the switcher and the language and theme buttons, the name ~/moilolon and the first row of the Portfolio and Dashboards cards" width="820">
</picture>

---

## 📦 What it includes

| | What | What it does |
|---|---|---|
| 🏠 | `index.html` | The page: a card per site, with Vercel Web Analytics and Speed Insights |
| 🎨 | `styles.css` | The look: the grid of cards, dark and light |
| 🌗 | `main.js` | Theme, language and every text in English and Spanish |
| 🧭 | `nav.js` | The `<moilolon-nav>` site switcher that the other sites load |
| 🖼️ | `assets/` | The cover, icon and social preview, drawn by `draw-images.ps1`, and the captures of the page in `screenshots/` |
| 🤖 | `.github/` | Checks on every pull request, a monthly link check and Dependabot |

---

## 🧭 How it works

- **No build and no dependencies.** What is on `main` is the site; Vercel serves the
  files as they are, with Web Analytics and Speed Insights.
- **Dark and light, English and Spanish.** It starts with the system's theme and the
  browser's language. Both choices are kept in two cookies of the whole domain, so a
  choice made in one site holds in the others.
- **One switcher for every site.** `nav.js` defines the `<moilolon-nav>` element, the list
  of every site under the domain. The other sites load it from here, so a new site
  reaches all of them with nothing to publish there.
- **Adding a site** is a card in `index.html`, its texts in `main.js` and its entry in
  `nav.js`.

---

## ⚙️ Configuration

| Setting | Where | What it is |
|---|---|---|
| `moilolon-theme` | Cookie of `.moilolon.com` | `light` or `dark`, shared with the other sites |
| `moilolon-lang` | Cookie of `.moilolon.com` | `en` or `es`, shared with the other sites |
| Browser storage | Local storage | The same two choices, used when the cookie is not available (locally) |
| Python | Getting started | Only to serve the files locally; the site itself needs nothing |

---

## 🚀 Getting started

```bash
python -m http.server 8766
```

Then open `http://localhost:8766/`.

---

<div align="center">
<sub><a href="https://moilolon.com">moilolon.com</a> · <a href="https://github.com/moilolon">@moilolon</a></sub>
</div>
