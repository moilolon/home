import Link from 'next/link';
import type { ReactNode } from 'react';
import { Frame } from '@/components/frame';
import { Text } from '@/components/text';
import type { Site } from '@/lib/sites';

// The one box of /login and /no-access, in the frame of the front page and signed with the name of
// the site. `back` adds the discreet way back under the box, for a box that has none of its own: to the
// front page, or to the root of `backTo`, the site the visitor came from.
type ShellProps = { children: ReactNode; back?: boolean; backTo?: Site | null };

export function Shell({ children, back = false, backTo = null }: ShellProps) {
  return (
    <Frame>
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
    </Frame>
  );
}
