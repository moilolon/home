import type { DetailedHTMLProps, HTMLAttributes } from 'react';

// <moilolon-nav>, the site switcher defined by public/nav.js
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'moilolon-nav': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>
        & { current?: string };
    }
  }
}
