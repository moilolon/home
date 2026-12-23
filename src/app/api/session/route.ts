import type { NextRequest } from 'next/server.js';
import { readSession } from '../../../lib/read-session.ts';
import { sessionResponse } from '../../../lib/session-response.ts';

export async function GET(request: NextRequest) {
  return sessionResponse(request, await readSession());
}
