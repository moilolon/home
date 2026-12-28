// The /api/session route itself, with the session read from a token whose signature is checked.
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { after, before, beforeEach, describe, it } from 'node:test';
import { NextRequest } from 'next/server.js';
import ts from 'typescript';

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
const { getSession, updateSession } = await import('@moilolon/auth');
const { GET } = await import('../app/api/session/route.ts');
const { GET: callback } = await import('../app/auth/callback/route.ts');

const pair = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });
const project = pair();
const forger = pair();
const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

// The keys are kept in memory by their id: a new one for each cookie, so that each case asks.
let kid = '';
let kids = 0;

const ID = '11111111-2222-4333-8444-555555555555';
const OTHER_ID = '99999999-2222-4333-8444-555555555555';
interface TokenOptions {
  left?: number;
  alg?: string;
  id?: string | null;
  age?: number;
  sub?: string;
  /** Written over the others; one that is `undefined` is not in the token. */
  claims?: Record<string, unknown>;
}

// A session whose access token is signed with the given key, under the project's key id.
function sessionOf(
  key: KeyObject,
  { left = 3600, alg = 'ES256', id = ID, age = 600, sub = 'u1', claims = {} }: TokenOptions = {},
) {
  kid = `k${++kids}`;
  const expires = Math.floor(Date.now() / 1000) + left;
  const signed = `${base64({ alg, kid })}.${base64({
    sub,
    exp: expires,
    iat: Math.floor(Date.now() / 1000) - age,
    user_role: 'owner',
    user_metadata: { full_name: 'Owner' },
    ...(id === null ? {} : { session_id: id }),
    ...claims,
  })}`;
  const signature = sign('sha256', Buffer.from(signed), { key, dsaEncoding: 'ieee-p1363' });
  return {
    access_token: `${signed}.${signature.toString('base64url')}`,
    refresh_token: 'refresh',
    token_type: 'bearer',
    expires_in: left,
    expires_at: expires,
    user: { id: sub },
  };
}
const sessionCookie = (session: unknown) => `sb-fake-auth-token=base64-${base64(session)}`;
// The marker is the one home wrote before it had a value per session
const cookie = (key: KeyObject, options?: TokenOptions) =>
  `${sessionCookie(sessionOf(key, options))}; moilolon-session=1`;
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

// The value of the marker a response writes, or `undefined` when it writes none.
const markIn = (lines: string[]) => lines
  .filter((line) => line.startsWith('moilolon-session='))
  .map((line) => line.split(/[=;]/)[1])
  .at(-1);

// A sign-in that Supabase answers with this session, in a browser with the marker of another.
async function signIn(session: ReturnType<typeof sessionOf>) {
  failing.token = () => Response.json(session);
  const response = await callback(new NextRequest('https://moilolon.com/auth/callback?code=abc', {
    headers: {
      cookie: `sb-fake-auth-token-code-verifier=base64-${base64('verifier')}; moilolon-session=old`,
    },
  }));
  const lines = response.headers.getSetCookie();
  assert.equal(response.headers.get('location'), '/');
  assert.ok(lines.some((line) => line.startsWith('sb-fake-auth-token=base64-')), 'a session');
  return { session, mark: markIn(lines) };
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

const MARK = /^[0-9a-f]{32}$/;
const key = project.privateKey;

describe('the mark of the session', () => {
  it('is the same from the sign-in and from /api/session, also after a renewal', async () => {
    const { session, mark } = await signIn(sessionOf(key));
    assert.match(mark!, MARK);
    assert.equal(markIn((await ask(sessionCookie(session))).written), mark);

    const old = sessionOf(key, { left: -10 });
    const renewed = sessionOf(key, { left: 7200 });
    assert.notEqual(renewed.access_token, session.access_token);
    let renewals = 0;
    failing.token = () => {
      renewals += 1;
      return Response.json(renewed);
    };
    assert.equal(markIn((await ask(sessionCookie(old))).written), mark);
    assert.equal(renewals, 1);
  });

  it('is written again after a renewal, by proxy.ts or here, and otherwise not', async () => {
    const { session, mark } = await signIn(sessionOf(key));
    const marker = `moilolon-session=${mark}`;
    assert.deepEqual((await ask(`${sessionCookie(session)}; ${marker}`)).written, []);

    const old = `${sessionCookie(sessionOf(key, { left: -10, age: 3610 }))}; ${marker}`;
    const renewed = sessionOf(key, { age: 0 });
    failing.token = () => Response.json(renewed);
    assert.equal(markIn((await ask(old)).written), mark);

    // As in production: proxy.ts renews, and the route is given the new token
    const forwarded = await updateSession(
      new NextRequest('https://moilolon.com/api/session', { headers: { cookie: old } }),
    );
    assert.ok(forwarded.cookies.has('sb-fake-auth-token'), 'renewed by proxy.ts');
    failing.token = () => assert.fail('renewed twice');
    const { written } = await ask(forwarded.headers.get('x-middleware-request-cookie')!);
    assert.equal(markIn(written), mark);
  });

  it('is another for another session of the same person', async () => {
    const first = await signIn(sessionOf(key));
    const second = await signIn(sessionOf(key, { id: OTHER_ID }));
    assert.match(second.mark!, MARK);
    assert.notEqual(second.mark, first.mark);
    assert.equal(markIn((await ask(sessionCookie(second.session))).written), second.mark);
  });

  it('holds nothing of the token, the session or the person', async () => {
    const { session, mark } = await signIn(sessionOf(key));
    const parts = session.access_token.split('.');
    for (const secret of [ID, ID.replaceAll('-', ''), 'u1', 'refresh', ...parts]) {
      assert.ok(!mark!.includes(secret) && !secret.includes(mark!), secret);
    }
  });

  // The session is open, and the marker of the one before must not pass for its own
  const unread: [string, () => ReturnType<typeof sessionOf>, typeof failing][] = [
    ['the keys are unreachable', () => sessionOf(key), { keys: unreachable }],
    ['the keys answer 429', () => sessionOf(key), { keys: fails(429) }],
    ['the keys answer 500', () => sessionOf(key), { keys: fails(500) }],
    ['the key is broken', () => sessionOf(key), { keys: () => Response.json({ keys: [{ kid, kty: 'EC' }] }) }],
    ['the token is signed by another', () => sessionOf(forger.privateKey), {}],
    ['the token has no session_id', () => sessionOf(key, { id: null }), {}],
  ];
  for (const [name, session, how] of unread) {
    it(`is a random one after a sign-in when ${name}`, async () => {
      const { mark: real } = await signIn(sessionOf(key));
      const marks = [];
      for (let time = 0; time < 2; time += 1) {
        failing = { ...how };
        marks.push((await signIn(session())).mark!);
      }
      for (const mark of marks) {
        assert.match(mark, MARK);
        assert.notEqual(mark, real);
      }
      assert.notEqual(marks[0], marks[1]);
    });
  }

  it('is corrected by /api/session after a sign-in that could not read it', async () => {
    const { mark: real } = await signIn(sessionOf(key));
    failing = { keys: unreachable };
    const { session, mark } = await signIn(sessionOf(key));
    failing = {};
    const { written } = await ask(`${sessionCookie(session)}; moilolon-session=${mark}`);
    assert.equal(markIn(written), real);
  });

  it('stays as it came to /api/session without a session_id, and is random if none came', async () => {
    const session = sessionCookie(sessionOf(key, { id: null }));
    const { body, written } = await ask(`${session}; moilolon-session=${'a'.repeat(32)}`);
    assert.equal(body.user.name, 'Owner');
    assert.deepEqual(written, []);
    const marks = [
      markIn((await ask(session)).written)!,
      markIn((await ask(`${session}; moilolon-session=`)).written)!,
    ];
    for (const mark of marks) assert.match(mark, MARK);
    assert.notEqual(marks[0], marks[1]);
  });
});

// home tells the other sites the role and decides nothing by it, so a new one needs no change here.
describe('the role in /api/session', () => {
  const roleOf = async (user_role: unknown) => {
    const { response, body } = await ask(cookie(key, { claims: { user_role } }));
    assert.equal(response.status, 200);
    // home reads the token by itself (read-session.ts), and has to say what the package says
    assert.equal(body.user.role, (await getSession())!.role);
    return body;
  };

  const roles: [string, string][] = [
    ['owner', 'owner'],
    ['one that home does not know', 'family'],
    ['one in upper case', 'FAMILY'],
    ['one with a hyphen', 'close-family'],
    ['one with a space inside', 'close family'],
    ['one with spaces around', ' family '],
    ['one with an accent', 'mamá'],
  ];
  for (const [name, role] of roles) {
    it(`is that of the token, as it comes: ${name}`, async () => {
      assert.deepEqual(await roleOf(role), { user: { name: 'Owner', avatar: null, role } });
    });
  }

  // There is a session all the same: the visitor is somebody, with no role
  const none: [string, unknown][] = [
    ['has none', undefined],
    ['has a null one', null],
    ['has an empty one', ''],
    ['has a number', 1],
    ['has a boolean', true],
    ['has a list', ['owner']],
    ['has an object', { name: 'owner' }],
  ];
  for (const [name, role] of none) {
    it(`is null when the token ${name}`, async () => {
      assert.deepEqual(await roleOf(role), { user: { name: 'Owner', avatar: null, role: null } });
    });
  }
});

describe('the code of home', () => {
  const root = new URL('../../', import.meta.url);
  const read = (file: string) => readFileSync(new URL(file, root), 'utf8');
  const list = (folder: string) => readdirSync(new URL(folder, root), { recursive: true })
    .map((file) => `${folder}${String(file).replaceAll('\\', '/')}`);

  // The roles there are: those the migrations add
  const roles = list('supabase/migrations/').flatMap((file) =>
    [...read(file).matchAll(/^INSERT INTO public\.roles \(name\) VALUES ([^;]+);/gim)]
      .flatMap(([, values]) => [...values.matchAll(/'([a-z]+)'/g)].map(([, name]) => name)));

  // Where a source names a role: in a text that is only that, in a regular expression, or as the key
  // of an object. A comment, or a variable of that name, is no comparison.
  function rolesIn(file: string, source: string) {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const found: string[] = [];
    const visit = (node: ts.Node) => {
      const isKey = ts.isIdentifier(node)
        && (ts.isPropertyAssignment(node.parent) || ts.isPropertyAccessExpression(node.parent))
        && node.parent.name === node;
      const words = ts.isStringLiteralLike(node) || isKey
        ? [node.text.trim().toLowerCase()]
        : ts.isRegularExpressionLiteral(node) ? node.text.toLowerCase().split(/[^a-z]+/) : [];
      if (words.some((word) => roles.includes(word))) {
        const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
        found.push(`${file}:${line + 1} ${node.getText(tree)}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
    return found;
  }

  it('names no role in what runs, in src/ and public/', () => {
    const files = [...list('src/'), ...list('public/')]
      .filter((file) => /\.[cm]?[jt]sx?$/.test(file) && !/\.test\.[cm]?[jt]sx?$/.test(file));
    // Nothing would be found either in files that are not read
    for (const file of ['src/lib/read-session.ts', 'src/lib/session-response.ts', 'src/app/page.tsx', 'public/nav.js']) {
      assert.ok(files.includes(file), file);
    }
    assert.deepEqual(files.flatMap((file) => rolesIn(file, read(file))), []);
  });

  it('would be caught naming one, however it is written', () => {
    assert.ok(roles.includes('owner'), 'the roles of the migrations are not read');
    const named = [
      'role === "owner"',
      '`owner`',
      '["admin", \'Owner\']',
      '/^(owner|admin)$/',
      'rank.owner',
      '({ owner: 1 })',
    ];
    for (const source of named) assert.equal(rolesIn('a.ts', source).length, 1, source);
    assert.equal(rolesIn('a.tsx', '<Panel role="owner" />').length, 1);
    for (const source of ['// "owner"', 'owner.focus()', '"the owner of it"', 'role === other']) {
      assert.deepEqual(rolesIn('a.ts', source), [], source);
    }
  });
});

describe('GET /api/session', () => {
  it('says who holds a token the project signed', async () => {
    const { response, body, written } = await ask(good());
    assert.deepEqual(body, { user: { name: 'Owner', avatar: null, role: 'owner' } });
    assert.equal(written.length, 1);
    assert.match(written[0], /^moilolon-session=[0-9a-f]{32}; .*Max-Age=34560000/);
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
    ...[
      'refresh_token_already_used',
      'refresh_token_not_found',
      'session_expired',
      'session_not_found',
      'user_not_found',
    ].map((code): [string, () => string, typeof failing] =>
      [`when the renewal says ${code}`, expired, { token: fails(400, code) }]),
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
    ['the hook refuses the renewal', expired, { token: fails(403) }],
    ['the user is banned', expired, { token: fails(400, 'user_banned') }],
    ['the keys are unreachable', good, { keys: unreachable }],
    ['the keys answer 429', good, { keys: fails(429) }],
    ['the keys answer 500', good, { keys: fails(500) }],
    ['the publishable key is refused', good, { keys: fails(401) }],
    ['the key is broken', good, { keys: () => Response.json({ keys: [{ kid, kty: 'EC' }] }) }],
    ['the user is unreachable', symmetric, { user: unreachable }],
    ['the user answers 500', symmetric, { user: fails(500) }],
  ];
  const isUnknown = (
    { response, body, written }: Awaited<ReturnType<typeof ask>>,
    [name, value] = ['sb-fake-auth-token', /^base64-/] as [string, RegExp],
  ) => {
    assert.equal(response.status, 503);
    assert.deepEqual(body, { error: 'unavailable' });
    assert.deepEqual(written, []);
    // The session cookies stay too: the package writes its removals through `cookies()`
    assert.match(current.testRequest.cookies.get(name)!.value, value);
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

  // The package keeps a copy of a session in a cookie of its own, and reads it when the last sign-in
  // is of that session. That needs the cookies of the domain.
  describe('with a kept copy', () => {
    const KEPT = 'sb-fake-auth-token-kept-0123456789abcdef';
    const kept = (id: string, sub = 'u1') => {
      const { access_token } = sessionOf(key, { left: -10, id, sub });
      return `${KEPT}=${access_token}.refresh-of-${sub}`;
    };
    before(() => {
      process.env.AUTH_COOKIE_DOMAIN = '.moilolon.com';
    });
    after(() => {
      delete process.env.AUTH_COOKIE_DOMAIN;
    });

    const alone = () => `${kept(ID)}; sb-fake-auth-token-signed-in=${ID}; moilolon-session=1`;

    it('reads the session of the copy when there is no other', async () => {
      const cookies = alone();
      failing.token = () => Response.json(sessionOf(key));
      assert.equal((await ask(cookies)).body.user.name, 'Owner');
    });

    const refusals: [string, Answer][] = [
      ['answers 429', fails(429, 'over_request_rate_limit')],
      ['answers 503', fails(503)],
      ['is refused by the hook', fails(403)],
    ];
    for (const [name, token] of refusals) {
      it(`answers 503 and changes no cookie when it is all there is and its renewal ${name}`, async () => {
        failing = { token };
        isUnknown(await ask(alone()), [KEPT, /\.refresh-of-u1$/]);
      });
    }

    it('says nobody and removes the marker when the session is over and the copy is of another person', async () => {
      failing = { token: fails(400, 'refresh_token_not_found') };
      const { response, body, written } = await ask(`${expired()}; ${kept(OTHER_ID, 'u2')}`);
      assert.equal(response.status, 200);
      assert.deepEqual(body, { user: null });
      assert.equal(markIn(written), '');
      // The package may write it again under the name it gives it
      assert.ok(current.testRequest.cookies.getAll()
        .some(({ name, value }) => name.includes('-kept-') && value.endsWith('.refresh-of-u2')));
    });
  });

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
