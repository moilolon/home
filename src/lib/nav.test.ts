import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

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
    const parts: Record<string, Element> = { 'button': new Element(), '.panel': new Element() };
    Object.assign(root, { querySelector: (selector: string) => parts[selector] });
    this.shadowRoot = root;
    return root;
  }

  // Every element below, shadow trees included.
  all(): Element[] {
    const below = [...this.children, ...(this.shadowRoot ? [this.shadowRoot] : [])];
    return below.flatMap((child) => [child, ...child.all()]);
  }
}

// Runs public/nav.js against a fake page of dashboard.
async function load({ cookie = '', user = null, lang = 'en', own = false, account }: {
  cookie?: string;
  user?: { name: string; avatar: string | null } | null;
  lang?: string;
  own?: boolean;
  account?: string;
} = {}) {
  const requests: [string, unknown][] = [];
  const types: Record<string, new () => Element> = {};
  const body = new Element();
  const window = new Element();
  let changed = () => {};

  const page = Object.assign(new Element(), {
    cookie,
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
      if (tag === 'moilolon-nav' || (own && tag === 'moilolon-account')) add(tag);
    },
  };
  const add = (tag: string) => {
    const element = page.createElement(tag);
    if (tag === 'moilolon-nav' && account) element.setAttribute('account', account);
    body.append(element);
    return element;
  };
  class Observer {
    constructor(callback: () => void) { changed = callback; }
    observe() {}
  }
  const location = new URL('https://dashboard.moilolon.com/groceries?x=1');
  const fetch = async (url: string, options: unknown) => {
    requests.push([url, options]);
    return Response.json({ user });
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

  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
  await settle();
  const controls = () => body.all().filter((element) => element.className === 'control');
  return {
    requests,
    page,
    window,
    add,
    settle,
    controls,
    find: (tag: string) => body.all().filter((element) => element.tag === tag),
    speak(next: string) {
      page.documentElement.lang = next;
      changed();
    },
  };
}

const signIn = 'https://moilolon.com/login?next=https%3A%2F%2Fdashboard.moilolon.com%2Fgroceries%3Fx%3D1';
const signedIn = 'a=b; moilolon-session=1';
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

  it('is beside the switcher only while the page has no <moilolon-account>', async () => {
    const page = await load();
    assert.equal(page.find('moilolon-account').length, 1);
    assert.ok(page.find('moilolon-account')[0].hasAttribute('fallback'));

    const own = page.add('moilolon-account');
    assert.deepEqual(page.find('moilolon-account'), [own]);
    assert.equal(page.controls().length, 1);

    own.remove();
    assert.ok(page.find('moilolon-account')[0].hasAttribute('fallback'));
    assert.equal(page.controls().length, 1);
  });

  it('adds no button, and asks nothing, on a page with account="none"', async () => {
    const page = await load({ account: 'none', cookie: signedIn, user: owner });
    assert.deepEqual(page.find('moilolon-account'), []);
    assert.deepEqual(page.requests, []);
    // Nor when a second switcher, without the attribute, arrives
    page.add('moilolon-nav');
    await page.settle();
    assert.deepEqual(page.requests, []);
  });

  it('draws one button when the element was already in the page', async () => {
    const page = await load({ own: true, cookie: signedIn, user: owner });
    assert.equal(page.find('moilolon-account').length, 1);
    assert.ok(!page.find('moilolon-account')[0].hasAttribute('fallback'));
    assert.equal(page.controls().length, 1);
  });

  it('asks home once, with credentials, for however many buttons', async () => {
    const page = await load({ cookie: signedIn, user: owner });
    page.add('moilolon-account');
    page.add('moilolon-account');
    await page.settle();
    assert.deepEqual(page.requests, [['https://moilolon.com/api/session', { credentials: 'include' }]]);
    assert.deepEqual(page.controls().map((control) => control.tag), ['button', 'button']);
  });

  it('shows the avatar and a menu with the name as text and a POST to sign out', async () => {
    const page = await load({ cookie: signedIn, user: owner });
    const [button] = page.controls();
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    assert.equal(button.getAttribute('aria-label'), 'Account: <img src=x>');
    assert.equal(button.title, 'Account: <img src=x>');
    assert.equal(button.children[0].tag, 'img');
    assert.equal(button.children[0].src, owner.avatar);
    const [name] = page.find('span');
    assert.equal(name.textContent, '<img src=x>');
    const [form] = page.find('form');
    assert.equal(form.method, 'post');
    assert.equal(form.action, 'https://moilolon.com/logout');
    const [next, out] = form.children;
    assert.equal(next.value, 'https://dashboard.moilolon.com/groceries?x=1');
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
    const page = await load({ own: true, cookie: signedIn, user: owner });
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

  // What only a real browser lays out: the stylesheet text is all this fake page can hold.
  it('keeps the name of the switcher on one line', async () => {
    const page = await load();
    const [root] = page.find('moilolon-nav').map((element) => element.shadowRoot!);
    const styles = (root as unknown as { innerHTML: string }).innerHTML;
    assert.match(styles, /:host \{[^}]*white-space: nowrap;[^}]*\}/);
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
  });
});
