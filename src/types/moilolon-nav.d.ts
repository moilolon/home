import type { DetailedHTMLProps, HTMLAttributes } from 'react';

// <moilolon-nav>, the site switcher, and <moilolon-account>, the account button: both defined by
// public/nav.js
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'moilolon-nav': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>
        & { current?: string; account?: 'none' };
      'moilolon-account': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}
