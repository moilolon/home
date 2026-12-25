import type { NextRequest } from 'next/server.js';
import { clearVerifiers, createRouteClient, safeNext } from '@moilolon/auth';
import {
  keepNext,
  NEXT_COOKIE,
  randomMark,
  seeOther,
  sessionMark,
  startMarker,
} from '../../../lib/auth.ts';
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

// The mark of the session just opened, once its token is verified. A session that cannot be verified
// now (the signing keys do not answer) is open all the same, and /api/session gives it its own
// mark later; the marker of an earlier session must not stay until then.
async function markOf({ auth }: ReturnType<typeof createRouteClient>, token: string) {
  try {
    return sessionMark((await auth.getClaims(token)).data?.claims) ?? randomMark();
  } catch {
    return randomMark();
  }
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
  let mark: string;
  try {
    const client = createRouteClient(request, response);
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (error) return failed(request, signInFailure({ message: error.message }), next);
    mark = await markOf(client, data.session.access_token);
  } catch {
    return failed(request, 'failed', next);
  }
  startMarker(response, mark);
  keepNext(response, null);
  clearVerifiers(request, response);
  return response;
}
