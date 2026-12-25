// What /api/session answers, for a session already read.
import type { Session } from '@moilolon/auth';
import { NextResponse, type NextRequest } from 'next/server.js';
import {
  allowedOrigin,
  clearMarker,
  justIssued,
  randomMark,
  SESSION_MARKER,
  sessionMark,
  setMarker,
} from './auth.ts';
import { UNKNOWN } from './read-session.ts';

export interface User {
  name: string;
  avatar: string | null;
  role: string | null;
}

// The name and the picture GitHub gave at sign-in. The user can change their own metadata, so it
// is only shown, never trusted: the role comes from its own claim.
function userOf(session: Session): User {
  const metadata = (session.claims.user_metadata ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof metadata[key] === 'string' ? metadata[key] : '');
  const avatar = text('avatar_url');
  return {
    name: text('full_name') || text('name') || text('user_name') || session.email || 'GitHub',
    avatar: avatar.startsWith('https://') ? avatar : null,
    role: session.role,
  };
}

/** `UNKNOWN` answers a 503 and no user: it is not «nobody», and it changes no cookie. */
export function sessionResponse(
  request: NextRequest,
  session: Session | null | typeof UNKNOWN,
) {
  const unknown = session === UNKNOWN;
  const response = NextResponse.json(
    unknown ? { error: 'unavailable' } : { user: session ? userOf(session) : null },
    { status: unknown ? 503 : 200, headers: { 'Cache-Control': 'no-store', 'Vary': 'Origin' } },
  );
  const origin = allowedOrigin(request.headers.get('origin'));
  if (origin) {
    response.headers.set('Access-Control-Allow-Origin', origin);
    response.headers.set('Access-Control-Allow-Credentials', 'true');
  }
  if (unknown) return response;
  if (session) {
    const mark = sessionMark(session.claims);
    const came = request.cookies.get(SESSION_MARKER)?.value;
    if (mark) {
      // Not in every answer: a late one, of a session whose marker was right when it was asked,
      // would put it over the one of whoever signed in meanwhile on another tab.
      if (came !== mark || justIssued(session.claims)) setMarker(response, mark);
    } else if (!came) {
      // Only when none came: with another one in every answer, a site that asks again when the
      // marker changes would never stop.
      setMarker(response, randomMark());
    }
  } else if (request.cookies.has(SESSION_MARKER)) {
    // Also when session cookies came: they are of no session, and the marker would keep every site
    // asking.
    clearMarker(response);
  }
  return response;
}
