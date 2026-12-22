// The sites, for the pages of home that name one. The list is SITES in public/nav.js, the only
// one there is: that file is served as it is and cannot import, so it is read here as text.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Site = { id: string; title: string; url: string };

const ENTRY = /\{ id: '([^']+)', title: '([^']+)', url: '([^']+)' \}/g;

/** None if the file cannot be read: a back link is not worth a page that answers 500. */
export function sites(): Site[] {
  try {
    const source = readFileSync(join(process.cwd(), 'public', 'nav.js'), 'utf8');
    return [...source.matchAll(ENTRY)]
      .map(([, id, title, url]) => ({ id, title, url }))
      .filter((site) => URL.canParse(site.url));
  } catch (error) {
    console.error('The sites of public/nav.js could not be read', error);
    return [];
  }
}

/**
 * The other site a `next` belongs to, or `null` when it is home's, a path, or a host with no
 * entry in SITES. `next` is what `safeNext` let through: never the raw query.
 */
export function siteOf(next: string | null): Site | null {
  if (!next || !URL.canParse(next)) return null;
  const { host } = new URL(next);
  return sites().find((site) => site.id !== 'home' && new URL(site.url).host === host) ?? null;
}
