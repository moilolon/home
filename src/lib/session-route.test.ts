// The /api/session route itself, with the session read from a token whose signature is checked.
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { registerHooks } from 'node:module';
import { after, before, beforeEach, describe, it } from 'node:test';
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
// Imported after the hook: the package reads next/headers too
const { updateSession } = await import('@moilolon/auth');
const { GET } = await import('../app/api/session/route.ts');

const pair = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });
const project = pair();
const forger = pair();
const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

// The keys are kept in memory by their id: a new one for each cookie, so that each case asks.
let kid = '';
let kids = 0;

// A session cookie whose access token is signed with the given key, under the project's key id.
function cookie(key: KeyObject, { left = 3600, alg = 'ES256' } = {}) {
  kid = `k${++kids}`;
  const expires = Math.floor(Date.now() / 1000) + left;
  const signed = `${base64({ alg, kid })}.${base64({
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
const good = () => cookie(project.privateKey);
const expired = () => cookie(project.privateKey, { left: -10 });
// Verified by asking Supabase for its user, not with the keys
const symmetric = () => cookie(project.privateKey, { alg: 'HS256' });

// Supabase Auth, faked: the calls that do not answer as they should.
type Answer = () => Response | Promise<Response>;
let failing: { keys?: Answer; token?: Answer; user?: Answer } = {};
const fails = (status: number, code?: string): Answer => () =>
  Response.json({ error_code: code, message: 'no' }, { status });
const unreachable: Answer = () => Promise.reject(new TypeError('fetch failed'));

async function ask(cookies: string, headers: Record<string, string> = {}) {
  current.testRequest = new NextRequest('https://moilolon.com/api/session', {
    headers: { cookie: cookies, origin: 'https://dashboard.moilolon.com', ...headers },
  });
  const response = await GET(current.testRequest);
  return { response, body: await response.json(), written: response.headers.getSetCookie() };
}

const realFetch = globalThis.fetch;
let asked = 0;
before(() => {
  globalThis.fetch = (async (input: string | URL | Request) => {
    asked += 1;
    const url = input instanceof Request ? input.url : String(input);
    if (url.includes('/auth/v1/token')) return failing.token!();
    if (url.endsWith('/auth/v1/user')) return failing.user!();
    assert.ok(url.endsWith('/auth/v1/.well-known/jwks.json'), url);
    const jwk = { ...project.publicKey.export({ format: 'jwk' }), kid, alg: 'ES256' };
    return failing.keys ? failing.keys() : Response.json({ keys: [jwk] });
  }) as typeof fetch;
});
beforeEach(() => {
  failing = {};
  asked = 0;
});
after(() => {
  globalThis.fetch = realFetch;
});

describe('GET /api/session', () => {
  it('says who holds a token the project signed', async () => {
    const { response, body, written } = await ask(good());
    assert.deepEqual(body, { user: { name: 'Owner', avatar: null, role: 'owner' } });
    assert.equal(written.length, 1);
    assert.match(written[0], /^moilolon-session=1; .*Max-Age=34560000/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('access-control-allow-origin'), 'https://dashboard.moilolon.com');
  });

  it('says nobody without a session cookie', async () => {
    const { body, written } = await ask('a=b');
    assert.deepEqual(body, { user: null });
    assert.deepEqual(written, []);
  });

  const nobody: [string, () => string, typeof failing][] = [
    ['with the marker alone', () => 'moilolon-session=1', {}],
    ['for a forged signature', () => cookie(forger.privateKey), {}],
    ['for an alg that is not the one of the key', () => cookie(project.privateKey, { alg: 'RS256' }), {}],
    ['for an alg that nobody knows', () => cookie(project.privateKey, { alg: 'none' }), {}],
    ['for a cookie that is no session', () => 'sb-fake-auth-token=junk; moilolon-session=1', {}],
    ['when the renewal is refused', expired, { token: fails(400, 'refresh_token_not_found') }],
    ['when the hook refuses the renewal', expired, { token: fails(403) }],
    ['when Supabase says the token is not good', symmetric, { user: fails(403, 'bad_jwt') }],
    ['when Supabase says the session is over', symmetric, { user: fails(403, 'session_not_found') }],
    ['when Supabase says the user is gone', symmetric, { user: fails(403, 'user_not_found') }],
  ];
  for (const [name, cookies, how] of nobody) {
    it(`says nobody and removes the marker ${name}`, async () => {
      failing = how;
      const { response, body, written } = await ask(cookies());
      assert.equal(response.status, 200);
      assert.deepEqual(body, { user: null });
      assert.equal(written.length, 1);
      assert.match(written[0], /^moilolon-session=; .*Max-Age=0/);
    });
  }

  const unknown: [string, () => string, typeof failing][] = [
    ['the renewal is unreachable', expired, { token: unreachable }],
    ['the renewal answers 429', expired, { token: fails(429, 'over_request_rate_limit') }],
    ['the renewal answers 503', expired, { token: fails(503) }],
    ['the keys are unreachable', good, { keys: unreachable }],
    ['the keys answer 429', good, { keys: fails(429) }],
    ['the keys answer 500', good, { keys: fails(500) }],
    ['the publishable key is refused', good, { keys: fails(401) }],
    ['the key is broken', good, { keys: () => Response.json({ keys: [{ kid, kty: 'EC' }] }) }],
    ['the user is unreachable', symmetric, { user: unreachable }],
    ['the user answers 500', symmetric, { user: fails(500) }],
  ];
  const isUnknown = ({ response, body, written }: Awaited<ReturnType<typeof ask>>) => {
    assert.equal(response.status, 503);
    assert.deepEqual(body, { error: 'unavailable' });
    assert.deepEqual(written, []);
    // The session cookies stay too: the package writes its removals through `cookies()`
    assert.match(current.testRequest.cookies.get('sb-fake-auth-token')!.value, /^base64-/);
    // Without these a site could not read the status
    assert.equal(response.headers.get('access-control-allow-origin'), 'https://dashboard.moilolon.com');
    assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
    assert.equal(response.headers.get('vary'), 'Origin');
    assert.equal(response.headers.get('cache-control'), 'no-store');
  };
  for (const [name, cookies, how] of unknown) {
    it(`answers 503 and changes no cookie when ${name}`, async () => {
      failing = how;
      isUnknown(await ask(cookies()));
    });
  }

  it('answers 503 without asking again when Supabase did not answer proxy.ts in time', async () => {
    const cookies = good();
    // The header is the package's own, so a change of its name fails here
    const forwarded = await updateSession(
      new NextRequest('https://moilolon.com/api/session', { headers: { cookie: cookies } }),
      { timeoutMs: 10, fetch: () => new Promise<Response>(() => {}) },
    );
    const prefix = 'x-middleware-request-';
    const headers = Object.fromEntries([...forwarded.headers]
      .filter(([name]) => name.startsWith(`${prefix}x-`))
      .map(([name, value]) => [name.slice(prefix.length), value]));
    isUnknown(await ask(cookies, headers));
    assert.equal(asked, 0);
  });

  // The last one: supabase-js keeps these keys in memory, and no later case could read others.
  it('answers 503 and changes no cookie when the keys are not a list', async () => {
    failing = { keys: () => Response.json({ keys: {} }) };
    isUnknown(await ask(good()));
    assert.equal(asked, 1);
  });
});
