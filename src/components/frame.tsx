import Link from 'next/link';
import type { ReactNode } from 'react';
import { Controls } from '@/components/controls';

// The backdrop and the top bar of every page, around what is its own.
export function Frame({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="backdrop" aria-hidden="true">
        <span className="glow one" /><span className="glow two" /><span className="mesh" />
      </div>

      <header className="top">
        {/* The site switcher shared with the other sites: public/nav.js. */}
        <moilolon-nav current="home"><Link href="/">moilolon</Link></moilolon-nav>
        <Controls />
      </header>

      {children}
    </>
  );
}
