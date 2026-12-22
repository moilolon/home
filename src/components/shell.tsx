import Link from 'next/link';
import type { ReactNode } from 'react';
import { Controls } from '@/components/controls';
import { Text } from '@/components/text';
import type { Site } from '@/lib/sites';

// The backdrop, the top bar and the one box of /login and /no-access, signed with the name of the
// site. `back` adds the discreet way back under the box, for a box that has none of its own: to the
// front page, or to the root of `backTo`, the site the visitor came from.
type ShellProps = { children: ReactNode; back?: boolean; backTo?: Site | null };

export function Shell({ children, back = false, backTo = null }: ShellProps) {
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
        <section className="notice">
          <p className="wordmark">
            <span className="at" aria-hidden="true">~/</span><em>moilolon</em>
            <span className="caret" aria-hidden="true" />
          </p>
          {children}
        </section>
        {back && (backTo
          ? (
              <a className="back" href={backTo.url}>
                <span aria-hidden="true">← </span><Text id="site.back" /> {backTo.title}
              </a>
            )
          : (
              <Link className="back" href="/">
                <span aria-hidden="true">← </span><Text id="home.back" />
              </Link>
            ))}
      </main>
    </>
  );
}
