import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { allowedHosts, safeNext } from '@moilolon/auth';
import { siteOf, sites } from './sites.ts';

delete process.env.AUTH_ALLOWED_HOSTS;

// SITES as JavaScript reads it, however its entries are written: what sites() must find in full
function declared(): unknown[] {
  const source = readFileSync(new URL('../../public/nav.js', import.meta.url), 'utf8');
  const array = /const SITES = (\[[\s\S]*?\n\s*\]);/.exec(source);
  assert.ok(array, 'public/nav.js no longer declares `const SITES = [...];`');
  return new Function(`return ${array[1]};`)();
}

describe('the sites of nav.js', () => {
  // Without it a site has a card and no sign-in: /api/session refuses it and its next is dropped
  it('are all hosts that @moilolon/auth allows', () => {
    const allowed = allowedHosts();
    const missing = sites().map((site) => new URL(site.url).host)
      .filter((host) => !allowed.includes(host));
    assert.deepEqual(missing, [], 'allow these hosts in @moilolon/auth and take its release first');
  });
});

// What /login does with the `next` of its address
const back = (next?: string) => siteOf(safeNext(next));

describe('the back link of /login', () => {
  it('reads every site of nav.js', () => {
    assert.ok(declared().length > 1);
    // An entry written in a way sites() misses would silently get the front-page link
    assert.deepEqual(sites(), declared());
  });

  it('is the front page with no next, or a next in home', () => {
    for (const next of [undefined, '', '/', '/login', 'https://moilolon.com/x']) {
      assert.equal(back(next), null, String(next));
    }
  });

  it('is the root of the other site the next belongs to', () => {
    assert.deepEqual(back('https://dashboard.moilolon.com/messages?a=1'), {
      id: 'dashboard',
      title: 'Dashboards',
      url: 'https://dashboard.moilolon.com/',
    });
    assert.equal(back('https://portfolio.moilolon.com/')?.title, 'Portfolio');
  });

  it('is the front page with a next that safeNext rejects', () => {
    for (const next of [
      'http://dashboard.moilolon.com/',
      'https://dashboard.moilolon.com.evil.com/',
      'https://user@dashboard.moilolon.com/',
      '//dashboard.moilolon.com/',
      'javascript:alert(1)',
    ]) {
      assert.equal(back(next), null, next);
    }
  });
});

// Runs in a folder of its own, as a deployment that did not get public/nav.js would
function inFolder(nav: string | null, run: () => void) {
  const before = process.cwd();
  const folder = mkdtempSync(join(tmpdir(), 'sites-'));
  if (nav !== null) {
    mkdirSync(join(folder, 'public'));
    writeFileSync(join(folder, 'public', 'nav.js'), nav);
  }
  process.chdir(folder);
  try {
    run();
  } finally {
    process.chdir(before);
    rmSync(folder, { recursive: true });
  }
}

describe('a nav.js that cannot be used', () => {
  const next = 'https://dashboard.moilolon.com/messages';

  it('leaves the front page when it cannot be read', (t) => {
    const logged = t.mock.method(console, 'error', () => {});
    inFolder(null, () => {
      assert.deepEqual(sites(), []);
      assert.equal(back(next), null);
    });
    assert.ok(logged.mock.callCount() > 0);
  });

  it('leaves the front page when no entry can be parsed', () => {
    for (const nav of ['', '{ id: \'dashboard\', title: \'Dashboards\', url: \'not a url\' }']) {
      inFolder(nav, () => assert.equal(back(next), null, nav));
    }
  });
});
