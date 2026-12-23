import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { initScript, labelsScript, preferenceCookie } from './preferences.ts';
import { LANGS, STRINGS } from './strings.ts';

interface Page {
  cookie?: string;
  stored?: Record<string, string>;
  language?: string;
  dark?: boolean;
}

// Runs the inline script against a fake page and returns what it put on <html>.
function run({ cookie = '', stored = {}, language = 'en-US', dark = false }: Page) {
  const root = { lang: 'en', dataset: {} as Record<string, string> };
  const page = { documentElement: root, cookie };
  const storage = { getItem: (key: string) => stored[key] ?? null };
  const system = { language };
  const media = () => ({ matches: dark });
  const script = new Function('document', 'localStorage', 'navigator', 'matchMedia', initScript);
  script(page, storage, system, media);
  return { lang: root.lang, theme: root.dataset.theme };
}

describe('initScript', () => {
  it('follows the browser language and the system theme without a saved choice', () => {
    assert.deepEqual(run({ language: 'es-ES', dark: true }), { lang: 'es', theme: 'dark' });
    assert.deepEqual(run({ language: 'fr-FR', dark: false }), { lang: 'en', theme: 'light' });
  });

  it('prefers the cookies of the domain to the browser storage', () => {
    const result = run({
      cookie: 'a=b; moilolon-lang=es; moilolon-theme=light',
      stored: { lang: 'en', theme: 'dark' },
      dark: true,
    });
    assert.deepEqual(result, { lang: 'es', theme: 'light' });
  });

  it('falls back to the browser storage, and ignores values it does not know', () => {
    assert.deepEqual(run({ stored: { lang: 'es', theme: 'dark' } }), { lang: 'es', theme: 'dark' });
    assert.deepEqual(
      run({ cookie: 'moilolon-lang=de; moilolon-theme=blue', dark: true }),
      { lang: 'en', theme: 'dark' },
    );
  });
});

// The other sites read these cookies: the exact text is the contract with them
describe('preferenceCookie', () => {
  it('is a cookie of the whole domain, on moilolon.com and under it', () => {
    for (const host of ['moilolon.com', 'www.moilolon.com']) {
      assert.equal(
        preferenceCookie('theme', 'dark', host),
        'moilolon-theme=dark; domain=.moilolon.com; path=/; max-age=31536000; samesite=lax; secure',
      );
      assert.equal(
        preferenceCookie('lang', 'es', host),
        'moilolon-lang=es; domain=.moilolon.com; path=/; max-age=31536000; samesite=lax; secure',
      );
    }
  });

  it('is none away from the domain', () => {
    for (const host of ['localhost', 'home.vercel.app', 'evil-moilolon.com', 'moilolon.com.evil.com']) {
      assert.equal(preferenceCookie('theme', 'dark', host), null, host);
      assert.equal(preferenceCookie('lang', 'es', host), null, host);
    }
  });
});

describe('STRINGS', () => {
  it('has the same texts in every language, none empty', () => {
    const [first, ...others] = LANGS.map((lang) => Object.keys(STRINGS[lang]));
    for (const keys of others) assert.deepEqual(keys, first);
    for (const lang of LANGS) {
      for (const text of Object.values(STRINGS[lang])) assert.notEqual(text.trim(), '');
    }
  });
});

describe('labelsScript', () => {
  it('puts the labels of the page language on the switch, the theme button and the grid', () => {
    const set: Record<string, string> = {};
    const root = { lang: 'es' };
    const page = {
      documentElement: root,
      querySelector: (selector: string) => ({
        setAttribute: (_: string, value: string) => { set[selector] = value; },
      }),
    };
    new Function('document', labelsScript(STRINGS))(page);
    assert.deepEqual(set, {
      '#lang': 'Idioma',
      '#theme': 'Cambiar entre claro y oscuro',
      '.bento': 'Sitios',
    });
  });
});
