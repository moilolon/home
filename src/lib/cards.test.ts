import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CARD_TEXTS, siteCards } from './cards.ts';
import { sites, type Site } from './sites.ts';
import { STRINGS } from './strings.ts';

// The real lists, never one written here: a new site must not have to change these tests
const ids = Object.keys(CARD_TEXTS);
const NEW = { id: 'a-new-site', title: 'New', url: 'https://new.moilolon.com/' };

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
    const list = [...sites(), NEW].reverse();
    assert.deepEqual(
      siteCards(list).map((card) => card.described),
      list.filter(({ id }) => id !== 'home').map(({ id }) => (ids.includes(id) ? id : null)),
    );
  });

  // Or a card would say what another site is, or keep the old name of a site renamed in SITES
  it('have as their title the name of the site, and the line of text that goes with it', () => {
    for (const { name, described } of siteCards()) {
      if (!described) continue;
      const { title, text } = CARD_TEXTS[described];
      assert.equal(STRINGS.en[title], name);
      assert.equal(text, title.replace(/\.title$/, '.text'));
    }
  });

  it('need only the entry of a new site', () => {
    assert.deepEqual(siteCards([...sites(), NEW]).at(-1), {
      href: 'https://new.moilolon.com',
      address: 'new.moilolon.com',
      name: 'New',
      described: null,
    });
  });

  // The page would be published without the card
  it('fail the build when a site with texts is not in the list', () => {
    const missing = (list: Site[], names: string[]) => assert.throws(() => siteCards(list), {
      message: `No entry in SITES (public/nav.js) for the card of: ${names.join(', ')}`,
    });
    for (const id of ids) missing(sites().filter((site) => site.id !== id), [id]);
    missing([], ids);
  });
});
