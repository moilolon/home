import type { Metadata } from 'next';
import { safeNext } from '@moilolon/auth';
import { GitHubMark } from '@/components/github-mark';
import { Shell } from '@/components/shell';
import { Text } from '@/components/text';

export const metadata: Metadata = {
  title: 'Sign in · moilolon',
  alternates: { canonical: 'https://moilolon.com/login' },
  robots: { index: false },
};

type Query = Promise<Record<string, string | string[] | undefined>>;

export default async function Login({ searchParams }: { searchParams: Query }) {
  const { next, error } = await searchParams;
  const back = typeof next === 'string' ? safeNext(next) : null;

  return (
    <Shell back>
      <h1><Text id="login.title" /></h1>
      {/* Only these two messages exist: nothing of the URL is shown. */}
      {error !== undefined && (
        <p className="problem" role="alert">
          <Text id={error === 'cancelled' ? 'login.cancelled' : 'login.failed'} />
        </p>
      )}
      <form method="post" action="/auth/signin">
        {back && <input type="hidden" name="next" value={back} />}
        <button className="action" type="submit">
          <GitHubMark />
          <Text id="login.button" />
        </button>
      </form>
    </Shell>
  );
}
