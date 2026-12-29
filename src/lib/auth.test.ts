import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { authMatcher } from '@moilolon/auth';
import { NextRequest } from 'next/server.js';
import { GET as callback } from '../app/auth/callback/route.ts';
import { POST as signin } from '../app/auth/signin/route.ts';
import * as logout from '../app/logout/route.ts';
import { config } from '../proxy.ts';
import { clearMarker, seeOther, sessionMark, setMarker, startMarker } from './auth.ts';
import { UNKNOWN } from './read-session.ts';
import { sessionResponse } from './session-response.ts';

// Filler values: nothing here talks to a real project.
process.env.SUPABASE_URL = 'https://fake.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY = 'filler';
process.env.AUTH_COOKIE_DOMAIN = '.moilolon.com';
delete process.env.AUTH_LOGIN_URL;
delete process.env.AUTH_ALLOWED_HOSTS;

const SITE = 'https://moilolon.com';
const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const stored = (value: unknown) => `base64-${base64(value)}`;
const SESSION_ID = '11111111-2222-4333-8444-555555555555';
// printf 'moilolon-session:%s' "$SESSION_ID" | sha256sum | cut -c1-32
const MARK = 'fc938b26568be46e665a44c9fe8a1421';
const session = () => ({
  access_token: `${base64({ alg: 'HS256' })}.${base64({
    sub: 'u1',
    session_id: SESSION_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.c2ln`,
  refresh_token: 'refresh',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: 'u1' },
});

// Supabase Auth, faked: what was asked of it and what it answers.
let asked: string[] = [];
let answer: (url: string, init?: RequestInit) => Response;
const realFetch = globalThis.fetch;

beforeEach(() => {
  asked = [];
  answer = (url) => {
    if (url.includes('/token')) {
      return Response.json({ ...session(), provider_token: 'github-token' });
    }
    // How a token signed with a shared secret, as these are, is verified
    if (url.endsWith('/user')) return Response.json({ id: 'u1' });
    return new Response(null, { status: 204 });
  };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    asked.push(url);
    return answer(url, init);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function request(path: string, { cookies = {}, headers = {}, method = 'GET', form }: {
  cookies?: Record<string, string>;
  headers?: Record<string, string>;
  method?: string;
  form?: Record<string, string>;
} = {}) {
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join('; ');
  return new NextRequest(new URL(path, SITE), {
    method,
    headers: { host: 'moilolon.com', ...(cookie ? { cookie } : {}), ...headers },
    ...(form ? { body: new URLSearchParams(form) } : {}),
  });
}

const setCookies = (response: Response) => response.headers.getSetCookie();
const removed = (response: Response, name: string) =>
  setCookies(response).some((line) => line.startsWith(`${name}=;`) && /Max-Age=0|1970/i.test(line));

const signedIn = () => ({
  'sb-fake-auth-token': stored(session()),
  'moilolon-session': MARK,
});
const owner = {
  userId: 'u1',
  email: 'someone@example.com',
  role: 'owner',
  claims: {
    session_id: SESSION_ID,
    user_metadata: { full_name: '<b>Owner</b>', avatar_url: 'javascript:alert(1)' },
  },
};

// The PKCE verifiers a sign-in can leave behind; @moilolon/auth removes them.
const verifiers = [
  'sb-fake-auth-token-code-verifier',
  'sb-fake-auth-token-flow-0123456789abcdef-code-verifier',
  'sb-fake-auth-token-flows-code-verifier',
];

const linesOf = (response: Response, name: string) =>
  setCookies(response).filter((line) => line.replace(' =', '=').startsWith(`${name}=`));

/**
 * The exact lines with which @moilolon/auth, and home for its own, removes a cookie. With
 * AUTH_COOKIE_DOMAIN there are two, in this order: the one of the host alone, from before the
 * domain was set, and the one of the domain. To the browser they are different cookies. The
 * package writes a space after the name of the first, which browsers trim.
 */
function removalLines(name: string, scoped: boolean, { path = '/', httpOnly = true } = {}) {
  const line = (domain: string) =>
    `${name}=; Path=${path}; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; ${domain}Secure; ${httpOnly ? 'HttpOnly; ' : ''}SameSite=lax`;
  const own = name.startsWith('sb-') ? line('').replace('=', ' =') : line('');
  return scoped ? [own, line('Domain=.moilolon.com; ')] : [line('')];
}

const markerRemoval = (scoped: boolean) =>
  removalLines('moilolon-session', scoped, { httpOnly: false });
const nextRemoval = (scoped: boolean) =>
  removalLines('moilolon-next', scoped, { path: '/auth' });

const markerLine = (scoped: boolean) => `moilolon-session=${MARK}; Path=/; Max-Age=34560000; `
  + `${scoped ? 'Domain=.moilolon.com; ' : ''}Secure; SameSite=lax`;
// The date a written cookie expires on changes with the clock
const undated = (lines: string[]) => lines.map((line) =>
  (line.includes('Max-Age=0') ? line : line.replace(/Expires=[^;]+; /, '')));

/**
 * What a sign-out of @moilolon/auth leaves, for a visit still running: the id of the session, for
 * an hour, the least the package gives it. Whole, so that a token in it would fail.
 */
const signedOutLine = (scoped: boolean) =>
  `sb-fake-auth-token-signed-out=${SESSION_ID}; Path=/; Max-Age=3600; `
  + `${scoped ? 'Domain=.moilolon.com; ' : ''}Secure; HttpOnly; SameSite=lax`;

function verifiersGone(response: Response, scoped: boolean) {
  for (const name of verifiers) {
    assert.deepEqual(linesOf(response, name), removalLines(name, scoped));
  }
}

/**
 * What a browser keeps after the `Set-Cookie` lines, in order. A cookie is its name, domain and
 * path: the one of the host alone (no `Domain`) and the one of the domain are two.
 */
function afterLines(jar: Set<string>, lines: string[]) {
  const left = new Set(jar);
  for (const line of lines) {
    const [pair, ...attributes] = line.split('; ');
    const of = (key: string) =>
      attributes.find((each) => each.startsWith(`${key}=`))?.slice(key.length + 1);
    const cookie = [pair.split('=')[0].trim(), of('Domain') ?? 'host', of('Path')].join('|');
    if (of('Max-Age') === '0') left.delete(cookie);
    else left.add(cookie);
  }
  return [...left];
}

/** Runs a test with AUTH_COOKIE_DOMAIN, as in Production, and without it, as on a preview. */
function eachCookieDomain(name: string, run: (scoped: boolean) => Promise<void>) {
  for (const scoped of [true, false]) {
    it(`${name} (${scoped ? 'with' : 'without'} AUTH_COOKIE_DOMAIN)`, async () => {
      if (!scoped) delete process.env.AUTH_COOKIE_DOMAIN;
      try {
        await run(scoped);
      } finally {
        process.env.AUTH_COOKIE_DOMAIN = '.moilolon.com';
      }
    });
  }
}

describe('/api/session', () => {
  const ask = (origin?: string, found: typeof owner | null | typeof UNKNOWN = owner) =>
    sessionResponse(request('/api/session', { headers: origin ? { origin } : {} }), found);

  it('answers a listed origin with credentials, without cache', () => {
    for (const origin of [
      'https://moilolon.com',
      'https://dashboard.moilolon.com',
      'https://portfolio.moilolon.com',
    ]) {
      for (const found of [owner, null, UNKNOWN] as const) {
        const response = ask(origin, found);
        assert.equal(response.headers.get('access-control-allow-origin'), origin);
        assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('vary'), 'Origin');
      }
    }
  });

  it('gives a foreign origin no CORS header', () => {
    for (const origin of [
      'https://evil.com',
      'https://moilolon.com.evil.com',
      'https://evilmoilolon.com',
      'https://other.moilolon.com',
      'http://moilolon.com',
      'https://moilolon.com:444',
      'null',
    ]) {
      for (const found of [owner, UNKNOWN] as const) {
        const response = ask(origin, found);
        assert.equal(response.headers.get('access-control-allow-origin'), null, origin);
        assert.equal(response.headers.get('access-control-allow-credentials'), null, origin);
        assert.equal(response.headers.get('vary'), 'Origin');
      }
    }
  });

  it('gives no CORS header without an origin', () => {
    assert.equal(ask().headers.get('access-control-allow-origin'), null);
  });

  it('says the name, the avatar and the role, or nobody', async () => {
    assert.deepEqual(await ask().json(), {
      user: { name: '<b>Owner</b>', avatar: null, role: 'owner' },
    });
    assert.deepEqual(await ask(undefined, null).json(), { user: null });
  });

  eachCookieDomain('removes the marker when there is nobody, with session cookies or not', async (scoped) => {
    for (const cookies of [{ 'moilolon-session': '1' }, signedIn()]) {
      const gone = sessionResponse(request('/api/session', { cookies }), null);
      assert.equal(gone.status, 200);
      assert.deepEqual(setCookies(gone), markerRemoval(scoped));
    }
  });

  eachCookieDomain('answers 503 and changes no cookie when it could not find out', async () => {
    const response = sessionResponse(request('/api/session', { cookies: signedIn() }), UNKNOWN);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'unavailable' });
    assert.deepEqual(setCookies(response), []);
  });

  eachCookieDomain(
    'writes the marker when none came or it is not the one of the session, and removes none',
    async (scoped) => {
      const others = [{}, ...['', '1', 'a'.repeat(32)].map((value) => ({ 'moilolon-session': value }))];
      for (const cookies of others) {
        const good = sessionResponse(request('/api/session', { cookies }), owner);
        assert.deepEqual(undated(setCookies(good)), [markerLine(scoped)]);
      }
    },
  );

  // A late answer for the owner must not undo the marker of whoever signed in on another tab
  eachCookieDomain('writes no cookie when the marker that came is right', async () => {
    const good = sessionResponse(request('/api/session', { cookies: signedIn() }), owner);
    assert.equal(good.status, 200);
    assert.deepEqual(setCookies(good), []);
  });

  describe('with the right marker and a token issued', () => {
    const NOW = 1_800_000_000;
    const cases: [string, unknown, boolean][] = [
      ['now', NOW, true],
      ['30 seconds ago', NOW - 30, true],
      ['31 seconds ago', NOW - 31, false],
      ['30 seconds ahead, by a clock that is fast', NOW + 30, true],
      ['31 seconds ahead', NOW + 31, false],
      ['a year ahead', NOW + 365 * 24 * 60 * 60, false],
      ['at no time it says', undefined, false],
      ['at a time that is no number', String(NOW), false],
      ['at NaN', NaN, false],
    ];
    for (const [name, iat, written] of cases) {
      it(`${name}, ${written ? 'writes it again for its days to start over' : 'writes nothing'}`, () => {
        mock.timers.enable({ apis: ['Date'], now: NOW * 1000 });
        try {
          const found = { ...owner, claims: { ...owner.claims, iat } };
          const good = sessionResponse(request('/api/session', { cookies: signedIn() }), found);
          assert.deepEqual(undated(setCookies(good)), written ? [markerLine(true)] : []);
        } finally {
          mock.timers.reset();
        }
      });
    }
  });
});

describe('the marker', () => {
  it('is 128 bits of a hash of the session, and not its id', () => {
    assert.equal(sessionMark({ session_id: SESSION_ID }), MARK);
    assert.match(MARK, /^[0-9a-f]{32}$/);
    assert.notEqual(MARK, SESSION_ID.replaceAll('-', ''));
  });

  it('is of the session alone, whatever else the token says', () => {
    const others = { sub: 'u2', email: 'a@example.com', exp: 1, iat: 2, user_role: 'owner' };
    assert.equal(sessionMark({ ...others, session_id: SESSION_ID }), MARK);
  });

  it('is none without a session_id that can be read', () => {
    for (const claims of [undefined, {}, { sub: 'u1' }, { session_id: '' }, { session_id: 7 }]) {
      assert.equal(sessionMark(claims), null);
    }
  });

  it('has no removal after it when the response already holds it', () => {
    const written = seeOther('/');
    setMarker(written, MARK);
    startMarker(written, MARK);
    assert.deepEqual(undated(setCookies(written)), [markerLine(true)]);
    clearMarker(written);
    assert.deepEqual(setCookies(written), markerRemoval(true).slice(1));
  });
});

describe('/logout', () => {
  it('has no GET: Next.js answers 405 and nothing is closed', () => {
    assert.equal('GET' in logout, false);
    assert.equal('HEAD' in logout, false);
  });

  eachCookieDomain('clears the session and the marker on a POST, and goes back', async (scoped) => {
    const response = await logout.POST(request('/logout', {
      method: 'POST',
      cookies: signedIn(),
      headers: { origin: 'https://dashboard.moilolon.com' },
      form: { next: 'https://dashboard.moilolon.com/groceries' },
    }));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), 'https://dashboard.moilolon.com/groceries');
    assert.deepEqual(undated(setCookies(response)), [
      ...removalLines('sb-fake-auth-token', scoped),
      signedOutLine(scoped),
      ...markerRemoval(scoped),
      ...nextRemoval(scoped),
    ]);
    assert.deepEqual(
      asked.filter((url) => url.includes('/logout')),
      ['https://fake.supabase.co/auth/v1/logout?scope=local'],
    );
  });

  it('leaves only the id of the session in a browser that holds every cookie twice', async () => {
    // Of the host alone, from before AUTH_COOKIE_DOMAIN was set, and of the domain
    const held = {
      ...signedIn(),
      ...Object.fromEntries(verifiers.map((name) => [name, stored('verifier')])),
    };
    const once = Object.entries(held).map(([name, value]) => `${name}=${value}`);
    const response = await logout.POST(request('/logout', {
      method: 'POST',
      headers: { cookie: [...once, ...once].join('; ') },
    }));
    // The browser does not send moilolon-next here: its path is /auth
    const jar = new Set(['host', '.moilolon.com'].flatMap((domain) => [
      ...Object.keys(held).map((name) => `${name}|${domain}|/`),
      `moilolon-next|${domain}|/auth`,
    ]));
    assert.equal(jar.size, 12);
    assert.deepEqual(afterLines(jar, setCookies(response)), [
      'sb-fake-auth-token-signed-out|.moilolon.com|/',
    ]);
    const left = linesOf(response, 'sb-fake-auth-token-signed-out');
    assert.deepEqual(undated(left), [signedOutLine(true)]);
  });

  eachCookieDomain('removes the verifiers of a sign-in left halfway', async (scoped) => {
    // With a session and without one, and whether Supabase answers or not
    for (const cookies of [signedIn(), {}]) {
      for (const status of [204, 500]) {
        answer = () => new Response(null, { status });
        const response = await logout.POST(request('/logout', {
          method: 'POST',
          cookies: {
            ...cookies,
            ...Object.fromEntries(verifiers.map((name) => [name, stored('verifier')])),
          },
        }));
        verifiersGone(response, scoped);
      }
    }
  });

  // Every argument of every line written on the server while it signs out
  async function logged(status: number, body: unknown) {
    answer = () => (status === 204
      ? new Response(null, { status })
      : Response.json(body, { status }));
    const methods = (['debug', 'error', 'info', 'log', 'warn'] as const)
      .map((name) => mock.method(console, name, () => {}));
    try {
      const response = await logout.POST(
        request('/logout', { method: 'POST', cookies: signedIn() }),
      );
      assert.equal(response.status, 303);
      assert.ok(removed(response, 'sb-fake-auth-token'));
      assert.ok(removed(response, 'moilolon-session'));
      return methods.flatMap((method) => method.mock.calls.map((call) => call.arguments));
    } finally {
      for (const method of methods) method.mock.restore();
    }
  }

  it('logs the code and the status of a sign-out that failed, and nothing else of it', async () => {
    const message = `u1 someone@example.com ${SESSION_ID} refresh`;
    const body = { error_code: 'some_code', message, user: { id: 'u1' } };
    assert.deepEqual(await logged(403, body), [
      ['Sign-out failed', { code: 'some_code', status: 403 }],
    ]);
    // supabase-js gives no code with a 5xx
    assert.deepEqual(await logged(500, body), [
      ['Sign-out failed', { code: undefined, status: 500 }],
    ]);
  });

  it('logs the code of a failed sign-out only when it has the form of those of Supabase', async () => {
    const line = (code?: string) => [['Sign-out failed', { code, status: 403 }]];
    for (const code of ['bad_jwt', 'conflict']) {
      assert.deepEqual(await logged(403, { error_code: code }), line(code));
    }
    const { access_token } = session();
    for (const code of [access_token, 'k3vq8zt1mw5p', `bad_jwt ${access_token}`, 'bad_jwt\n']) {
      assert.deepEqual(await logged(403, { error_code: code }), line(), code);
    }
  });

  it('logs nothing when the sign-out goes well', async () => {
    assert.deepEqual(await logged(204, null), []);
  });

  it('refuses a POST from another web', async () => {
    const foreign: Record<string, string>[] = [
      { origin: 'https://evil.com' },
      { 'sec-fetch-site': 'cross-site' },
    ];
    for (const headers of foreign) {
      const response = await logout.POST(
        request('/logout', { method: 'POST', cookies: signedIn(), headers }),
      );
      assert.equal(response.status, 403);
      assert.deepEqual(setCookies(response), []);
    }
    assert.deepEqual(asked, []);
  });

  it('lets a page of the sites, and no other, read how it went', async () => {
    const ask = async (origin?: string) => {
      const headers: Record<string, string> = origin ? { origin } : {};
      const response = await logout.POST(
        request('/logout', { method: 'POST', cookies: signedIn(), headers }),
      );
      return ['origin', 'credentials']
        .map((name) => response.headers.get(`access-control-allow-${name}`));
    };
    for (const origin of ['https://moilolon.com', 'https://portfolio.moilolon.com']) {
      assert.deepEqual(await ask(origin), [origin, 'true']);
    }
    for (const origin of [undefined, 'null', 'https://evil.com', 'https://other.moilolon.com']) {
      assert.deepEqual(await ask(origin), [null, null], origin);
    }
  });

  it('does not send the visitor to a foreign next', async () => {
    const response = await logout.POST(
      request('/logout', { method: 'POST', form: { next: 'https://evil.com/' } }),
    );
    assert.equal(response.headers.get('location'), '/');
  });
});

describe('what /logout ends', () => {
  const HOUR = 60 * 60 * 1000;
  // The sessions at Supabase, by name, and whether each is still valid
  let sessions: Map<string, { user: string; valid: boolean }>;
  // The cookies of the browser with their values. One is its name, domain and path
  let jar: Map<string, string>;

  function open(name: string, user: string) {
    sessions.set(name, { user, valid: true });
    return tokensOf(name, user);
  }

  function tokensOf(name: string, user: string) {
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const claims = { sub: user, session_id: name, exp: expires };
    return {
      ...session(),
      access_token: `${base64({ alg: 'HS256' })}.${base64(claims)}.c2ln`,
      refresh_token: `refresh-${name}`,
      expires_at: expires,
      user: { id: user },
    };
  }

  // A browser sends no path nor domain, and home gets what the others wrote for the domain
  async function visit(
    route: (request: NextRequest) => Promise<Response>,
    path: string,
    method: string,
  ) {
    const cookie = [...jar].map(([key, value]) => `${key.split('|')[0]}=${value}`).join('; ');
    const response = await route(request(path, { method, headers: { cookie } }));
    for (const line of setCookies(response)) {
      const [key] = afterLines(new Set(), [line.replace('Max-Age=0', 'Max-Age=1')]);
      if (line.includes('Max-Age=0')) jar.delete(key);
      else jar.set(key, line.split(';')[0].split('=').slice(1).join('='));
    }
  }

  async function signIn(name: string, user: string) {
    const opened = open(name, user);
    const usual = answer;
    answer = (url, init) => (url.includes('grant_type=pkce') ? Response.json(opened) : usual(url, init));
    jar.set('sb-fake-auth-token-code-verifier|host|/', stored('verifier'));
    await visit(callback, '/auth/callback?code=abc', 'GET');
    answer = usual;
  }

  beforeEach(() => {
    sessions = new Map();
    jar = new Map();
    const refuse = (status: number, code: string) =>
      Response.json({ error_code: code, message: 'no' }, { status });
    answer = (url, init) => {
      if (url.includes('/token')) {
        const { refresh_token } = JSON.parse(String(init?.body));
        const name = refresh_token.replace('refresh-', '');
        const found = sessions.get(name);
        if (!found?.valid) return refuse(400, 'refresh_token_not_found');
        return Response.json(tokensOf(name, found.user));
      }
      const token = new Headers(init?.headers).get('authorization')!.split('.')[1];
      const claims = JSON.parse(Buffer.from(token, 'base64url').toString());
      if (claims.exp * 1000 < Date.now()) return refuse(403, 'bad_jwt');
      const found = sessions.get(claims.session_id);
      if (!found?.valid) return refuse(403, 'session_not_found');
      if (url.endsWith('/user')) return Response.json({ id: found.user });
      const isGlobal = new URL(url).searchParams.get('scope') !== 'local';
      for (const one of sessions.values()) {
        if (one === found || (isGlobal && one.user === found.user)) one.valid = false;
      }
      return new Response(null, { status: 204 });
    };
  });

  const cases: [string, [string, string][], number][] = [
    ['the one session of this browser', [['new', 'ana']], 0],
    ['an older one of the same person too', [['old', 'ana'], ['new', 'ana']], 0],
    ['those of two people', [['old', 'eva'], ['new', 'ana']], 0],
    ['one whose token ran out', [['new', 'ana']], 2 * HOUR],
    ['an older one and the last, both run out', [['old', 'ana'], ['new', 'ana']], 2 * HOUR],
  ];
  for (const [name, signIns, later] of cases) {
    // The one of the other device stands too for a cookie of another host alone, which home is not
    // sent either: its session stays valid (CLAUDE.md, *Login*)
    eachCookieDomain(`${name}, and not the one of another device`, async (scoped) => {
      open('elsewhere', 'ana');
      for (const [id, user] of signIns) await signIn(id, user);
      const held = [...jar.values()].join();
      // Kept whole, or the tokens would be base64
      if (signIns.length > 1) assert.ok(held.includes('.refresh-old'), 'a kept copy');
      mock.timers.enable({ apis: ['Date'], now: Date.now() + later });
      try {
        await visit(logout.POST, '/logout', 'POST');
      } finally {
        mock.timers.reset();
      }
      const valid = [...sessions].filter(([, one]) => one.valid).map(([id]) => id);
      assert.deepEqual(valid, ['elsewhere']);
      const domain = scoped ? '.moilolon.com' : 'host';
      assert.deepEqual([...jar.keys()], [`sb-fake-auth-token-signed-out|${domain}|/`]);
      const ids = [...jar.values()][0].split('.').sort();
      assert.deepEqual(ids, signIns.map(([id]) => id).sort());
    });
  }
});

describe('/auth/signin', () => {
  it('refuses a POST from another web', async () => {
    const foreign: Record<string, string>[] = [
      { origin: 'https://evil.com' },
      { 'sec-fetch-site': 'cross-site' },
    ];
    for (const headers of foreign) {
      const response = await signin(request('/auth/signin', { method: 'POST', headers }));
      assert.equal(response.status, 403);
      assert.deepEqual(setCookies(response), []);
    }
    assert.deepEqual(asked, []);
  });

  it('goes to GitHub through Supabase with PKCE and the one return URL', async () => {
    const response = await signin(request('/auth/signin', {
      method: 'POST',
      form: { next: 'https://dashboard.moilolon.com/messages' },
    }));
    const location = new URL(response.headers.get('location')!);
    assert.equal(location.origin + location.pathname, 'https://fake.supabase.co/auth/v1/authorize');
    assert.equal(location.searchParams.get('provider'), 'github');
    assert.equal(location.searchParams.get('redirect_to'), 'https://moilolon.com/auth/callback');
    assert.ok(location.searchParams.get('code_challenge'));
    const cookies = setCookies(response).join('\n');
    assert.match(cookies, /sb-fake-auth-token-code-verifier=base64-/);
    assert.match(cookies, /moilolon-next=https%3A%2F%2Fdashboard\.moilolon\.com%2Fmessages/);
    assert.equal(linesOf(response, 'moilolon-next').length, 1);
  });

  eachCookieDomain('forgets the next of an earlier sign-in when there is none', async (scoped) => {
    const response = await signin(request('/auth/signin', { method: 'POST' }));
    assert.deepEqual(linesOf(response, 'moilolon-next'), nextRemoval(scoped));
  });
});

describe('/auth/callback', () => {
  const back = (next: string, query = 'code=abc') => callback(request(`/auth/callback?${query}`, {
    cookies: { 'sb-fake-auth-token-code-verifier': stored('verifier'), 'moilolon-next': next },
  }));

  it('opens the session and returns to a listed next', async () => {
    const response = await back('https://dashboard.moilolon.com/messages');
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), 'https://dashboard.moilolon.com/messages');
    const cookies = setCookies(response);
    const token = cookies.find((line) => line.startsWith('sb-fake-auth-token=base64-'))!;
    assert.match(token, /HttpOnly/i);
    assert.doesNotMatch(Buffer.from(token.split(/[=;]/)[1].slice(7), 'base64url').toString(), /github-token/);
    const marker = cookies.find((line) => line.startsWith(`moilolon-session=${MARK};`))!;
    assert.doesNotMatch(marker, /HttpOnly/i);
    assert.match(marker, /Secure/i);
    assert.match(marker, /Domain=\.moilolon\.com/);
  });

  it('returns to the home page instead of a next that is not listed', async () => {
    for (const next of [
      'https://evil.com/',
      '//evil.com',
      '/\\evil.com',
      'https://moilolon.com.evil.com/',
      'https://evil-moilolon.com/',
      'https://moilolon.com@evil.com/',
      'javascript:alert(1)',
      '',
    ]) {
      const response = await back(next);
      assert.equal(response.headers.get('location'), '/', next);
    }
  });

  const noSession = (response: Response) => assert.ok(!setCookies(response)
    .some((line) => /^(moilolon-session=[^;]|sb-fake-auth-token=base64-)/.test(line)));

  it('sends an account that is not on the list to /no-access', async () => {
    const response = await back('/', 'error=access_denied&error_code=hook&error_description=This+account+is+not+on+the+list.');
    assert.equal(response.headers.get('location'), '/no-access');
    noSession(response);
  });

  it('does the same when the token hook refuses the exchange', async () => {
    answer = () => Response.json(
      { code: 403, msg: 'This account is not on the list.' },
      { status: 403 },
    );
    const response = await back('/');
    assert.equal(response.headers.get('location'), '/no-access');
    noSession(response);
  });

  it('sends any other error to /login, without a word of the URL', async () => {
    const script = encodeURIComponent('<script>alert(1)</script>');
    const cases = [
      ['error=access_denied&error_description=The+user+denied', '/login?error=cancelled'],
      ['error=access_denied&error_code=provider_disabled', '/login?error=failed'],
      [`error=server_error&error_code=x&error_description=${script}`, '/login?error=failed'],
      ['', '/login?error=failed'],
    ];
    for (const [query, location] of cases) {
      const response = await back('', query);
      assert.equal(response.headers.get('location'), location, query);
      noSession(response);
    }
  });

  it('keeps the next in /login when the URL brings the error', async () => {
    const response = await back('https://dashboard.moilolon.com/messages', 'error=access_denied');
    assert.equal(
      response.headers.get('location'),
      '/login?error=cancelled&next=https%3A%2F%2Fdashboard.moilolon.com%2Fmessages',
    );
  });

  it('is a failed sign-in, with its next, when the exchange throws', async () => {
    // A 200 with no object in it: supabase-js throws instead of returning an error
    answer = () => Response.json(null);
    const response = await back('/x');
    assert.equal(response.headers.get('location'), '/login?error=failed&next=%2Fx');
    noSession(response);
  });

  eachCookieDomain('removes the verifiers however the sign-in ends, never the session', async (scoped) => {
    const end = (query: string) => callback(request(`/auth/callback?${query}`, {
      cookies: {
        ...Object.fromEntries(verifiers.map((name) => [name, stored('verifier')])),
        'sb-fake-auth-token': stored(session()),
      },
    }));
    const success = await end('code=abc');
    verifiersGone(success, scoped);
    assert.ok(!removed(success, 'sb-fake-auth-token'));
    // One marker is left, also in a browser with an old one of the host alone
    assert.deepEqual(undated(linesOf(success, 'moilolon-session')), [
      ...(scoped ? markerRemoval(true).slice(0, 1) : []),
      markerLine(scoped),
    ]);
    const jar = afterLines(new Set(['moilolon-session|host|/']), setCookies(success));
    assert.deepEqual(jar.filter((cookie) => cookie.startsWith('moilolon-session')), [
      `moilolon-session|${scoped ? '.moilolon.com' : 'host'}|/`,
    ]);
    assert.deepEqual(linesOf(success, 'moilolon-next'), nextRemoval(scoped));

    answer = () => Response.json({ code: 400, msg: 'bad code' }, { status: 400 });
    for (const query of ['code=abc', 'error=access_denied', '']) {
      const response = await end(query);
      verifiersGone(response, scoped);
      assert.ok(!removed(response, 'sb-fake-auth-token'), query);
      assert.deepEqual(linesOf(response, 'moilolon-next'), nextRemoval(scoped));
    }
  });

  it('keeps next for the retry after a failed exchange', async () => {
    answer = () => Response.json({ code: 400, msg: 'bad code' }, { status: 400 });
    const response = await back('https://dashboard.moilolon.com/');
    assert.equal(response.headers.get('location'), '/login?error=failed&next=https%3A%2F%2Fdashboard.moilolon.com%2F');
    noSession(response);
  });
});

describe('proxy.ts', () => {
  it('runs on the login routes and /api/session alone', () => {
    assert.deepEqual(config.matcher, authMatcher([]));
  });
});
