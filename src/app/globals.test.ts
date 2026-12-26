// The rules of globals.css that the names of the page depend on, read as text: no browser here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { LANGS } from '../lib/strings.ts';

const CSS = readFileSync(new URL('./globals.css', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');

// What the rules for exactly `selector` declare, the later ones over the earlier
function declared(selector: string) {
  const found: Record<string, string> = {};
  for (const [, selectors, body] of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(',').some((one) => one.trim() === selector)) continue;
    for (const line of body.split(';')) {
      const [name, value] = line.split(/:([\s\S]*)/).map((part) => part.trim());
      if (name) found[name] = value;
    }
  }
  return found;
}

// A name a screen reader says is a text it can read: out of sight, but never out of its tree.
describe('the texts read aloud and not seen', () => {
  for (const selector of ['.sr-only', '.notice .sr-only']) {
    it(`are out of sight and out of the flow with ${selector}`, () => {
      const { display, visibility, ...rest } = declared(selector);
      assert.deepEqual({ display, visibility }, { display: undefined, visibility: undefined });
      assert.equal(rest.position, 'absolute');
      assert.equal(rest.overflow, 'hidden');
      assert.equal(rest['clip-path'], 'inset(50%)');
      assert.deepEqual([rest.width, rest.height], ['1px', '1px']);
    });

    it(`are not copied with the page with ${selector}`, () => {
      const rule = declared(selector);
      // Safari only knows the one with the prefix
      assert.deepEqual([rule['user-select'], rule['-webkit-user-select']], ['none', 'none']);
    });
  }
});

describe('a text in every language', () => {
  it('shows the one of <html lang> only', () => {
    assert.equal(declared('[data-lang-text]').display, 'none');
    for (const lang of LANGS) {
      const { display } = declared(`:root[lang="${lang}"] [data-lang-text="${lang}"]`);
      assert.equal(display, 'contents', `${lang} is never shown`);
    }
  });
});
