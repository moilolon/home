import type { NextRequest } from 'next/server.js';
import { clearVerifiers, createRouteClient, safeNext } from '@moilolon/auth';
import { keepNext, NEXT_COOKIE, seeOther, startMarker } from '../../../lib/auth.ts';

// The message of the two auth hooks (supabase/migrations/003)
const NOT_ON_THE_LIST = /not on the list/i;

// Where a sign-in that did not end in a session goes. What Supabase or the URL says only picks
// the page: none of it reaches what is shown.
function failed(request: NextRequest, message: string, cancelled: boolean, next: string | null) {
  const query = new URLSearchParams({ error: cancelled ? 'cancelled' : 'failed' });
  if (next) query.set('next', next);
  const response = seeOther(NOT_ON_THE_LIST.test(message) ? '/no-access' : `/login?${query}`);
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
    // GitHub's own refusal (the visitor said no) comes as access_denied with no error_code
    const cancelled = query.get('error') === 'access_denied' && !query.has('error_code');
    return failed(request, query.get('error_description') ?? '', cancelled, next);
  }

  const response = seeOther(next ?? '/');
  try {
    const { error } = await createRouteClient(request, response).auth.exchangeCodeForSession(code);
    if (error) return failed(request, error.message, false, next);
  } catch {
    return failed(request, '', false, next);
  }
  startMarker(response);
  keepNext(response, null);
  clearVerifiers(request, response);
  return response;
}
