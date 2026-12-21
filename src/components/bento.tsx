'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { readLang, subscribe } from '@/lib/preferences';
import { STRINGS } from '@/lib/strings';

// The grid of cards, labelled in the language of the page. suppressHydrationWarning: labelsScript
// (src/lib/preferences.ts) puts aria-label in that language before React hydrates with the
// server's, English; it covers this element's own attributes, not the cards inside.
export function Bento({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(subscribe, readLang, () => 'en' as const);
  return (
    <section className="bento" aria-label={STRINGS[lang].sites} suppressHydrationWarning>
      {children}
    </section>
  );
}
