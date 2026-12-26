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
import { CARD_TEXTS, siteCards } from '../lib/cards.ts';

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

describe('the front page', () => {
  it('has the card of every site, in order', () => {
    const cards = siteCards().map((card) => html(createElement(SiteCard, card))).join('');
    assert.ok(html(createElement(Home)).includes(`>${cards}</section>`));
  });
});
