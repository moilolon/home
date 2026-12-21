import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const source = readFileSync(new URL('../../public/nav.js', import.meta.url), 'utf8');

class Element {
  children: Element[] = [];
  textContent = '';
  href = '';
  value = '';
  action = '';
  method = '';
  hidden = true;
  tag: string;
  constructor(tag: string) { this.tag = tag; }
  set innerHTML(_: string) { assert.fail('the account is never written as HTML'); }
  append(...nodes: Element[]) { this.children.push(...nodes); }
  replaceChildren(...nodes: Element[]) { this.children = nodes; }
  addEventListener() {}
  setAttribute() {}
}

// Runs public/nav.js against a fake page and draws one <moilolon-nav>.
async function load({ cookie, user, lang = 'en' }: {
  cookie: string;
  user?: { name: string } | null;
  lang?: string;
}) {
  const requests: [string, unknown][] = [];
  const account = new Element('div');
  const parts: Record<string, Element> = {
    'button': new Element('button'),
    '.panel': new Element('nav'),
    '.account': account,
  };
  let Nav: new () => { connectedCallback(): void };

  class HTMLElement {
    getAttribute() { return 'dashboard'; }
    addEventListener() {}
    attachShadow() {
      return { set innerHTML(_: string) {}, querySelector: (selector: string) => parts[selector] };
    }
  }
  const page = {
    cookie,
    documentElement: { lang },
    createElement: (tag: string) => new Element(tag),
    addEventListener() {},
  };
  const registry = { get: () => undefined, define: (_: string, type: typeof Nav) => {
    Nav = type;
  } };
  const location = new URL('https://dashboard.moilolon.com/groceries?x=1');
  const fetch = async (url: string, options: unknown) => {
    requests.push([url, options]);
    return Response.json({ user: user ?? null });
  };
  new Function('HTMLElement', 'customElements', 'document', 'location', 'fetch', source)(
    HTMLElement,
    registry,
    page,
    location,
    fetch,
  );
  new Nav!().connectedCallback();
  await new Promise((resolve) => setTimeout(resolve, 10));
  return { requests, account };
}

describe('nav.js account', () => {
  const signIn = 'https://moilolon.com/login?next=https%3A%2F%2Fdashboard.moilolon.com%2Fgroceries%3Fx%3D1';

  it('makes no request without the moilolon-session cookie, and offers to sign in', async () => {
    const cookies = ['', 'moilolon-lang=es; moilolon-theme=dark', 'xmoilolon-session=1'];
    for (const cookie of cookies) {
      const { requests, account } = await load({ cookie });
      assert.deepEqual(requests, [], cookie);
      assert.equal(account.children[0].textContent, 'Sign in');
      assert.equal(account.children[0].href, signIn);
    }
    const spanish = await load({ cookie: '', lang: 'es' });
    assert.equal(spanish.account.children[0].textContent, 'Entrar');
  });

  it('asks home with credentials when the cookie is there, and writes the name as text', async () => {
    const { requests, account } = await load({
      cookie: 'a=b; moilolon-session=1',
      user: { name: '<img src=x>' },
    });
    assert.deepEqual(requests, [['https://moilolon.com/api/session', { credentials: 'include' }]]);
    const [form] = account.children;
    assert.equal(form.method, 'post');
    assert.equal(form.action, 'https://moilolon.com/logout');
    const [next, name, out] = form.children;
    assert.equal(next.value, 'https://dashboard.moilolon.com/groceries?x=1');
    assert.equal(name.textContent, '<img src=x>');
    assert.equal(out.textContent, 'Sign out');
  });

  it('offers to sign in when the cookie is there and nobody is signed in', async () => {
    const { account } = await load({ cookie: 'moilolon-session=1', user: null });
    assert.equal(account.children[0].textContent, 'Sign in');
  });
});
