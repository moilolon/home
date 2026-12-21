import Link from 'next/link';
import type { ReactNode } from 'react';
import { Controls } from '@/components/controls';

// The backdrop and the top bar of the page, around the one box of /login and /no-access.
export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="backdrop" aria-hidden="true">
        <span className="glow one" /><span className="glow two" /><span className="mesh" />
      </div>

      <header className="top">
        <moilolon-nav current="home"><Link href="/">moilolon</Link></moilolon-nav>
        <Controls />
      </header>

      <main>
        <section className="notice">{children}</section>
      </main>
    </>
  );
}
