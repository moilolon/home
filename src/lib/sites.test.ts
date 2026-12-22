import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { safeNext } from '@moilolon/auth';
import { siteOf, sites } from './sites.ts';

delete process.env.AUTH_ALLOWED_HOSTS;

// What /login does with the `next` of its address
const back = (next?: string) => siteOf(safeNext(next));

describe('the back link of /login', () => {
  it('reads the sites of nav.js', () => {
    assert.deepEqual(sites().map((site) => site.id), ['home', 'portfolio', 'dashboard']);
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
