// What /api/session answers, for a session already read.
import type { Session } from '@moilolon/auth';
import { NextResponse, type NextRequest } from 'next/server.js';
import { allowedOrigin, clearMarker, hasSessionCookie, SESSION_MARKER, setMarker } from './auth.ts';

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

export function sessionResponse(request: NextRequest, session: Session | null) {
  const response = NextResponse.json(
    { user: session ? userOf(session) : null },
    { headers: { 'Cache-Control': 'no-store', 'Vary': 'Origin' } },
  );
  const origin = allowedOrigin(request.headers.get('origin'));
  if (origin) {
    response.headers.set('Access-Control-Allow-Origin', origin);
    response.headers.set('Access-Control-Allow-Credentials', 'true');
  }
  if (session) {
    setMarker(response);
  } else if (request.cookies.has(SESSION_MARKER) && !hasSessionCookie(request)) {
    // The refresh was rejected (proxy.ts took the session cookies off the request) or the
    // session is gone. After a 429 or a network error they are still there, and so is the marker.
    clearMarker(response);
  }
  return response;
}
