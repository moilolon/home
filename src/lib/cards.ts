// The cards of the front page: one per site of SITES (public/nav.js), in its order, but home's.
// The address and the name come from there; the texts below are what a card says besides.
import { sites, type Site } from './sites.ts';
import type { TextId } from './strings.ts';

type CardTexts = { title: TextId; text: TextId };

/** By the site's id. A site with none has a card with its name and its address. */
export const CARD_TEXTS = {
  portfolio: { title: 'portfolio.title', text: 'portfolio.text' },
  dashboard: { title: 'dashboards.title', text: 'dashboards.text' },
} as const satisfies Record<string, CardTexts>;

export type DescribedId = keyof typeof CARD_TEXTS;

export type SiteCardData = {
  href: string;
  /** What the card shows as its address: the host of `href`. */
  address: string;
  name: string;
  described: DescribedId | null;
};

const isDescribed = (id: string): id is DescribedId => Object.hasOwn(CARD_TEXTS, id);

/**
 * Throws when a site with texts is not in the list, which is also what happens when public/nav.js
 * cannot be read: the page is written by the build, so the build fails instead of losing a card.
 */
export function siteCards(list: Site[] = sites()): SiteCardData[] {
  const missing = Object.keys(CARD_TEXTS).filter((id) => !list.some((site) => site.id === id));
  if (missing.length > 0) {
    throw new Error(`No entry in SITES (public/nav.js) for the card of: ${missing.join(', ')}`);
  }
  return list.filter((site) => site.id !== 'home').map(({ id, title, url }) => ({
    href: url.replace(/\/$/, ''),
    address: new URL(url).host,
    name: title,
    described: isDescribed(id) ? id : null,
  }));
}
