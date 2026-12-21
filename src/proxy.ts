import type { NextRequest } from 'next/server';
import { updateSession } from '@moilolon/auth';

// Renews the session before the login routes and /api/session run. The page, /index.html,
// /nav.js and the files stay out of the matcher: they come from the build, with no function.
export const proxy = (request: NextRequest) => updateSession(request);

// Next.js reads the matcher without running the file, so it is written out.
// src/lib/auth.test.ts checks it against the package's authMatcher.
export const config = { matcher: ['/login', '/auth/:path*', '/logout', '/api/session'] };
