import type { ReactNode } from 'react';
import { Text } from '@/components/text';

// The grid of cards and its name, a text read aloud and not seen. The name is outside the grid,
// whose children are laid out and animated by position.
export function Bento({ children }: { children: ReactNode }) {
  return (
    <>
      <span className="sr-only" id="sites-name"><Text id="sites" /></span>
      <section className="bento" aria-labelledby="sites-name">{children}</section>
    </>
  );
}
