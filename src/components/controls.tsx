'use client';

import { useSyncExternalStore } from 'react';
import { Text } from '@/components/text';
import { choose, readTheme, subscribe } from '@/lib/preferences';
import { LANGS } from '@/lib/strings';

// The language and theme buttons. Their state is on <html>, set before the first paint by the
// script in <head>; which language button is current is the CSS's job, so nothing flashes.
// Their names are texts read aloud and not seen, never `hidden` nor `aria-hidden`: with those,
// browsers join the two languages in the name.
export function Controls() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'dark' as const);

  return (
    <nav className="controls">
      <div className="switch" id="lang" role="group" aria-labelledby="language-name">
        <span className="sr-only" id="language-name"><Text id="language" /></span>
        {LANGS.map((code) => (
          <button key={code} data-lang={code} onClick={() => choose('lang', code)}>
            {code.toUpperCase()}
          </button>
        ))}
      </div>
      <button
        className="icon-button"
        id="theme"
        onClick={() => choose('theme', theme === 'dark' ? 'light' : 'dark')}
      >
        <span className="sr-only"><Text id="theme" /></span>
        <svg className="sun" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path
            d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
          />
        </svg>
        <svg className="moon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        </svg>
      </button>
      {/* The account, filled by public/nav.js: the right end of the bar. */}
      <moilolon-account />
    </nav>
  );
}
