// What the login routes of home share. The session itself is @moilolon/auth's; this is what home
// adds: the marker cookie nav.js looks at, where the visitor goes back to and who may ask.
import { createHash, randomBytes } from 'node:crypto';
import {
  allowedOrigin,
  loginUrl,
  removeCookie,
  safeNext,
  sharedCookieOptions,
} from '@moilolon/auth';
import { NextResponse, type NextRequest } from 'next/server.js';

/**
 * Says "there may be a session" to nav.js, which only then asks /api/session, so a visitor
 * without one costs no function per page. Its value says which session it is and nothing of whose
 * (`sessionMark`), so a site can tell that what it keeps is of another one. Readable by JavaScript
 * and holds no secret.
 */
export const SESSION_MARKER = 'moilolon-session';

/**
 * The page to go back to, kept while the visitor is at GitHub. A cookie and not a query of the
 * callback: Supabase is given the one return URL it knows, exactly.
 */
export const NEXT_COOKIE = 'moilolon-next';

const MARK_BYTES = 16;
/**
 * How long after its token was issued a session has its marker written again although it is right,
 * so that its 400 days start over in a browser in use. The renewal is proxy.ts's, before the route
 * runs, and nothing tells the route of it: the age of the token does. It costs two things. A late
 * answer to a request handled within these seconds can still put its marker over the one of a
 * session opened meanwhile; and with the clocks of Supabase and home further apart than this, the
 * days do not start over.
 */
const JUST_ISSUED_SECONDS = 30;
const NEXT_MAX_AGE = 10 * 60;
const NEXT_MAX_LENGTH = 2000;

/**
 * The mark of a session, from the claims of a token that was verified: the first 128 bits, in hex,
 * of SHA-256 over a fixed prefix and `session_id`, a random UUID that stays when the token is
 * renewed. `null` when the claims do not have it.
 */
export function sessionMark(claims: Record<string, unknown> | undefined): string | null {
  const id = claims?.session_id;
  if (typeof id !== 'string' || id === '') return null;
  return createHash('sha256')
    .update(`moilolon-session:${id}`)
    .digest('hex')
    .slice(0, MARK_BYTES * 2);
}

/**
 * Whether the verified token was issued just now, whoever renewed it. In both directions, because
 * the clock of Supabase may be ahead; without an `iat` that can be read, it was not.
 */
export function justIssued({ iat }: Record<string, unknown>) {
  return typeof iat === 'number' && Math.abs(Date.now() / 1000 - iat) <= JUST_ISSUED_SECONDS;
}

/**
 * For a session whose mark cannot be known: it looks like any other mark and is of no session, so
 * no site takes what it keeps of an earlier one for this one's.
 */
export const randomMark = () => randomBytes(MARK_BYTES).toString('hex');

// For the hosts of the session cookies, and for as long
export function setMarker(response: NextResponse, mark: string) {
  response.cookies.set(SESSION_MARKER, mark, sharedCookieOptions());
}

/** The marker of a new sign-in, which leaves no older one of the host alone beside it. */
export function startMarker(response: NextResponse, mark: string) {
  // The value takes the place of the removal of the domain, and the one of the host alone stays
  removeCookie(response, SESSION_MARKER);
  setMarker(response, mark);
}

export function clearMarker(response: NextResponse) {
  removeCookie(response, SESSION_MARKER);
}

/** Keeps `next` for the callback, or forgets the previous one when there is none. */
export function keepNext(response: NextResponse, next: string | null) {
  const options = { httpOnly: true, path: '/auth' };
  if (next && next.length <= NEXT_MAX_LENGTH) {
    response.cookies.set(NEXT_COOKIE, next, {
      ...sharedCookieOptions(),
      ...options,
      maxAge: NEXT_MAX_AGE,
    });
  } else {
    removeCookie(response, NEXT_COOKIE, options);
  }
}

/** The one return URL Supabase knows: /auth/callback beside the sign-in. */
export function callbackUrl() {
  return new URL('/auth/callback', loginUrl()).href;
}

/** A redirect the browser follows with a GET, never kept by a cache. */
export function seeOther(location: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { 'Location': location, 'Cache-Control': 'no-store' },
  });
}

/** Lets a page of the sites, and no other, read the answer to what it asked with credentials. */
export function allowReading(request: NextRequest, response: NextResponse) {
  response.headers.set('Vary', 'Origin');
  const origin = allowedOrigin(request.headers.get('origin'));
  if (!origin) return;
  response.headers.set('Access-Control-Allow-Origin', origin);
  response.headers.set('Access-Control-Allow-Credentials', 'true');
}

/**
 * Whether a POST that signs in or out comes from one of the sites (or from this same host, as on
 * a preview), so another web cannot start or close a session. A browser that says nothing about
 * it is let through: the session cookies are sameSite=lax and do not travel cross-site anyway.
 */
export function fromOurSites(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false;
  const origin = request.headers.get('origin');
  // "null" is what a page with a no-referrer policy sends
  if (!origin || origin === 'null') return true;
  if (allowedOrigin(origin)) return true;
  return URL.canParse(origin) && new URL(origin).host === request.headers.get('host');
}

/** The `next` field of a posted form, or `null` if it is not a place we send visitors to. */
export async function formNext(request: NextRequest) {
  try {
    const value = (await request.formData()).get('next');
    return typeof value === 'string' ? safeNext(value) : null;
  } catch {
    return null;
  }
}
