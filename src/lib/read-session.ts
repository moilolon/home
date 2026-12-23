// Who is visiting, for /api/session. The `getSession` of @moilolon/auth answers `null` both when
// there is nobody and when Supabase could not be asked; home has to tell them apart.
import { createClient, type Session } from '@moilolon/auth';
import { cookies, headers } from 'next/headers.js';
import { holdsSession } from './auth.ts';

/** Supabase could not say who is visiting: there may be a session. */
export const UNKNOWN = 'unknown';

// What the package's `updateSession` (proxy.ts) tells the route when Supabase did not answer it in
// time, so that it is not waited for again. It removes the one a browser sends.
const UNREACHABLE_HEADER = 'x-moilolon-auth-unreachable';

// What Supabase answers about a token that is not good. Any other error is not about the visitor:
// a 429, a 5xx, no answer, or a refusal of home itself (a wrong publishable key).
const NOBODY_NAMES = ['AuthInvalidJwtError', 'AuthSessionMissingError'];
const NOBODY_CODES = ['bad_jwt', 'session_expired', 'user_not_found'];

/** The session, from a verified token; `null` when there is nobody for sure; or `UNKNOWN`. */
export async function readSession(): Promise<Session | null | typeof UNKNOWN> {
  if ((await headers()).has(UNREACHABLE_HEADER)) return UNKNOWN;

  const { auth } = await createClient();
  let answer;
  try {
    answer = await auth.getClaims();
  } catch {
    // What Supabase or the network does comes in `error`. It only throws for a token that no key
    // can verify (an `alg` that is not the key's), which is no session.
    return null;
  }

  const { data, error } = answer;
  if (error) {
    if (NOBODY_NAMES.includes(error.name) || NOBODY_CODES.includes(error.code ?? '')) return null;
    // The package removes the session when Supabase refuses to renew it, and only then
    return holdsSession((await cookies()).getAll()) ? UNKNOWN : null;
  }
  // As the package's own `getSession` reads them
  const claims = data?.claims;
  if (!claims || typeof claims.sub !== 'string' || claims.sub === '') return null;
  return {
    userId: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : undefined,
    role: typeof claims.user_role === 'string' && claims.user_role !== '' ? claims.user_role : null,
    claims,
  };
}
