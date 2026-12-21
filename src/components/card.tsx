'use client';

import type { ReactNode } from 'react';

// A card of the grid: it lights up under the pointer, whose position goes to CSS as --x and --y.
type CardProps = { href: string; className: string; children: ReactNode };
export function Card({ href, className, children }: CardProps) {
  return (
    <a
      className={`card ${className}`}
      href={href}
      onPointerMove={(event) => {
        const card = event.currentTarget;
        const frame = card.getBoundingClientRect();
        card.style.setProperty('--x', `${event.clientX - frame.left}px`);
        card.style.setProperty('--y', `${event.clientY - frame.top}px`);
      }}
    >
      {children}
    </a>
  );
}
