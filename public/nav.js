// The site switcher shared by every site under moilolon.com. Each site loads this file
// from https://moilolon.com/nav.js and places the element where its name would go:
//
//   <moilolon-nav current="dashboard"><a href="/">Dashboards</a></moilolon-nav>
//
// `current` is the id of the site showing it. What is written inside the element is
// what shows if this file does not load.
//
// A new site first needs its host allowed in @moilolon/auth, with a release of it taken
// in home: without that it has no sign-in. Then its entry in SITES, written like the
// others because home reads them as text, gives it its place in the switcher of every
// site, on their next visit and with nothing to publish in them, and its card in home
// (CLAUDE.md, Adding a site).
//
// The colours come from the page: the text is inherited and the panel follows the
// color-scheme. A page can set them with --moilolon-nav-surface, --moilolon-nav-text
// and --moilolon-nav-border.
//
// The account is a second element, a round button for the right end of the bar:
//
//   <moilolon-account></moilolon-account>
//
// A site puts it in its bar, or draws an account entry of its own: the switcher brings none. It
// takes the text colour and the variables above; --moilolon-account-border,
// --moilolon-account-border-hover and --moilolon-account-background dress the circle. The login
// lives in home; /api/session is only asked when the moilolon-session cookie says there may be a
// session, so a visitor without one causes no request. When home cannot tell who it is, the button
// says so and still signs out.

(() => {
  const SITES = [
    { id: 'home', title: 'moilolon', url: 'https://moilolon.com/' },
    { id: 'portfolio', title: 'Portfolio', url: 'https://portfolio.moilolon.com/' },
    { id: 'dashboard', title: 'Dashboards', url: 'https://dashboard.moilolon.com/' },
  ];
  const LABEL = { en: 'Switch site', es: 'Cambiar de sitio' };
  const ACCOUNT = {
    en: {
      in: 'Sign in',
      out: 'Sign out',
      of: 'Account',
      unknown: 'Your session could not be checked',
      failed: 'Could not sign out. Try again.',
    },
    es: {
      in: 'Entrar',
      out: 'Salir',
      of: 'Cuenta',
      unknown: 'No se ha podido comprobar tu sesión',
      failed: 'No se ha podido salir. Inténtalo de nuevo.',
    },
  };
  // The paths are joined to the host so that the link check does not visit them: /logout only
  // takes a POST.
  const HOME = 'https://moilolon.com';
  const LOGIN = `${HOME}/login`;
  const LOGOUT = `${HOME}/logout`;
  const SESSION = `${HOME}/api/session`;
  // A sign-out with no answer by then has failed, and can be tried again.
  const LOGOUT_TIMEOUT = 15_000;
  // A session with no answer by then is unknown until it comes.
  const SESSION_WAIT = 10_000;

  // What both menus look like, from the selectors of each: the box, closed and open, the mark under
  // the pointer of what is in it, and the ring of the focus. `own` is what only one has: the side it
  // hangs from, its width and its gap.
  const menuStyles = ({ control, panel, item, own }) => `
    ${panel} {
      position: absolute; top: calc(100% + 8px); z-index: 1000;
      display: grid; padding: 6px; border-radius: 12px;
      background: var(--moilolon-nav-surface, Canvas); color: var(--moilolon-nav-text, CanvasText);
      border: 1px solid var(--moilolon-nav-border, color-mix(in srgb, CanvasText 16%, transparent));
      box-shadow: 0 12px 32px rgb(0 0 0 / 0.18);
      font: 500 14px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: 0; text-align: left;
      ${own}
    }
    ${panel}[hidden] { display: none; }
    ${item}:hover { background: color-mix(in srgb, currentColor 9%, transparent); }
    ${control}:focus-visible, ${item}:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  `;

  const STYLES = `
    :host { position: relative; display: inline-block; font: inherit; color: inherit; white-space: nowrap; }
    button {
      all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 0.35em;
      font: inherit; color: inherit; cursor: pointer; white-space: nowrap;
      padding: 0.2em 0.45em; margin: 0 -0.45em; border-radius: 8px;
    }
    button:hover, button[aria-expanded="true"] { background: color-mix(in srgb, currentColor 10%, transparent); }
    button svg { width: 0.9em; height: 0.9em; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; opacity: 0.6; transition: transform 0.15s; }
    button[aria-expanded="true"] svg { transform: rotate(180deg); }
    .switcher { display: contents; }
    a { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 1px 12px; padding: 8px 10px; border-radius: 8px; color: inherit; text-decoration: none; }
    .host { grid-column: 1; font: 400 12px ui-monospace, "Cascadia Code", Consolas, monospace; opacity: 0.6; }
    .here { grid-column: 2; grid-row: 1 / span 2; width: 7px; height: 7px; border-radius: 50%; background: currentColor; opacity: 0.7; }
    ${menuStyles({ control: 'button', panel: '.panel', item: 'a', own: 'left: -0.45em; min-width: 220px; gap: 2px;' })}
  `;

  const lang = () => ((document.documentElement.lang || 'en').slice(0, 2) === 'es' ? 'es' : 'en');

  const make = (tag, properties) => Object.assign(document.createElement(tag), properties);

  // A drawing of 24 by 24, from the tag and the attributes of each of its shapes.
  const icon = (...shapes) => {
    const draw = (tag, attributes) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
      return node;
    };
    const svg = draw('svg', { 'viewBox': '0 0 24 24', 'aria-hidden': 'true' });
    svg.append(...shapes.map((shape) => draw(...shape)));
    return svg;
  };

  // What both menus do: `button` opens and closes `panel`, a click out of `owner` closes it, and so
  // does Escape, back to the button. `owner` holds the two; `toggled` hears every opening and
  // closing. The page is only listened to between listen() and release(), which also closes the
  // panel, so that an element does not come back open.
  const popup = (owner, button, panel, toggled = () => {}) => {
    const open = (show) => {
      panel.hidden = !show;
      button.setAttribute('aria-expanded', String(show));
      toggled(show);
    };
    const outside = (event) => { if (!panel.hidden && !event.composedPath().includes(owner)) open(false); };

    panel.hidden = true;
    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => open(panel.hidden));
    owner.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || panel.hidden) return;
      open(false);
      button.focus();
    });

    return {
      listen: () => document.addEventListener('click', outside),
      release: () => {
        document.removeEventListener('click', outside);
        open(false);
      },
    };
  };

  const ACCOUNT_STYLES = `
    :host { position: relative; display: inline-block; width: 36px; height: 36px; flex: none; vertical-align: middle; }
    :host([hidden]) { display: none; }
    .control {
      all: unset; box-sizing: border-box; display: grid; place-items: center; width: 36px; height: 36px;
      border-radius: 50%; overflow: hidden; cursor: pointer;
      border: 1px solid var(--moilolon-account-border, color-mix(in srgb, currentColor 18%, transparent));
      background: var(--moilolon-account-background, transparent); backdrop-filter: blur(10px);
    }
    .control:hover, .control[aria-expanded="true"] { border-color: var(--moilolon-account-border-hover, color-mix(in srgb, currentColor 36%, transparent)); }
    .control svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .control img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .name { padding: 8px 10px 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .note { padding: 8px 10px 4px; }
    .failed { padding: 4px 10px 8px; }
    .failed:empty { position: absolute; padding: 0; }
    .note, .failed { font-weight: 400; }
    .menu button { all: unset; box-sizing: border-box; padding: 8px 10px; border-radius: 8px; cursor: pointer; }
    .menu button[aria-disabled] { opacity: 0.5; cursor: default; }
    ${menuStyles({ control: '.control', panel: '.menu', item: '.menu button', own: 'right: 0; min-width: 180px; gap: 4px;' })}
  `;

  // The elements in the page, which draw their words again when its language changes.
  const elements = new Set();
  let watching = false;

  // Home did not say who the visitor is (a 503, or no answer), which is not "nobody".
  const UNKNOWN = Symbol('unknown');

  // One session for every account button of the page, asked once: again only while it is unknown.
  let user = null;
  let asked = false;

  const askSession = async () => {
    if (!/(?:^|; )moilolon-session=/.test(document.cookie)) return null;
    try {
      const response = await fetch(SESSION, { credentials: 'include' });
      return response.ok ? (await response.json()).user : UNKNOWN;
    } catch {
      return UNKNOWN;
    }
  };

  const show = (found) => {
    if (found === user) return;
    user = found;
    elements.forEach((element) => element.draw());
  };

  const loadSession = async () => {
    if (asked) return;
    asked = true;
    // Not aborted: its answer may bring a session renewed, and a late one still counts.
    const late = setTimeout(() => show(UNKNOWN), SESSION_WAIT);
    const found = await askSession();
    clearTimeout(late);
    if (found === UNKNOWN) asked = false;
    show(found);
  };

  // The names of the buttons, the tooltip and the menus follow the language of the page, and an
  // unknown session is asked for again when the visitor comes back to the page or to the network.
  const watchPage = () => {
    if (watching) return;
    watching = true;
    const askAgain = () => {
      if (user === UNKNOWN && document.visibilityState === 'visible') loadSession();
    };
    document.addEventListener('visibilitychange', askAgain);
    window.addEventListener('online', askAgain);
    new MutationObserver(() => elements.forEach((element) => element.draw()))
      .observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  };

  // Signing in comes back to the page asking for it, unless it is one of the login's own.
  const loginUrl = () => {
    const url = new URL(LOGIN);
    const own = location.origin === HOME && ['/login', '/no-access'].includes(location.pathname);
    if (!own) url.searchParams.set('next', location.href);
    return url.href;
  };

  const personIcon = () => icon(
    ['circle', { cx: '12', cy: '8', r: '4' }],
    ['path', { d: 'M4 21a8 8 0 0 1 16 0' }],
  );

  // The person with a question mark beside it
  const unknownIcon = () => icon(
    ['circle', { cx: '10', cy: '8', r: '4' }],
    ['path', { d: 'M2 21a8 8 0 0 1 11-7.4' }],
    ['path', { d: 'M16.5 15.5a2.3 2.3 0 1 1 3.4 2c-.8.5-1.1.9-1.1 1.7M18.8 22v.01' }],
  );

  // The avatar is only ever the source of an image, and only from an https address.
  const avatar = (address) => {
    let url;
    try {
      url = new URL(address);
    } catch {
      return personIcon();
    }
    if (url.protocol !== 'https:') return personIcon();
    const image = make('img', { alt: '' });
    image.addEventListener('error', () => image.replaceWith(personIcon()));
    image.src = url.href;
    return image;
  };

  class MoilolonAccount extends HTMLElement {
    connectedCallback() {
      if (!this.shadowRoot) {
        const root = this.attachShadow({ mode: 'open' });
        this.holder = make('div');
        root.append(make('style', { textContent: ACCOUNT_STYLES }), this.holder);
        this.refit = () => this.fit();
      }
      this.popup?.listen();
      elements.add(this);
      this.draw();
      watchPage();
      loadSession();
    }

    disconnectedCallback() {
      this.popup?.release();
      elements.delete(this);
    }

    toggled(show) {
      if (!show) {
        window.removeEventListener('resize', this.refit);
        // What it said of a failed sign-out is not for the next opening, nor for another state.
        this.failed = false;
        this.failure.textContent = '';
        return;
      }
      this.fit();
      // The window may narrow with the menu open.
      window.addEventListener('resize', this.refit);
    }

    // The menu hangs from the button: moved sideways when that would leave the window.
    // With margins and not a transform, which would leave the page as wide as before.
    fit() {
      const gap = 8;
      const { style } = this.menu;
      ['marginLeft', 'marginRight', 'marginBottom', 'top', 'bottom'].forEach((name) => { style[name] = ''; });
      const { left, right } = this.menu.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const shift = Math.max(gap - left, Math.min(0, width - gap - right));
      if (shift) {
        // One of the two counts: the side the menu hangs from.
        style.marginLeft = `${shift}px`;
        style.marginRight = `${-shift}px`;
      }
      this.fitVertically(gap);
    }

    // Below the button when it fits there, above when only that fits, and otherwise on the side
    // with more room.
    fitVertically(gap) {
      const { height } = this.menu.getBoundingClientRect();
      const button = this.getBoundingClientRect();
      // What the menu can take on each side, past its distance to the button and to the edge.
      const below = document.documentElement.clientHeight - button.bottom - 2 * gap;
      const above = button.top - 2 * gap;
      if (height <= below || below >= above) return;
      this.menu.style.top = 'auto';
      this.menu.style.bottom = `calc(100% + ${gap}px)`;
      // Never off the top of the window: over the button when there is no room above it.
      if (height > above) this.menu.style.marginBottom = `${above - height}px`;
    }

    // The accessible name and the tooltip of the button.
    label(words) {
      this.control.setAttribute('aria-label', words);
      this.control.title = words;
    }

    // With nobody, a link to the login; with somebody, the avatar and a menu with the name; and
    // when it is not known, a menu that says so. Both menus sign out.
    draw() {
      if (!user) {
        this.drawLink();
        return;
      }
      // Otherwise only the words change: the avatar is not loaded again and the menu stays as it is.
      if (this.shown !== user) this.drawMenu();
      const text = ACCOUNT[lang()];
      const who = user === UNKNOWN ? text.unknown : user.name;
      this.who.textContent = who;
      this.out.textContent = text.out;
      this.failure.textContent = this.failed ? text.failed : '';
      // Not `disabled`, which would lose the focus. Here, for a menu drawn while home answers too.
      if (this.leaving) this.out.setAttribute('aria-disabled', 'true');
      else this.out.removeAttribute('aria-disabled');
      this.label(`${text.of}: ${who}`);
      // The words may have changed its size.
      if (!this.menu.hidden) this.fit();
    }

    drawLink() {
      const link = make('a', { className: 'control' });
      // The address of the page may have changed since the button was drawn.
      const aim = () => { link.href = loginUrl(); };
      ['pointerdown', 'focus', 'click'].forEach((type) => link.addEventListener(type, aim));
      aim();
      link.append(personIcon());
      this.replace(link);
      this.label(ACCOUNT[lang()].in);
    }

    // The words are written by draw(). The name comes from GitHub: it is written as text, never as
    // HTML.
    drawMenu() {
      const unknown = user === UNKNOWN;
      const control = make('button', { type: 'button', className: 'control' });
      control.append(unknown ? unknownIcon() : avatar(user.avatar));

      const menu = make('div', { className: 'menu' });
      this.who = make('span', { className: unknown ? 'note' : 'name' });
      this.out = make('button', { type: 'button' });
      this.out.addEventListener('click', () => this.signOut());
      // In the menu from the start and empty, so that a screen reader reads what is written in it.
      this.failure = make('span', { className: 'failed' });
      this.failure.setAttribute('role', 'alert');
      menu.append(this.who, this.out, this.failure);

      // The Escape that closes this menu is not for the page too.
      this.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !menu.hidden) event.stopPropagation();
      });
      this.replace(control, menu);
      this.popup = popup(this, control, menu, (show) => this.toggled(show));
      this.popup.listen();
    }

    // Puts a control, and its menu if it has one, in the place of what there was. The focus stays
    // in the element when it was in it.
    replace(control, menu = null) {
      const focused = this.shadowRoot.activeElement;
      this.popup?.release();
      this.popup = null;
      this.control = control;
      this.menu = menu;
      this.shown = user;
      this.holder.replaceChildren(...(menu ? [control, menu] : [control]));
      if (focused) control.focus();
    }

    // Asked for from the page and not with a form, to stay in it and say so when it fails. Home
    // answers a redirect when it has signed out, and the page is loaded again without the session.
    async signOut() {
      if (this.leaving) return;
      this.leaving = true;
      this.failed = false;
      this.draw();
      let done = false;
      try {
        const response = await fetch(LOGOUT, {
          method: 'POST',
          credentials: 'include',
          redirect: 'manual',
          signal: AbortSignal.timeout(LOGOUT_TIMEOUT),
        });
        done = response.type === 'opaqueredirect';
      } catch {
        // No answer, or one this page may not read
      }
      if (done) {
        location.reload();
        return;
      }
      this.leaving = false;
      this.failed = true;
      // Out of the page, it is drawn when it comes back.
      if (elements.has(this)) this.draw();
    }
  }

  class MoilolonNav extends HTMLElement {
    connectedCallback() {
      if (!this.shadowRoot) this.build();
      this.popup.listen();
      elements.add(this);
      this.draw();
      watchPage();
    }

    disconnectedCallback() {
      this.popup.release();
      elements.delete(this);
    }

    build() {
      const current = SITES.find((site) => site.id === this.getAttribute('current')) || SITES[0];
      const root = this.attachShadow({ mode: 'open' });
      const style = make('style', { textContent: STYLES });

      const button = make('button', { type: 'button' });
      button.append(
        make('span', { textContent: current.title }),
        icon(['path', { d: 'm6 9 6 6 6-6' }]),
      );

      const panel = make('nav', { className: 'panel' });
      panel.append(...SITES.map((site) => {
        const link = make('a', { href: site.url });
        link.append(
          make('span', { textContent: site.title }),
          make('span', { className: 'host', textContent: new URL(site.url).host }),
        );
        if (site === current) {
          link.setAttribute('aria-current', 'page');
          link.append(make('span', { className: 'here' }));
        }
        return link;
      }));
      // The menu closes with a click beside the button, where the element may be wider than it: what
      // holds the two takes no room of its own.
      const holder = make('div', { className: 'switcher' });
      holder.append(button, panel);
      root.append(style, holder);

      // Not `this.current`: React writes a prop as a property when the element has one of that name,
      // so a site that changes `current` would put its id where the site is kept.
      this.site = current;
      this.button = button;
      this.panel = panel;
      this.popup = popup(holder, button, panel);
    }

    // The names of the button and of the menu, all that changes with the language.
    draw() {
      const label = LABEL[lang()];
      this.button.setAttribute('aria-label', `${this.site.title}. ${label}`);
      this.panel.setAttribute('aria-label', label);
    }
  }

  if (!customElements.get('moilolon-account')) customElements.define('moilolon-account', MoilolonAccount);
  if (!customElements.get('moilolon-nav')) customElements.define('moilolon-nav', MoilolonNav);
})();
