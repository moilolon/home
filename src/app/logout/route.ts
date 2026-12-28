import type { NextRequest } from 'next/server.js';
import { createRouteClient } from '@moilolon/auth';
import { clearMarker, formNext, fromOurSites, keepNext, seeOther } from '../../lib/auth.ts';

// POST only (a GET answers 405), so a link or an image on another web cannot close the session.
export async function POST(request: NextRequest) {
  if (!fromOurSites(request)) return new Response(null, { status: 403 });

  const response = seeOther((await formNext(request)) ?? '/');
  try {
    // It returns what went wrong at Supabase, where a session may still be valid. Only these two are
    // logged: the message, or the whole error, could say whose it is.
    const { error } = await createRouteClient(request, response).auth.signOut();
    if (error) console.error('Sign-out failed', { code: error.code, status: error.status });
  } catch {
    // The package removes the session cookies whatever happened to the request to Supabase
  }
  clearMarker(response);
  // The one of a sign-in left halfway
  keepNext(response, null);
  return response;
}
