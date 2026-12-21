import type { Metadata } from 'next';
import Link from 'next/link';
import { Shell } from '@/components/shell';
import { Text } from '@/components/text';

export const metadata: Metadata = {
  title: 'No access · moilolon',
  alternates: { canonical: 'https://moilolon.com/no-access' },
  robots: { index: false },
};

export default function NoAccess() {
  return (
    <Shell>
      <h1><Text id="noAccess.title" /></h1>
      <p><Text id="noAccess.text" /></p>
      <Link className="action" href="/"><Text id="noAccess.home" /></Link>
    </Shell>
  );
}
