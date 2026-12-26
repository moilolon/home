import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { siteCards } from './cards.ts';
import { sites } from './sites.ts';

const HOME = { id: 'home', title: 'moilolon', url: 'https://moilolon.com/' };
const PORTFOLIO = { id: 'portfolio', title: 'Portfolio', url: 'https://portfolio.moilolon.com/' };
const DASHBOARD = { id: 'dashboard', title: 'Dashboards', url: 'https://dashboard.moilolon.com/' };
const NOTES = { id: 'notes', title: 'Notes', url: 'https://notes.moilolon.com/' };

describe('the cards of the front page', () => {
  it('are the sites of nav.js but home, in its order', () => {
    const others = sites().filter((site) => site.id !== 'home');
    assert.ok(others.length > 0);
    assert.deepEqual(siteCards().map((card) => card.name), others.map((site) => site.title));
  });

  it('open the address they show', () => {
    for (const { href, address } of siteCards()) assert.equal(href, `https://${address}`);
  });

  it('have their texts by the id of the site', () => {
    assert.deepEqual(
      siteCards([HOME, DASHBOARD, PORTFOLIO]).map((card) => [card.address, card.described]),
      [['dashboard.moilolon.com', 'dashboard'], ['portfolio.moilolon.com', 'portfolio']],
    );
  });

  it('need only the entry of a new site', () => {
    assert.deepEqual(siteCards([HOME, PORTFOLIO, DASHBOARD, NOTES]).at(-1), {
      href: 'https://notes.moilolon.com',
      address: 'notes.moilolon.com',
      name: 'Notes',
      described: null,
    });
  });

  // The page would be published without the card
  it('fail the build when a site with texts is not in the list', () => {
    assert.throws(() => siteCards([HOME, PORTFOLIO]), /for the card of: dashboard$/);
    assert.throws(() => siteCards([]), /for the card of: portfolio, dashboard$/);
  });
});
