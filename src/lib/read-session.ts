// Who is visiting, for /api/session. The `getSession` of @moilolon/auth answers `null` both when
// there is nobody and when Supabase could not be asked; home has to tell them apart.
import { createClient, type Session } from '@moilolon/auth';
import { headers } from 'next/headers.js';

/** Supabase could not say who is visiting: there may be a session. */
export const UNKNOWN = 'unknown';

// What the package's `updateSession` (proxy.ts) tells the route when Supabase did not answer it in
// time, so that it is not waited for again. It removes the one a browser sends.
const UNREACHABLE_HEADER = 'x-moilolon-auth-unreachable';

// What Supabase answers about a token that is not good, or a session that is over when it is renewed:
// the codes for which the package removes one, and `bad_jwt`. supabase-js turns `session_not_found`
// into an `AuthSessionMissingError`, with no code. Any other error does not say that the session is
// over: a 429, a 5xx, no answer, a refusal of home itself (a wrong publishable key), or a renewal that
// the hook or a ban refuses.
const NOBODY_NAMES = ['AuthInvalidJwtError', 'AuthSessionMissingError'];
const NOBODY_CODES = [
  'bad_jwt',
  'refresh_token_already_used',
  'refresh_token_not_found',
  'session_expired',
  'user_not_found',
];

// What `getClaims` throws, and does not return, for a token whose `alg` is not the one of its key:
// supabase-js for one it does not know, and Node.js when the key is of another kind. A key that is
// broken says something else ("Invalid keyData").
const isWrongAlg = (error: unknown) => error instanceof Error
  && (error.message === 'Invalid alg claim' || /^(Invalid )?JWK "(kty|crv|alg)"/.test(error.message));

/** The session, from a verified token; `null` when there is nobody for sure; or `UNKNOWN`. */
export async function readSession(): Promise<Session | null | typeof UNKNOWN> {
  if ((await headers()).has(UNREACHABLE_HEADER)) return UNKNOWN;

  const { auth } = await createClient();
  let answer;
  try {
    answer = await auth.getClaims();
  } catch (error) {
    // No key can verify that token, so it is no session. Anything else it throws says nothing of the
    // visitor: for example, the signing keys answered with a 200 but not as a list.
    return isWrongAlg(error) ? null : UNKNOWN;
  }

  const { data, error } = answer;
  if (error) {
    // By the error alone and not by the cookies that are left: the session may be only in the package's
    // kept copy (`…-kept-<id>`), and that of another person stays when the visitor's session is over.
    const isNobody = NOBODY_NAMES.includes(error.name) || NOBODY_CODES.includes(error.code ?? '');
    return isNobody ? null : UNKNOWN;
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
