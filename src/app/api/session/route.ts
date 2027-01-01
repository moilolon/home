import { getVisitor } from '@moilolon/auth';
import type { NextRequest } from 'next/server.js';
import { sessionResponse } from '../../../lib/session-response.ts';

export async function GET(request: NextRequest) {
  return sessionResponse(request, await getVisitor());
}
