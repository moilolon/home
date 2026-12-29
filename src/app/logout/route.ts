import type { NextRequest } from 'next/server.js';
import { createRouteClient } from '@moilolon/auth';
import { allowReading, clearMarker, formNext, fromOurSites, keepNext, seeOther } from '../../lib/auth.ts';

// The form of Supabase's codes. An answer that is not Supabase's could bring a token as its code.
const CODE = /^[a-z]+(_[a-z]+)*$/;

// POST only (a GET answers 405), so a link or an image on another web cannot close the session.
export async function POST(request: NextRequest) {
  if (!fromOurSites(request)) return new Response(null, { status: 403 });

  const response = seeOther((await formNext(request)) ?? '/');
  try {
    // `local`: this browser alone, and not the person's other devices. The package asks for it for each
    // session it finds in the cookies that came, also those of other people and the kept copies.
    // It returns what went wrong at Supabase, where a session may still be valid. home logs only
    // these two: the message, or the whole error, could say whose it is. supabase-js writes by itself
    // the whole error of a renewal that failed, so no message of the hook may name anybody.
    const { error } = await createRouteClient(request, response).auth.signOut({ scope: 'local' });
    if (error) {
      const code = CODE.test(error.code ?? '') ? error.code : undefined;
      console.error('Sign-out failed', { code, status: error.status });
    }
  } catch {
    // The package removes the session cookies whatever happened to the request to Supabase
  }
  clearMarker(response);
  // The one of a sign-in left halfway
  keepNext(response, null);
  // For nav.js, which asks from the page and has to know whether it went well
  allowReading(request, response);
  return response;
}
