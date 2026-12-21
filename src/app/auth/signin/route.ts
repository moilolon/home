import type { NextRequest } from 'next/server.js';
import { createRouteClient } from '@moilolon/auth';
import { callbackUrl, formNext, fromOurSites, keepNext, seeOther } from '../../../lib/auth.ts';

// The button of /login: starts the GitHub sign-in (PKCE, whose verifier goes in a cookie).
export async function POST(request: NextRequest) {
  if (!fromOurSites(request)) return new Response(null, { status: 403 });

  const next = await formNext(request);
  const response = seeOther('/login?error=failed');
  const { data, error } = await createRouteClient(request, response).auth.signInWithOAuth({
    provider: 'github',
    options: { redirectTo: callbackUrl(), skipBrowserRedirect: true },
  });
  if (!error && data.url) {
    response.headers.set('Location', data.url);
    keepNext(response, next);
  }
  return response;
}
