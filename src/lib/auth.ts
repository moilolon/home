// What the login routes of home share. The session itself is @moilolon/auth's; this is what home
// adds: the marker cookie nav.js looks at, where the visitor goes back to and who may ask.
import { safeNext } from '@moilolon/auth';
import { NextResponse, type NextRequest } from 'next/server.js';

/**
 * Says "there may be a session" to nav.js, which only then asks /api/session, so a visitor
 * without one costs no function per page. Readable by JavaScript and holds no secret.
 */
export const SESSION_MARKER = 'moilolon-session';

/**
 * The page to go back to, kept while the visitor is at GitHub. A cookie and not a query of the
 * callback: Supabase is given the one return URL it knows, exactly.
 */
export const NEXT_COOKIE = 'moilolon-next';

// As long as the session cookies of @moilolon/auth
const MARKER_MAX_AGE = 400 * 24 * 60 * 60;
const NEXT_MAX_AGE = 10 * 60;
const NEXT_MAX_LENGTH = 2000;

// The domain rule of the session cookies (@moilolon/auth does not export it)
function cookieScope() {
  const domain = process.env.AUTH_COOKIE_DOMAIN?.trim() || undefined;
  return {
    ...(domain ? { domain } : {}),
    secure: !(process.env.NODE_ENV === 'development' && !domain),
    sameSite: 'lax' as const,
  };
}

export function setMarker(response: NextResponse) {
  response.cookies.set(SESSION_MARKER, '1', {
    ...cookieScope(),
    path: '/',
    maxAge: MARKER_MAX_AGE,
  });
}

export function clearMarker(response: NextResponse) {
  response.cookies.set(SESSION_MARKER, '', { ...cookieScope(), path: '/', maxAge: 0 });
}

/** Keeps `next` for the callback, or forgets the previous one when there is none. */
export function keepNext(response: NextResponse, next: string | null) {
  const value = next && next.length <= NEXT_MAX_LENGTH ? next : '';
  response.cookies.set(NEXT_COOKIE, value, {
    ...cookieScope(),
    httpOnly: true,
    path: '/auth',
    maxAge: value ? NEXT_MAX_AGE : 0,
  });
}

// The PKCE verifiers of @supabase/ssr: the current one, one per recent flow and their index.
const VERIFIER = /^sb-.+-auth-token-(?:flows?-(?:[A-Za-z0-9_-]+-)?)?code-verifier(?:\.\d+)?$/;

/**
 * Removes the verifiers once the sign-in is over, however it ended: @moilolon/auth leaves them
 * behind. The session cookies are not touched.
 */
export function clearVerifiers(request: NextRequest, response: NextResponse) {
  for (const { name } of request.cookies.getAll()) {
    if (VERIFIER.test(name)) {
      response.cookies.set(name, '', { ...cookieScope(), httpOnly: true, path: '/', maxAge: 0 });
    }
  }
}

/** `sb-<project ref>-auth-token`, whole or in chunks. */
export function hasSessionCookie(request: NextRequest) {
  return request.cookies.getAll().some(({ name, value }) =>
    value !== '' && /^sb-.+-auth-token(\.\d+)?$/.test(name));
}

/** The one return URL Supabase knows: /auth/callback beside the sign-in. */
export function callbackUrl() {
  const login = process.env.AUTH_LOGIN_URL?.trim() || 'https://moilolon.com/login';
  return new URL('/auth/callback', login).href;
}

/** A redirect the browser follows with a GET, never kept by a cache. */
export function seeOther(location: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { 'Location': location, 'Cache-Control': 'no-store' },
  });
}

/** The origin, if it is exactly that of a host on the list; `null` otherwise. */
export function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const url = safeNext(origin);
  return url && URL.canParse(url) && new URL(url).origin === origin ? origin : null;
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
