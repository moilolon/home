import type { NextRequest } from 'next/server.js';
import { getSession } from '@moilolon/auth';
import { sessionResponse } from '../../../lib/session-response.ts';

export async function GET(request: NextRequest) {
  return sessionResponse(request, await getSession());
}
