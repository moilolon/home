import type { NextRequest } from 'next/server.js';
import { clearVerifiers, createRouteClient, safeNext } from '@moilolon/auth';
import { keepNext, NEXT_COOKIE, seeOther, startMarker } from '../../../lib/auth.ts';
import { type SignInFailure, signInFailure } from '../../../lib/sign-in-failure.ts';

// Where a sign-in that did not end in a session goes. What Supabase or the URL says only picks
// the page: none of it reaches what is shown.
function failed(request: NextRequest, failure: SignInFailure, next: string | null) {
  const query = new URLSearchParams({ error: failure });
  if (next) query.set('next', next);
  const response = seeOther(failure === 'no-access' ? '/no-access' : `/login?${query}`);
  keepNext(response, null);
  clearVerifiers(request, response);
  return response;
}

// Back from GitHub: changes the code for the session and returns to where the visitor was.
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const next = safeNext(request.cookies.get(NEXT_COOKIE)?.value);
  const code = query.get('code');

  if (query.has('error') || query.has('error_code') || !code) {
    const failure = signInFailure({
      error: query.get('error'),
      errorCode: query.get('error_code'),
      message: query.get('error_description'),
    });
    return failed(request, failure, next);
  }

  const response = seeOther(next ?? '/');
  try {
    const { error } = await createRouteClient(request, response).auth.exchangeCodeForSession(code);
    if (error) return failed(request, signInFailure({ message: error.message }), next);
  } catch {
    return failed(request, 'failed', next);
  }
  startMarker(response);
  keepNext(response, null);
  clearVerifiers(request, response);
  return response;
}
