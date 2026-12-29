import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { sites } from './sites.ts';

const source = readFileSync(new URL('../../public/nav.js', import.meta.url), 'utf8');

type Listener = (event: unknown) => void;
type Custom = Element & { connectedCallback(): void; disconnectedCallback(): void };

// Just enough of the DOM for nav.js. Custom elements connect when appended and disconnect when
// removed.
class Element {
  tag = '';
  children: Element[] = [];
  parent: Element | null = null;
  attributes: Record<string, string> = {};
  listeners: Record<string, Listener[]> = {};
  textContent = '';
  className = '';
  title = '';
  alt = '';
  src = '';
  href = '';
  type = '';
  name = '';
  value = '';
  action = '';
  method = '';
  hidden = false;
  focused = false;
  clientWidth = 1024;
  style: Record<string, string> = {};
  box: Partial<Record<'left' | 'right' | 'top' | 'bottom' | 'height', number>> = {};
  shadowRoot: Element | null = null;
  host: Element | null = null;

  append(...nodes: Element[]) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
      (node as Partial<Custom>).connectedCallback?.();
    }
  }

  remove() {
    this.parent!.children = this.parent!.children.filter((child) => child !== this);
    this.parent = null;
    (this as Partial<Custom>).disconnectedCallback?.();
  }

  replaceChildren(...nodes: Element[]) {
    this.children = [];
    this.append(...nodes);
  }

  replaceWith(node: Element) {
    const siblings = this.parent!.children;
    node.parent = this.parent;
    siblings[siblings.indexOf(this)] = node;
  }

  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  getAttribute(name: string) { return this.attributes[name] ?? null; }
  removeAttribute(name: string) { delete this.attributes[name]; }
  hasAttribute(name: string) { return name in this.attributes; }
  addEventListener(type: string, listener: Listener) { (this.listeners[type] ??= []).push(listener); }
  removeEventListener(type: string, listener: Listener) {
    this.listeners[type] = (this.listeners[type] ?? []).filter((other) => other !== listener);
  }

  focus() { this.focused = true; }
  getBoundingClientRect() { return { left: 0, right: 0, top: 0, bottom: 0, height: 0, ...this.box }; }

  emit(type: string, event: Record<string, unknown> = {}) {
    for (const listener of this.listeners[type] ?? []) {
      listener({ stopPropagation() {}, composedPath: () => [this], ...event });
    }
  }

  attachShadow() {
    const root = new Element();
    root.host = this;
    this.shadowRoot = root;
    return root;
  }

  querySelector(selector: string) {
    return this.all().find((node) => selector === node.tag || selector === `.${node.className}`);
  }

  // From this element up, out of the shadow trees, as an event goes.
  path(): Element[] {
    return [this, ...((this.parent ?? this.host)?.path() ?? [])];
  }

  // Every element below, shadow trees included.
  all(): Element[] {
    const below = [...this.children, ...(this.shadowRoot ? [this.shadowRoot] : [])];
    return below.flatMap((child) => [child, ...child.all()]);
  }
}

// What a browser gives for the redirect of a sign-out that went well, which it does not follow
const signedOut = { type: 'opaqueredirect', ok: false, status: 0 } as Response;

// Runs public/nav.js against a fake page of dashboard. `session` and `logout` are what home answers;
// one that throws is a request that failed.
async function load({
  cookie = '',
  user = null,
  lang = 'en',
  bare = false,
  current = 'dashboard',
  session = () => Response.json({ user }),
  logout = () => signedOut,
}: {
  cookie?: string;
  session?: () => Response | Promise<Response>;
  logout?: () => Response | Promise<Response>;
  user?: { name: string; avatar: string | null } | null;
  lang?: string;
  bare?: boolean;
  current?: string;
} = {}) {
  const requests: [string, RequestInit][] = [];
  const types: Record<string, new () => Element> = {};
  const body = new Element();
  const window = new Element();
  let changed = () => {};
  let observers = 0;
  let reloads = 0;

  const page = Object.assign(new Element(), {
    cookie,
    visibilityState: 'visible',
    documentElement: { lang, clientWidth: 320, clientHeight: 600 },
    createElement(tag: string) {
      const element = types[tag] ? new types[tag]() : new Element();
      element.tag = tag;
      return element;
    },
    createElementNS(_: string, tag: string) {
      return Object.assign(new Element(), { tag });
    },
  });
  // Elements already in the page connect when their type is defined.
  const registry = {
    get: (tag: string) => types[tag],
    define(tag: string, type: new () => Element) {
      types[tag] = type;
      // A page with a switcher and, unless `bare`, its own account button
      if (tag === 'moilolon-nav' || (!bare && tag === 'moilolon-account')) add(tag);
    },
  };
  const add = (tag: string) => {
    const element = page.createElement(tag);
    if (tag === 'moilolon-nav') element.setAttribute('current', current);
    body.append(element);
    return element;
  };
  class Observer {
    constructor(callback: () => void) {
      changed = callback;
      observers += 1;
    }

    observe() {}
  }
  const location = Object.assign(new URL('https://dashboard.moilolon.com/groceries?x=1'), {
    reload() { reloads += 1; },
  });
  const fetch = async (url: string, options: RequestInit) => {
    requests.push([url, options]);
    return url.endsWith('/logout') ? logout() : session();
  };
  new Function(
    'HTMLElement',
    'customElements',
    'document',
    'location',
    'fetch',
    'MutationObserver',
    'window',
    source,
  )(Element, registry, page, location, fetch, Observer, window);

  // An event as a browser sends it: from the element up to the page, unless something stops it.
  // Whether it got there.
  const send = (from: Element, type: string, event: Record<string, unknown> = {}) => {
    const path = from.path();
    if (path.at(-1) === body) path.push(page);
    let stopped = false;
    const stopPropagation = () => {
      stopped = true;
    };
    for (const node of path) {
      node.emit(type, { composedPath: () => path, stopPropagation, ...event });
      if (stopped) return false;
    }
    return path.at(-1) === page;
  };

  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
  await settle();
  const controls = () => body.all().filter((element) => element.className === 'control');
  return {
    requests,
    page,
    location,
    window,
    body,
    add,
    send,
    settle,
    controls,
    observers: () => observers,
    reloads: () => reloads,
    find: (tag: string) => body.all().filter((element) => element.tag === tag),
    speak(next: string) {
      page.documentElement.lang = next;
      changed();
    },
  };
}

const signIn = 'https://moilolon.com/login?next=https%3A%2F%2Fdashboard.moilolon.com%2Fgroceries%3Fx%3D1';
const signedIn = 'a=b; moilolon-session=0123456789abcdef0123456789abcdef';
const owner = { name: '<img src=x>', avatar: 'https://avatars.githubusercontent.com/u/1' };

describe('nav.js account button', () => {
  it('without the cookie asks nothing, and is a link to sign in with a name and a tooltip', async () => {
    for (const cookie of ['', 'moilolon-lang=es', 'xmoilolon-session=1']) {
      const page = await load({ cookie });
      assert.deepEqual(page.requests, [], cookie);
      const [link, ...others] = page.controls();
      assert.deepEqual(others, []);
      assert.equal(link.tag, 'a');
      assert.equal(link.href, signIn);
      assert.equal(link.getAttribute('aria-label'), 'Sign in');
      assert.equal(link.title, 'Sign in');
      assert.equal(link.textContent, '');
      assert.equal(link.children[0].tag, 'svg');
      page.speak('es');
      assert.equal(page.controls()[0].title, 'Entrar');
    }
  });

  it('asks home whatever the value of the cookie is', async () => {
    for (const mark of ['1', 'f'.repeat(32), '0'.repeat(32)]) {
      const page = await load({ cookie: `moilolon-session=${mark}`, user: owner });
      assert.equal(page.requests.length, 1, mark);
      assert.equal(page.controls()[0].tag, 'button');
    }
  });

  it('does not come with the switcher, which asks nothing', async () => {
    const page = await load({ bare: true, cookie: signedIn, user: owner });
    assert.deepEqual(page.find('moilolon-account'), []);
    assert.deepEqual(page.controls(), []);
    assert.deepEqual(page.requests, []);
  });

  it('asks home once, with credentials, for however many buttons', async () => {
    const page = await load({ cookie: signedIn, user: owner });
    page.add('moilolon-account');
    await page.settle();
    assert.deepEqual(page.requests, [['https://moilolon.com/api/session', { credentials: 'include' }]]);
    assert.deepEqual(page.controls().map((control) => control.tag), ['button', 'button']);
  });

  it('shows the avatar and a menu with the name as text and a button to sign out', async () => {
    const page = await load({ cookie: signedIn, user: owner });
    const [button] = page.controls();
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    assert.equal(button.getAttribute('aria-label'), 'Account: <img src=x>');
    assert.equal(button.title, 'Account: <img src=x>');
    assert.equal(button.children[0].tag, 'img');
    assert.equal(button.children[0].src, owner.avatar);
    const [name] = page.find('span');
    assert.equal(name.textContent, '<img src=x>');
    const [, out] = page.find('div').find((element) => element.className === 'menu')!.children;
    assert.equal(out.tag, 'button');
    assert.equal(out.textContent, 'Sign out');
    page.speak('es');
    assert.equal(out.textContent, 'Salir');
    assert.equal(button.getAttribute('aria-label'), 'Cuenta: <img src=x>');
    assert.equal(button.title, 'Cuenta: <img src=x>');
  });

  it('keeps the menu inside the window', async () => {
    const page = await load({ cookie: signedIn, user: owner });
    const [button] = page.controls();
    const menu = page.find('div').find((element) => element.className === 'menu')!;
    // The window of the fake page is 320 wide, with 8 to spare at each side
    const cases: [number, number, string][] = [
      [153, 347, '-35px'],
      [-40, 160, '48px'],
      [60, 260, ''],
    ];
    for (const [left, right, shift] of cases) {
      menu.box = { left, right };
      button.emit('click');
      assert.equal(menu.style.marginLeft, shift, `${left} to ${right}`);
      // A menu hanging from the right side moves by the other margin, the same amount back.
      const back = shift && `${-parseInt(shift, 10)}px`;
      assert.equal(menu.style.marginRight, back, `${left} to ${right}`);
      button.emit('click');
    }
  });

  it('opens the menu below the button, above when only that fits, and never off the top', async () => {
    const page = await load({ cookie: signedIn, user: owner });
    const [button] = page.controls();
    const [account] = page.find('moilolon-account');
    const menu = page.find('div').find((element) => element.className === 'menu')!;
    const above = 'calc(100% + 8px)';
    // The window of the fake page is 600 tall and the button 36: top of the button, height of
    // the menu, then what `top`, `bottom` and `margin-bottom` are left as.
    const cases: [string, number, number, string, string, string][] = [
      ['below', 12, 82, '', '', ''],
      ['just below', 466, 82, '', '', ''],
      ['above', 467, 82, 'auto', above, ''],
      ['neither, more room below', 100, 500, '', '', ''],
      ['neither, more room above', 400, 500, 'auto', above, '-116px'],
    ];
    for (const [name, top, height, ...styles] of cases) {
      account.box = { top, bottom: top + 36 };
      menu.box = { left: 60, right: 260, height };
      button.emit('click');
      assert.deepEqual([menu.style.top, menu.style.bottom, menu.style.marginBottom], styles, name);
      button.emit('click');
    }

    // A window that grows with the menu open brings it back below.
    account.box = { top: 500, bottom: 536 };
    button.emit('click');
    assert.equal(menu.style.top, 'auto');
    account.box = { top: 100, bottom: 136 };
    page.window.emit('resize');
    assert.deepEqual([menu.style.top, menu.style.bottom], ['', '']);
  });

  it('fits the menu again when the window is resized, only while it is open', async () => {
    const page = await load({ cookie: signedIn, user: owner });
    const [button] = page.controls();
    const [account] = page.find('moilolon-account');
    const menu = page.find('div').find((element) => element.className === 'menu')!;
    const listening = () => (page.window.listeners.resize ?? []).length;
    const resize = (right: number) => {
      menu.box = { left: right - 200, right };
      page.window.emit('resize');
    };

    menu.box = { left: 60, right: 260 };
    button.emit('click');
    assert.equal(menu.style.marginLeft, '');
    resize(347);
    assert.equal(menu.style.marginLeft, '-35px');
    resize(260);
    assert.equal(menu.style.marginLeft, '');

    for (const close of [
      () => button.emit('click'),
      () => account.emit('keydown', { key: 'Escape' }),
      () => page.page.emit('click', { composedPath: () => [] }),
      () => account.remove(),
    ]) {
      if (menu.hidden) button.emit('click');
      assert.equal(listening(), 1);
      close();
      assert.equal(listening(), 0);
    }
  });

  it('closes the menu when the element is detached, and comes back closed', async () => {
    const page = await load({ cookie: signedIn, user: owner });
    const [button] = page.controls();
    const [account] = page.find('moilolon-account');
    const menu = page.find('div').find((element) => element.className === 'menu')!;
    const parent = account.parent!;
    const state = () => [
      menu.hidden,
      button.getAttribute('aria-expanded'),
      (page.window.listeners.resize ?? []).length,
    ];

    button.emit('click');
    account.remove();
    assert.deepEqual(state(), [true, 'false', 0]);
    parent.append(account);
    assert.deepEqual(state(), [true, 'false', 0]);
    button.emit('click');
    assert.deepEqual(state(), [false, 'true', 1]);
  });

  it('listens to the page only while it is in it, and closes with a click outside again', async () => {
    const { page, body, controls, find, send } = await load({ cookie: signedIn, user: owner });
    const [button] = controls();
    const [account] = find('moilolon-account');
    const [nav] = find('moilolon-nav');
    // Only the account's own listener is counted
    nav.remove();
    const listening = () => (page.listeners.click ?? []).length;
    const isOpen = () => button.getAttribute('aria-expanded') === 'true';
    assert.equal(listening(), 1);
    account.remove();
    assert.equal(listening(), 0);
    body.append(account);
    assert.equal(listening(), 1);
    send(button, 'click');
    assert.equal(isOpen(), true);
    send(body, 'click');
    assert.equal(isOpen(), false);
  });

  it('opens and closes the menu: click, Escape back to the button, click outside', async () => {
    const page = await load({ cookie: signedIn, user: owner });
    const [button] = page.controls();
    const [account] = page.find('moilolon-account');
    const menu = page.find('div').find((element) => element.className === 'menu')!;
    const state = () => [menu.hidden, button.getAttribute('aria-expanded')];

    button.emit('click');
    assert.deepEqual(state(), [false, 'true']);
    account.emit('keydown', { key: 'Escape' });
    assert.deepEqual(state(), [true, 'false']);
    assert.ok(button.focused);

    button.emit('click');
    page.page.emit('click', { composedPath: () => [button, account] });
    assert.deepEqual(state(), [false, 'true']);
    page.page.emit('click', { composedPath: () => [] });
    assert.deepEqual(state(), [true, 'false']);
  });

  it('keeps its Escape from the page, and its menu open with a click on itself', async () => {
    const page = await load({ cookie: signedIn, user: owner });
    const [button] = page.controls();
    const [account] = page.find('moilolon-account');
    assert.equal(page.send(button, 'keydown', { key: 'Escape' }), true, 'closed, it is not its own');
    page.send(button, 'click');
    // The corners the round button leaves
    page.send(account, 'click');
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.equal(page.send(button, 'keydown', { key: 'Tab' }), true, 'only its Escape is kept');
    assert.equal(page.send(button, 'keydown', { key: 'Escape' }), false);
    assert.equal(button.getAttribute('aria-expanded'), 'false');
  });

  it('keeps the person icon for an avatar that is not https or does not load', async () => {
    for (const avatar of [null, 'http://example.com/a.png', 'javascript:alert(1)', 'data:,x']) {
      const page = await load({ cookie: signedIn, user: { name: 'n', avatar } });
      assert.equal(page.controls()[0].children[0].tag, 'svg', String(avatar));
      assert.deepEqual(page.find('img'), []);
    }
    const page = await load({ cookie: signedIn, user: owner });
    page.find('img')[0].emit('error');
    assert.equal(page.controls()[0].children[0].tag, 'svg');
  });

  it('stays a link to sign in when the cookie is there and nobody is signed in', async () => {
    const page = await load({ cookie: signedIn });
    assert.equal(page.controls()[0].tag, 'a');
    page.page.emit('visibilitychange');
    await page.settle();
    assert.equal(page.requests.length, 1, 'a good answer is not asked for again');
  });
});

// The menu of the account: its first line, its button and what it says of a failed sign-out
const menuOf = ({ find }: Awaited<ReturnType<typeof load>>) => {
  const menu = find('div').find((element) => element.className === 'menu')!;
  const [who, out, failure] = menu.children;
  return { menu, who, out, failure };
};
const down = () => {
  throw new TypeError('Failed to fetch');
};
const unavailable = () => Response.json({ error: 'unavailable' }, { status: 503 });

describe('nav.js account button when home does not say who it is', () => {
  it('says so and offers the sign-out, not the sign-in', async () => {
    for (const session of [unavailable, down, () => new Response('<html>')]) {
      const page = await load({ cookie: signedIn, session });
      const [button, ...others] = page.controls();
      assert.deepEqual(others, []);
      assert.equal(button.tag, 'button');
      assert.equal(button.children[0].tag, 'svg');
      assert.deepEqual([page.find('img'), page.find('a').filter((link) => link.href === signIn)], [[], []]);
      assert.equal(button.title, 'Account: Your session could not be checked');
      assert.equal(button.getAttribute('aria-label'), button.title);
      const { menu, who, out, failure } = menuOf(page);
      assert.deepEqual(
        [who, out, failure].map((element) => element.textContent),
        ['Your session could not be checked', 'Sign out', ''],
      );
      page.send(button, 'click');
      page.speak('es');
      assert.equal(menu.hidden, false);
      assert.equal(button.title, 'Cuenta: No se ha podido comprobar tu sesión');
      assert.deepEqual(
        [who.textContent, out.textContent],
        ['No se ha podido comprobar tu sesión', 'Salir'],
      );
      assert.equal(page.requests.length, 1);
    }
  });

  it('draws the sign-in icon only for nobody', async () => {
    const shapes = (page: Awaited<ReturnType<typeof load>>) => (
      page.controls()[0].children[0].children.map((shape) => shape.attributes)
    );
    const unknown = await load({ cookie: signedIn, session: unavailable });
    assert.notDeepEqual(shapes(unknown), shapes(await load()));
  });

  it('signs out', async () => {
    const page = await load({ cookie: signedIn, session: unavailable });
    page.send(menuOf(page).out, 'click');
    await page.settle();
    assert.equal(page.requests.at(-1)![0], 'https://moilolon.com/logout');
    assert.equal(page.reloads(), 1);
  });

  // Coming back to the page, to the network, or another button in the page
  const again: [string, (page: Awaited<ReturnType<typeof load>>) => void][] = [
    ['the page is seen again', ({ page }) => page.emit('visibilitychange')],
    ['the network is back', ({ window }) => window.emit('online')],
    ['a button comes into the page', ({ add }) => { add('moilolon-account'); }],
  ];
  for (const [when, ask] of again) {
    it(`asks again when ${when}, and shows who it is or nobody`, async () => {
      for (const user of [owner, null]) {
        let session: () => Response = unavailable;
        const page = await load({ cookie: signedIn, session: () => session() });
        const [before] = page.controls();
        page.send(before, 'click');
        ask(page);
        await page.settle();
        assert.equal(page.requests.length, 2);
        assert.equal(page.controls()[0], before, 'still unknown, nothing moves');
        assert.equal(before.getAttribute('aria-expanded'), 'true');

        session = () => Response.json({ user });
        ask(page);
        await page.settle();
        assert.equal(page.requests.length, 3);
        for (const control of page.controls()) {
          assert.equal(control.title, user ? `Account: ${user.name}` : 'Sign in');
          assert.equal(control.tag, user ? 'button' : 'a');
        }
        assert.equal(page.find('div').some((element) => element.className === 'menu'), !!user);

        page.page.emit('visibilitychange');
        page.window.emit('online');
        await page.settle();
        assert.equal(page.requests.length, 3, 'known, it is not asked again');
      }
    });
  }

  it('does not ask while the page is hidden, nor twice at once', async () => {
    const page = await load({ cookie: signedIn, session: unavailable });
    page.page.visibilityState = 'hidden';
    page.page.emit('visibilitychange');
    page.window.emit('online');
    await page.settle();
    assert.equal(page.requests.length, 1);
    page.page.visibilityState = 'visible';
    page.page.emit('visibilitychange');
    page.window.emit('online');
    await page.settle();
    assert.equal(page.requests.length, 2);
  });

  it('is nobody once the cookie is gone, as after a sign-out in another tab', async () => {
    const page = await load({ cookie: signedIn, session: unavailable });
    page.page.cookie = '';
    page.page.emit('visibilitychange');
    await page.settle();
    assert.equal(page.controls()[0].href, signIn);
    assert.equal(page.requests.length, 1);
  });

  it('is unknown when home takes over 10 seconds, and takes a late answer', async (t) => {
    let answer: (response: Response) => void = () => {};
    const session = () => new Promise<Response>((resolve) => {
      answer = resolve;
    });
    const real = setTimeout;
    const wait = () => new Promise((resolve) => real(resolve, 10));
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const loading = load({ cookie: signedIn, session });
    await wait();
    t.mock.timers.tick(10);
    const page = await loading;
    t.mock.timers.tick(9_980);
    assert.equal(page.controls()[0].title, 'Sign in');
    t.mock.timers.tick(10);
    assert.equal(page.controls()[0].title, 'Account: Your session could not be checked');
    page.page.emit('visibilitychange');
    assert.equal(page.requests.length, 1, 'the first request still counts');
    answer(Response.json({ user: owner }));
    await wait();
    assert.equal(page.controls()[0].title, 'Account: <img src=x>');
  });

  it('keeps who it is after the 10 seconds when home answered in time', async (t) => {
    const real = setTimeout;
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const loading = load({ cookie: signedIn, user: owner });
    await new Promise((resolve) => real(resolve, 10));
    t.mock.timers.tick(10);
    const page = await loading;
    t.mock.timers.tick(10_000);
    assert.equal(page.controls()[0].title, 'Account: <img src=x>');
  });

  it('keeps the focus in the button, and one listener of the page, when it changes', async () => {
    let session: () => Response = unavailable;
    const page = await load({ cookie: signedIn, session: () => session() });
    const [account] = page.find('moilolon-account');
    const listening = () => page.page.listeners.click.length;
    const before = listening();
    Object.assign(account.shadowRoot!, { activeElement: page.controls()[0] });
    session = () => Response.json({ user: owner });
    page.page.emit('visibilitychange');
    await page.settle();
    const [button] = page.controls();
    assert.ok(button.focused);
    assert.equal(listening(), before);
    page.send(button, 'click');
    assert.equal(menuOf(page).menu.hidden, false);
  });
});

describe('nav.js sign-out', () => {
  it('asks home with a POST and credentials, once, and loads the page again', async () => {
    const page = await load({ cookie: signedIn, user: owner });
    const { out, failure } = menuOf(page);
    page.send(out, 'click');
    page.send(out, 'click');
    await page.settle();
    const [, ...asked] = page.requests;
    assert.equal(asked.length, 1);
    const [url, { signal, ...options }] = asked[0];
    assert.equal(url, 'https://moilolon.com/logout');
    assert.deepEqual(options, { method: 'POST', credentials: 'include', redirect: 'manual' });
    assert.ok(signal instanceof AbortSignal);
    assert.equal(page.reloads(), 1);
    assert.equal(failure.textContent, '');
  });

  it('says in its menu that it failed, and can be tried again', async () => {
    const failures = [down, ...[200, 403, 500, 503].map((status) => () => new Response(null, { status }))];
    for (const session of [() => Response.json({ user: owner }), unavailable]) {
      for (const failed of failures) {
        let logout: () => Response = failed;
        const page = await load({ cookie: signedIn, session, logout: () => logout() });
        const [button] = page.controls();
        const { menu, out, failure } = menuOf(page);
        assert.equal(failure.getAttribute('role'), 'alert');
        page.send(button, 'click');
        page.send(out, 'click');
        await page.settle();
        assert.equal(failure.textContent, 'Could not sign out. Try again.');
        assert.deepEqual([page.reloads(), menu.hidden], [0, false]);
        page.speak('es');
        assert.equal(failure.textContent, 'No se ha podido salir. Inténtalo de nuevo.');

        logout = () => signedOut;
        page.send(out, 'click');
        assert.equal(failure.textContent, '', 'emptied, so that a second failure is read too');
        await page.settle();
        assert.equal(page.reloads(), 1);
      }
    }
  });

  it('forgets the failure when home then says who it is', async () => {
    let session: () => Response = unavailable;
    const page = await load({ cookie: signedIn, session: () => session(), logout: down });
    page.send(page.controls()[0], 'click');
    page.send(menuOf(page).out, 'click');
    await page.settle();
    assert.notEqual(menuOf(page).failure.textContent, '');
    session = () => Response.json({ user: owner });
    page.page.emit('visibilitychange');
    await page.settle();
    page.speak('es');
    assert.equal(menuOf(page).failure.textContent, '');
  });

  it('forgets the failure when its menu is closed', async () => {
    const page = await load({ cookie: signedIn, user: owner, logout: down });
    const [button] = page.controls();
    const { out, failure } = menuOf(page);
    page.send(button, 'click');
    page.send(out, 'click');
    await page.settle();
    assert.notEqual(failure.textContent, '');
    page.send(button, 'click');
    page.send(button, 'click');
    assert.equal(failure.textContent, '');
    page.speak('es');
    assert.equal(failure.textContent, '');
  });

  it('keeps for the next opening a failure that comes with the menu closed', async () => {
    const page = await load({ cookie: signedIn, user: owner, logout: down });
    const [button] = page.controls();
    const { out, failure } = menuOf(page);
    page.send(button, 'click');
    page.send(out, 'click');
    page.send(page.body, 'click');
    await page.settle();
    page.send(page.body, 'click');
    page.send(button, 'click');
    assert.equal(failure.textContent, 'Could not sign out. Try again.');
  });

  it('shows that it waits, for 15 seconds at most', async (t) => {
    const limit = new AbortController();
    const timeout = t.mock.method(AbortSignal, 'timeout', () => limit.signal);
    const logout = () => new Promise<Response>((_, reject) => {
      limit.signal.addEventListener('abort', () => reject(limit.signal.reason));
    });
    let session: () => Response = unavailable;
    const page = await load({ cookie: signedIn, session: () => session(), logout });
    const waiting = () => menuOf(page).out.getAttribute('aria-disabled');
    assert.equal(waiting(), null);
    page.send(menuOf(page).out, 'click');
    assert.deepEqual(timeout.mock.calls.map((call) => call.arguments), [[15_000]]);
    assert.equal(waiting(), 'true');
    session = () => Response.json({ user: owner });
    page.page.emit('visibilitychange');
    await page.settle();
    assert.equal(waiting(), 'true', 'also in the menu drawn meanwhile');
    limit.abort();
    await page.settle();
    assert.equal(waiting(), null);
    assert.equal(menuOf(page).failure.textContent, 'Could not sign out. Try again.');
  });

  it('says so when it comes back, if it was out of the page when it failed', async () => {
    const page = await load({ cookie: signedIn, user: owner, logout: down });
    const [account] = page.find('moilolon-account');
    const { out, failure } = menuOf(page);
    page.send(out, 'click');
    account.remove();
    await page.settle();
    assert.equal(failure.textContent, '');
    page.body.append(account);
    assert.equal(failure.textContent, 'Could not sign out. Try again.');
  });
});

describe('nav.js switcher', () => {
  // The parts of the switcher of a page, and what they show
  async function switcher(options: Parameters<typeof load>[0] = {}) {
    const page = await load({ bare: true, ...options });
    const [element] = page.find('moilolon-nav');
    const root = element.shadowRoot!;
    const button = root.querySelector('button')!;
    const panel = root.querySelector('nav')!;
    const links = panel.all().filter((node) => node.tag === 'a');
    return {
      ...page,
      element,
      button,
      panel,
      links,
      styles: root.querySelector('style')!.textContent,
      isOpen() {
        assert.equal(button.getAttribute('aria-expanded'), String(!panel.hidden));
        return !panel.hidden;
      },
    };
  }
  const texts = (node: Element) => (
    [node, ...node.all()].map((one) => one.textContent).filter(Boolean)
  );

  it('is a closed button that says it has a menu', async () => {
    const { button, isOpen } = await switcher();
    assert.equal(isOpen(), false);
    assert.equal(button.type, 'button');
    assert.equal(button.getAttribute('aria-haspopup'), 'true');
    assert.equal(button.querySelector('svg')!.getAttribute('aria-hidden'), 'true');
  });

  it('opens and closes with its button', async () => {
    const { button, send, isOpen } = await switcher();
    for (const open of [true, false, true]) {
      send(button, 'click');
      assert.equal(isOpen(), open);
    }
  });

  it('closes with Escape, back to the button, and only when it is open', async () => {
    const { button, links, send, isOpen } = await switcher();
    send(button, 'keydown', { key: 'Escape' });
    assert.equal(button.focused, false);
    for (const from of [button, links[1]]) {
      button.focused = false;
      send(button, 'click');
      send(from, 'keydown', { key: 'Tab' });
      assert.equal(isOpen(), true);
      // Unlike the account's, this Escape goes on to the page
      assert.equal(send(from, 'keydown', { key: 'Escape' }), true);
      assert.equal(isOpen(), false);
      assert.equal(button.focused, true);
    }
  });

  it('closes with a click outside, and not with one in its menu', async () => {
    const { body, element, button, panel, links, send, isOpen } = await switcher();
    // The element itself is outside: on dashboard it is wider than its button
    for (const outside of [body, element]) {
      send(button, 'click');
      for (const inside of [panel, links[0]]) {
        send(inside, 'click');
        assert.equal(isOpen(), true);
      }
      send(outside, 'click');
      assert.equal(isOpen(), false);
    }
  });

  it('listens to the page only while it is in it, and comes back closed', async () => {
    const { page, body, element, button, send, isOpen } = await switcher();
    const listening = () => (page.listeners.click ?? []).length;
    assert.equal(listening(), 1);
    send(button, 'click');
    element.remove();
    assert.equal(listening(), 0);
    body.append(element);
    assert.equal(listening(), 1);
    assert.equal(isOpen(), false);
    send(button, 'click');
    assert.equal(isOpen(), true);
    send(body, 'click');
    assert.equal(isOpen(), false);
  });

  it('is not open at the same time as the account', async () => {
    const page = await switcher({ bare: false, cookie: signedIn, user: owner });
    const [account] = page.controls();
    const accountOpen = () => account.getAttribute('aria-expanded') === 'true';
    page.send(page.button, 'click');
    page.send(account, 'click');
    assert.deepEqual([page.isOpen(), accountOpen()], [false, true]);
    page.send(page.button, 'click');
    assert.deepEqual([page.isOpen(), accountOpen()], [true, false]);
  });

  it('has a link to every site, with its name and its host', async () => {
    const { links } = await switcher();
    assert.ok(links.length > 1);
    assert.deepEqual(
      links.map((link) => [link.href, ...texts(link)]),
      sites().map(({ url, title }) => [url, title, new URL(url).host]),
    );
  });

  it('shows the site it is in, and marks its link and no other', async () => {
    for (const site of [...sites(), { ...sites()[0], id: 'unknown' }]) {
      const { button, links } = await switcher({ current: site.id });
      assert.deepEqual(texts(button), [site.title]);
      const marked = links.filter((link) => link.getAttribute('aria-current') === 'page');
      assert.deepEqual(marked.map((link) => link.href), [site.url], site.id);
      const dotted = links.filter((link) => link.querySelector('.here'));
      assert.deepEqual(dotted, marked, site.id);
    }
  });

  it('has the name of the site and what it does, in the language of the page', async () => {
    for (const [lang, words] of [
      ['en', 'Switch site'],
      ['es', 'Cambiar de sitio'],
      ['es-ES', 'Cambiar de sitio'],
      ['fr', 'Switch site'],
      ['', 'Switch site'],
    ]) {
      const { button, panel, send } = await switcher({ lang });
      assert.equal(button.getAttribute('aria-label'), `Dashboards. ${words}`, lang);
      send(button, 'click');
      assert.equal(button.getAttribute('aria-label'), `Dashboards. ${words}`, lang);
      assert.equal(panel.getAttribute('aria-label'), words, lang);
    }
  });

  it('opens with its names in the language the page has changed to', async () => {
    const { button, panel, send, speak } = await switcher({ lang: 'es' });
    speak('en');
    send(button, 'click');
    assert.equal(button.getAttribute('aria-label'), 'Dashboards. Switch site');
    assert.equal(panel.getAttribute('aria-label'), 'Switch site');
  });

  it('changes its names with the language of the page, closed or open', async () => {
    for (const open of [false, true]) {
      const { button, panel, send, speak, isOpen } = await switcher({ lang: 'es' });
      if (open) send(button, 'click');
      speak('en');
      assert.equal(button.getAttribute('aria-label'), 'Dashboards. Switch site');
      assert.equal(panel.getAttribute('aria-label'), 'Switch site');
      assert.equal(isOpen(), open);
    }
  });

  it('follows the language with an account beside it, and comes back in the new one', async () => {
    const { element, body, button, controls, speak } = await switcher({ bare: false, lang: 'es' });
    element.remove();
    speak('en');
    assert.equal(controls()[0].title, 'Sign in');
    body.append(element);
    assert.equal(button.getAttribute('aria-label'), 'Dashboards. Switch site');
    speak('es');
    assert.equal(button.getAttribute('aria-label'), 'Dashboards. Cambiar de sitio');
    assert.equal(controls()[0].title, 'Entrar');
  });

  it('keeps the name of its site when a page changes `current` after it is drawn', async () => {
    const { element, button, speak } = await switcher();
    // As React writes a prop: a property when the element has one of that name, or an attribute
    if ('current' in element) Object.assign(element, { current: 'home' });
    else element.setAttribute('current', 'home');
    speak('es');
    assert.equal(button.getAttribute('aria-label'), 'Dashboards. Cambiar de sitio');
    assert.deepEqual(texts(button), ['Dashboards']);
  });

  it('is not drawn again while it is out of the page, nor is the account', async () => {
    const page = await switcher({ bare: false });
    const [account] = page.find('moilolon-account');
    const [link] = page.controls();
    page.element.remove();
    account.remove();
    page.speak('es');
    assert.equal(page.button.getAttribute('aria-label'), 'Dashboards. Switch site');
    assert.equal(link.title, 'Sign in');
    assert.equal(account.shadowRoot!.querySelector('.control'), link);
  });

  it('watches the language of the page once, for however many elements', async () => {
    const page = await switcher({ bare: false });
    page.add('moilolon-nav');
    page.add('moilolon-account');
    assert.equal(page.observers(), 1);
  });

  // What only a real browser lays out: the stylesheet text is all this fake page can hold.
  it('keeps its name on one line', async () => {
    const { styles } = await switcher();
    assert.match(styles, /:host \{[^}]*white-space: nowrap;[^}]*\}/);
  });
});
