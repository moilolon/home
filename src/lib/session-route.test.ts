// The /api/session route itself, with the session read from a token whose signature is checked.
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { registerHooks } from 'node:module';
import { after, before, describe, it } from 'node:test';
import { NextRequest } from 'next/server.js';

process.env.SUPABASE_URL = 'https://fake.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY = 'filler';
delete process.env.AUTH_COOKIE_DOMAIN;
delete process.env.AUTH_ALLOWED_HOSTS;

// next/headers only works inside a Next.js request: here it reads the request under test.
const current = globalThis as unknown as { testRequest: NextRequest };
const headersModule = `data:text/javascript,
  export const cookies = async () => globalThis.testRequest.cookies;
  export const headers = async () => globalThis.testRequest.headers;`;
registerHooks({
  resolve: (specifier, context, nextResolve) => (specifier === 'next/headers.js'
    ? { url: headersModule, shortCircuit: true }
    : nextResolve(specifier, context)),
});
const { GET } = await import('../app/api/session/route.ts');

const pair = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });
const project = pair();
const forger = pair();
const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

// A session cookie whose access token is signed with the given key, under the project's key id.
function cookie(key: KeyObject) {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const signed = `${base64({ alg: 'ES256', kid: 'k1' })}.${base64({
    sub: 'u1',
    exp: expires,
    user_role: 'owner',
    user_metadata: { full_name: 'Owner' },
  })}`;
  const signature = sign('sha256', Buffer.from(signed), { key, dsaEncoding: 'ieee-p1363' });
  const session = {
    access_token: `${signed}.${signature.toString('base64url')}`,
    refresh_token: 'refresh',
    expires_at: expires,
    user: { id: 'u1' },
  };
  return `sb-fake-auth-token=base64-${base64(session)}; moilolon-session=1`;
}

async function ask(cookies: string) {
  current.testRequest = new NextRequest('https://moilolon.com/api/session', {
    headers: { cookie: cookies, origin: 'https://dashboard.moilolon.com' },
  });
  const response = await GET(current.testRequest);
  return { response, body: await response.json() };
}

const realFetch = globalThis.fetch;
before(() => {
  const jwk = { ...project.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'ES256' };
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);
    assert.ok(url.endsWith('/auth/v1/.well-known/jwks.json'), url);
    return Response.json({ keys: [jwk] });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});

describe('GET /api/session', () => {
  it('says who holds a token the project signed', async () => {
    const { response, body } = await ask(cookie(project.privateKey));
    assert.deepEqual(body, { user: { name: 'Owner', avatar: null, role: 'owner' } });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('access-control-allow-origin'), 'https://dashboard.moilolon.com');
  });

  it('says nobody for a forged signature', async () => {
    const { body } = await ask(cookie(forger.privateKey));
    assert.deepEqual(body, { user: null });
  });

  it('says nobody without a session cookie', async () => {
    const { body } = await ask('a=b');
    assert.deepEqual(body, { user: null });
  });
});
