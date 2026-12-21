'use client';

import { useSyncExternalStore } from 'react';
import { choose, readLang, readTheme, subscribe } from '@/lib/preferences';
import { LANGS, STRINGS } from '@/lib/strings';

// The language and theme buttons. Their state is on <html>, set before the first paint by the
// script in <head>; which language button is current is the CSS's job, so nothing flashes.
export function Controls() {
  const lang = useSyncExternalStore(subscribe, readLang, () => 'en' as const);
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'dark' as const);

  return (
    <nav className="controls">
      {/* suppressHydrationWarning, here and on #theme: labelsScript (src/lib/preferences.ts) puts
          aria-label in the page's language before React hydrates with the server's, English. */}
      <div
        className="switch"
        id="lang"
        role="group"
        aria-label={STRINGS[lang].language}
        suppressHydrationWarning
      >
        {LANGS.map((code) => (
          <button key={code} data-lang={code} onClick={() => choose('lang', code)}>
            {code.toUpperCase()}
          </button>
        ))}
      </div>
      <button
        className="icon-button"
        id="theme"
        aria-label={STRINGS[lang].theme}
        suppressHydrationWarning
        onClick={() => choose('theme', theme === 'dark' ? 'light' : 'dark')}
      >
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
