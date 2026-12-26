// What a card, the frame and the pages are drawn as. Node runs TypeScript but not JSX, nor does it
// know the "@/" of tsconfig.json: the hooks below give it both, with the compiler of the build.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup as html } from 'react-dom/server';
import ts from 'typescript';
import { CARD_TEXTS, siteCards, type DescribedId } from '../lib/cards.ts';
import { sites } from '../lib/sites.ts';
import { LANGS, type Lang, type TextId } from '../lib/strings.ts';

const SRC = new URL('../', import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const file = new URL(specifier.slice(2), SRC).href;
      const jsx = existsSync(new URL(`${file}.tsx`));
      return nextResolve(`${file}${jsx ? '.tsx' : '.ts'}`, context);
    }
    return nextResolve(specifier === 'next/link' ? 'next/link.js' : specifier, context);
  },
  load(url, context, nextLoad) {
    if (!url.endsWith('.tsx')) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ESNext,
      },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
// Imported after the hooks, which they need
const { SiteCard } = await import('./site-card.tsx');
const { Frame } = await import('./frame.tsx');
const { Text } = await import('./text.tsx');
const { default: Home } = await import('../app/page.tsx');
const { default: Login } = await import('../app/login/page.tsx');
const { default: NoAccess } = await import('../app/no-access/page.tsx');

const element = (tag: string, content: ReactNode) => html(createElement(tag, null, content));

// The parts of the only card in `drawn`
function parts(drawn: string) {
  const card = new RegExp('^<a class="([^"]*)" href="([^"]*)">(.*?)'
    + '<div class="body">(.*?)</div><svg class="arrow"').exec(drawn);
  assert.ok(card, `not a card: ${drawn}`);
  const [, className, href, drawing, body] = card;
  return { className, href, drawing, body };
}

describe('a card', () => {
  const kicker = (address: string) => `<span class="kicker">${address}</span>`;

  it('opens its site, and shows its address, its drawing and its texts', () => {
    for (const card of siteCards()) {
      if (!card.described) continue;
      const { title, text } = CARD_TEXTS[card.described];
      const { className, href, drawing, body } = parts(html(createElement(SiteCard, card)));
      assert.equal(href, card.href);
      assert.equal(className, 'card half tall');
      assert.notEqual(drawing, '', `${card.name} has no drawing`);
      assert.equal(body, [
        kicker(card.address),
        element('h2', createElement(Text, { id: title })),
        element('p', createElement(Text, { id: text })),
      ].join(''));
    }
  });

  // The class of a drawing is not the id of its site, so which goes with which is written here. A
  // new site needs no line, but until it has one its drawing is only known to be there.
  it('has the drawing of its own site', () => {
    const drawings: Partial<Record<DescribedId, string>> = {
      portfolio: 'portfolio',
      dashboard: 'chart',
    };
    for (const card of siteCards()) {
      const own = card.described && drawings[card.described];
      if (!own) continue;
      const { drawing } = parts(html(createElement(SiteCard, card)));
      assert.ok(drawing.startsWith(`<div class="art ${own}" `), `${card.name} has another drawing`);
    }
  });

  it('with no texts is a low one, with its address and its name', () => {
    const address = 'new.moilolon.com';
    const card = { href: `https://${address}`, address, name: 'New', described: null };
    assert.deepEqual(parts(html(createElement(SiteCard, card))), {
      className: 'card half',
      href: card.href,
      drawing: '',
      body: `${kicker(address)}<h2>New</h2>`,
    });
  });
});

describe('the frame', () => {
  const drawn = html(createElement(Frame, null, createElement('main')));

  it('has the backdrop, the switcher, the controls and what is put in it', () => {
    for (const part of [
      '<div class="backdrop" aria-hidden="true">',
      '<moilolon-nav current="home">',
      'id="lang"',
      'id="theme"',
      '<moilolon-account>',
      '<main></main>',
    ]) {
      assert.ok(drawn.includes(part), `without ${part}`);
    }
  });

  it('has the lights and the grid in the backdrop', () => {
    const lights = ['glow one', 'glow two', 'mesh'].map((name) => `<span class="${name}"></span>`);
    assert.ok(drawn.includes(`<div class="backdrop" aria-hidden="true">${lights.join('')}</div>`));
  });

  it('has in its top bar a link to the front page, for when nav.js does not load', () => {
    const link = '<a href="/">moilolon</a>';
    assert.ok(drawn.includes(
      `<header class="top"><moilolon-nav current="home">${link}</moilolon-nav>`,
    ));
  });

  it('is around every page of home', async () => {
    const [before] = drawn.split('<main>');
    const pages = {
      '/': createElement(Home),
      '/login': await Login({ searchParams: Promise.resolve({}) }),
      '/no-access': createElement(NoAccess),
    };
    for (const [path, page] of Object.entries(pages)) {
      assert.ok(html(page).startsWith(`${before}<main>`), `${path} is not in the frame`);
    }
  });
});

describe('the box of /login and /no-access', () => {
  const text = (id: TextId) => html(createElement(Text, { id }));
  const login = async (query: Record<string, string> = {}) => (
    html(await Login({ searchParams: Promise.resolve(query) }))
  );

  // What is in the only box of `page`, and what is under it
  function box(page: string) {
    const found = /<main><section class="notice">(.*?)<\/section>(.*?)<\/main>/.exec(page);
    assert.ok(found, `no box: ${page}`);
    const [, inside, under] = found;
    return { inside, under };
  }

  it('has the button of the sign-in', async () => {
    const { inside } = box(await login());
    const form = /<form ([^>]*)>(.*?)<\/form>/.exec(inside);
    assert.ok(form, 'no form');
    const [, attributes, content] = form;
    assert.match(attributes, /\bmethod="post"/);
    assert.match(attributes, /\baction="\/auth\/signin"/);
    assert.match(content, /<button [^>]*type="submit"/);
    assert.ok(content.includes(text('login.button')));
  });

  it('says that there is no access, and has the way back', () => {
    const { inside, under } = box(html(createElement(NoAccess)));
    assert.ok(inside.includes(`<h1>${text('noAccess.title')}</h1>`));
    assert.ok(inside.includes(`<p>${text('noAccess.text')}</p>`));
    assert.ok(inside.includes(`<a class="action" href="/">${text('home.back')}</a>`));
    assert.equal(under, '');
  });

  it('has under the sign-in the way back to the site it was asked from, or to home', async () => {
    const back = (href: string, label: string) => (
      `<a class="back" href="${href}"><span aria-hidden="true">← </span>${label}</a>`
    );
    assert.equal(box(await login()).under, back('/', text('home.back')));
    for (const { id, title, url } of sites()) {
      if (id === 'home') continue;
      const { under } = box(await login({ next: new URL('/private', url).href }));
      assert.equal(under, back(url, `${text('site.back')} ${title}`));
    }
  });
});

// The names a screen reader says. A browser takes them from the texts of the page, so what is
// checked here is what gives it a single word: one text, that it can read, once per language.
describe('the name', () => {
  const UNREADABLE = /\s(hidden|inert|aria-hidden)\b/;
  const page = html(createElement(Home));

  // What the text at the start of `drawn` says in each language. It is one that is not seen, with
  // `id` if something points to it.
  function names(drawn: string, id = '') {
    const [open] = /^<span [^>]*>/.exec(drawn) ?? assert.fail(`no text: ${drawn}`);
    assert.equal(open, `<span class="sr-only"${id && ` id="${id}"`}>`);
    const [text] = /^(<span data-lang-text.*?<\/span>)+<\/span>/.exec(drawn.slice(open.length))
      ?? assert.fail(`no text in every language: ${drawn}`);
    assert.doesNotMatch(text, UNREADABLE);
    const said = [...text.matchAll(/<span data-lang-text="(\w+)">([^<]*)<\/span>/g)];
    assert.equal(said.length, LANGS.length, `not one text: ${text}`);
    return Object.fromEntries(said.map(([, lang, words]) => [lang as Lang, words]));
  }

  // The same for the element whose tag is `tag`, named by the text it points to
  function pointed(tag: RegExp) {
    const [open] = tag.exec(page) ?? assert.fail(`no ${tag.source}`);
    assert.doesNotMatch(open, /aria-label=/);
    const id = /aria-labelledby="([^" ]+)"/.exec(open)?.[1] ?? assert.fail(`no name: ${open}`);
    const found = [...page.matchAll(new RegExp(`<[^>]* id="${id}"`, 'g'))];
    assert.equal(found.length, 1, `${id} is not once in the page`);
    return names(page.slice(found[0].index), id);
  }

  it('of the language switch is the word of each language', () => {
    assert.deepEqual(pointed(/<div [^>]*id="lang"[^>]*>/), { en: 'Language', es: 'Idioma' });
  });

  it('of the language switch is the one of a group', () => {
    assert.match(page, /<div [^>]*id="lang"[^>]* role="group"/);
  });

  // Something hidden around the text would hide it too
  it('of the language switch is the first thing in it, with nothing around', () => {
    assert.match(page, /<div [^>]*id="lang"[^>]*><span class="sr-only" id="language-name">/);
  });

  it('of the grid is the word of each language', () => {
    assert.deepEqual(pointed(/<section class="bento"[^>]*>/), { en: 'Sites', es: 'Sitios' });
  });

  // The children of the grid are laid out and animated by position
  it('of the grid is right before it, not one of its children', () => {
    const text = html(createElement(Text, { id: 'sites' }));
    assert.ok(page.includes(
      `<span class="sr-only" id="sites-name">${text}</span><section class="bento"`,
    ));
  });

  it('of the theme button is the text inside it', () => {
    const [, attributes, inside] = /<button ([^>]*id="theme"[^>]*)>(.*?)<\/button>/.exec(page)
      ?? assert.fail('no button');
    assert.doesNotMatch(attributes, /aria-label/);
    assert.deepEqual(names(inside), {
      en: 'Switch between light and dark',
      es: 'Cambiar entre claro y oscuro',
    });
  });
});

describe('the front page', () => {
  it('has the card of every site, in order', () => {
    const cards = siteCards().map((card) => html(createElement(SiteCard, card))).join('');
    assert.ok(html(createElement(Home)).includes(`>${cards}</section>`));
  });
});
