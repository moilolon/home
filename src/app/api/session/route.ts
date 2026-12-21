import type { NextRequest } from 'next/server';
import { getSession } from '@moilolon/auth';
import { sessionResponse } from '@/lib/session-response';

export async function GET(request: NextRequest) {
  return sessionResponse(request, await getSession());
}
