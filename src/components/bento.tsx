'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { readLang, subscribe } from '@/lib/preferences';
import { STRINGS } from '@/lib/strings';

// The grid of cards, labelled in the language of the page.
export function Bento({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(subscribe, readLang, () => 'en' as const);
  return <section className="bento" aria-label={STRINGS[lang].sites}>{children}</section>;
}
