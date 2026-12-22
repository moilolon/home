// The site switcher shared by every site under moilolon.com. Each site loads this file
// from https://moilolon.com/nav.js and places the element where its name would go:
//
//   <moilolon-nav current="dashboard"><a href="/">Dashboards</a></moilolon-nav>
//
// `current` is the id of the site showing it. What is written inside the element is
// what shows if this file does not load. A new site is a new entry in SITES: every
// site gets it on its next visit, with nothing to publish in them.
//
// The colours come from the page: the text is inherited and the panel follows the
// color-scheme. A page can set them with --moilolon-nav-surface, --moilolon-nav-text
// and --moilolon-nav-border.
//
// The account is a second element, a round button for the right end of the bar:
//
//   <moilolon-account></moilolon-account>
//
// A page without it gets the same button beside the site switcher, so there is always one, unless
// the page draws its own account entry and says so on the switcher:
//
//   <moilolon-nav current="dashboard" account="none"></moilolon-nav>
//
// Then no button is added and /api/session is not asked for one. The button takes the text colour
// and the variables above; --moilolon-account-border, --moilolon-account-border-hover and
// --moilolon-account-background dress the circle. The login lives in home; /api/session is only
// asked when the moilolon-session cookie says there may be a session, so a visitor without one
// causes no request.

(() => {
  const SITES = [
    { id: 'home', title: 'moilolon', url: 'https://moilolon.com/' },
    { id: 'portfolio', title: 'Portfolio', url: 'https://portfolio.moilolon.com/' },
    { id: 'dashboard', title: 'Dashboards', url: 'https://dashboard.moilolon.com/' },
  ];
  const LABEL = { en: 'Switch site', es: 'Cambiar de sitio' };
  const ACCOUNT = {
    en: { in: 'Sign in', out: 'Sign out', of: 'Account' },
    es: { in: 'Entrar', out: 'Salir', of: 'Cuenta' },
  };
  // The paths are joined to the host so that the link check does not visit them: /logout only
  // takes a POST.
  const HOME = 'https://moilolon.com';
  const LOGIN = `${HOME}/login`;
  const LOGOUT = `${HOME}/logout`;
  const SESSION = `${HOME}/api/session`;

  const STYLES = `
    :host { position: relative; display: inline-block; font: inherit; color: inherit; white-space: nowrap; }
    button {
      all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 0.35em;
      font: inherit; color: inherit; cursor: pointer; white-space: nowrap;
      padding: 0.2em 0.45em; margin: 0 -0.45em; border-radius: 8px;
    }
    button:hover, button[aria-expanded="true"] { background: color-mix(in srgb, currentColor 10%, transparent); }
    button:focus-visible, a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
    button svg { width: 0.9em; height: 0.9em; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; opacity: 0.6; transition: transform 0.15s; }
    button[aria-expanded="true"] svg { transform: rotate(180deg); }
    .panel {
      position: absolute; top: calc(100% + 8px); left: -0.45em; z-index: 1000; min-width: 220px;
      display: grid; gap: 2px; padding: 6px; border-radius: 12px;
      background: var(--moilolon-nav-surface, Canvas); color: var(--moilolon-nav-text, CanvasText);
      border: 1px solid var(--moilolon-nav-border, color-mix(in srgb, CanvasText 16%, transparent));
      box-shadow: 0 12px 32px rgb(0 0 0 / 0.18);
      font: 500 14px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: 0; text-align: left;
    }
    .panel[hidden] { display: none; }
    a { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 1px 12px; padding: 8px 10px; border-radius: 8px; color: inherit; text-decoration: none; }
    a:hover { background: color-mix(in srgb, currentColor 9%, transparent); }
    .host { grid-column: 1; font: 400 12px ui-monospace, "Cascadia Code", Consolas, monospace; opacity: 0.6; }
    .here { grid-column: 2; grid-row: 1 / span 2; width: 7px; height: 7px; border-radius: 50%; background: currentColor; opacity: 0.7; }
  `;

  const lang = () => ((document.documentElement.lang || 'en').slice(0, 2) === 'es' ? 'es' : 'en');

  const ACCOUNT_STYLES = `
    :host { position: relative; display: inline-block; width: 36px; height: 36px; flex: none; vertical-align: middle; }
    :host([hidden]) { display: none; }
    :host([fallback]) { margin: -8px 0 -8px 8px; }
    .control {
      all: unset; box-sizing: border-box; display: grid; place-items: center; width: 36px; height: 36px;
      border-radius: 50%; overflow: hidden; cursor: pointer;
      border: 1px solid var(--moilolon-account-border, color-mix(in srgb, currentColor 18%, transparent));
      background: var(--moilolon-account-background, transparent); backdrop-filter: blur(10px);
    }
    .control:hover, .control[aria-expanded="true"] { border-color: var(--moilolon-account-border-hover, color-mix(in srgb, currentColor 36%, transparent)); }
    .control:focus-visible, button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
    .control svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .control img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .menu {
      position: absolute; top: calc(100% + 8px); right: 0; z-index: 1000; min-width: 180px;
      display: grid; gap: 4px; padding: 6px; border-radius: 12px;
      background: var(--moilolon-nav-surface, Canvas); color: var(--moilolon-nav-text, CanvasText);
      border: 1px solid var(--moilolon-nav-border, color-mix(in srgb, CanvasText 16%, transparent));
      box-shadow: 0 12px 32px rgb(0 0 0 / 0.18);
      font: 500 14px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: 0; text-align: left;
    }
    :host([fallback]) .menu { right: auto; left: 0; }
    .menu[hidden] { display: none; }
    .name { padding: 8px 10px 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    form { display: grid; margin: 0; }
    .menu button { all: unset; box-sizing: border-box; padding: 8px 10px; border-radius: 8px; cursor: pointer; }
    .menu button:hover { background: color-mix(in srgb, currentColor 9%, transparent); }
    /* The narrowest phones: a site's bar has no room to spare beside its switcher. */
    @media (max-width: 359px) {
      :host([fallback]), :host([fallback]) .control { width: 32px; height: 32px; }
      :host([fallback]) { margin: -8px 4px; }
    }
  `;

  // One session for every account button of the page, asked once.
  const accounts = new Set();
  const switchers = [];
  let user = null;
  let asked = null;
  let watching = false;

  const askSession = async () => {
    if (!/(?:^|; )moilolon-session=/.test(document.cookie)) return null;
    try {
      const response = await fetch(SESSION, { credentials: 'include' });
      return response.ok ? (await response.json()).user : null;
    } catch {
      return null;
    }
  };

  const loadSession = () => {
    asked = asked || askSession().then((found) => {
      if (!found) return;
      user = found;
      accounts.forEach((account) => account.draw());
    });
  };

  // The button's tooltip and the menu follow the language of the page.
  const watchLanguage = () => {
    if (watching) return;
    watching = true;
    new MutationObserver(() => accounts.forEach((account) => account.draw()))
      .observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  };

  // Signing in comes back to the page asking for it, unless it is one of the login's own.
  const loginUrl = () => {
    const url = new URL(LOGIN);
    const own = location.origin === HOME && ['/login', '/no-access'].includes(location.pathname);
    if (!own) url.searchParams.set('next', location.href);
    return url.href;
  };

  const personIcon = () => {
    const make = (tag, attributes) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
      return node;
    };
    const icon = make('svg', { 'viewBox': '0 0 24 24', 'aria-hidden': 'true' });
    icon.append(make('circle', { cx: '12', cy: '8', r: '4' }), make('path', { d: 'M4 21a8 8 0 0 1 16 0' }));
    return icon;
  };

  // The avatar is only ever the source of an image, and only from an https address.
  const avatar = (address) => {
    let url;
    try {
      url = new URL(address);
    } catch {
      return personIcon();
    }
    if (url.protocol !== 'https:') return personIcon();
    const image = document.createElement('img');
    image.alt = '';
    image.addEventListener('error', () => image.replaceWith(personIcon()));
    image.src = url.href;
    return image;
  };

  class MoilolonAccount extends HTMLElement {
    connectedCallback() {
      if (!this.shadowRoot) {
        const root = this.attachShadow({ mode: 'open' });
        const style = document.createElement('style');
        style.textContent = ACCOUNT_STYLES;
        this.holder = document.createElement('div');
        root.append(style, this.holder);
        this.addEventListener('keydown', (event) => {
          if (event.key !== 'Escape' || !this.menu || this.menu.hidden) return;
          event.stopPropagation();
          this.open(false);
          this.control.focus();
        });
        this.outside = (event) => { if (!event.composedPath().includes(this)) this.open(false); };
        this.refit = () => this.fit();
      }
      document.addEventListener('click', this.outside);
      accounts.add(this);
      // The page's own button replaces the one beside the switcher.
      if (!this.hasAttribute('fallback')) place();
      this.draw();
      watchLanguage();
      loadSession();
    }

    disconnectedCallback() {
      document.removeEventListener('click', this.outside);
      // Closed, so that it does not come back open and without its resize listener.
      this.open(false);
      accounts.delete(this);
      if (!this.hasAttribute('fallback')) place();
    }

    open(show) {
      if (!this.menu) return;
      this.menu.hidden = !show;
      this.control.setAttribute('aria-expanded', String(show));
      if (!show) {
        window.removeEventListener('resize', this.refit);
        return;
      }
      this.fit();
      // The window may narrow with the menu open; the same listener is only added once.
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

    // With no session, a link to the login; with one, the avatar and its menu. The name comes
    // from GitHub: it is written as text, never as HTML.
    draw() {
      const text = ACCOUNT[lang()];
      if (!user) {
        const link = document.createElement('a');
        link.className = 'control';
        // The address of the page may have changed since the button was drawn.
        const aim = () => { link.href = loginUrl(); };
        ['pointerdown', 'focus', 'click'].forEach((type) => link.addEventListener(type, aim));
        aim();
        link.append(personIcon());
        this.menu = null;
        this.control = link;
        this.label(text.in);
        this.holder.replaceChildren(link);
        return;
      }

      if (this.menu) {
        // Only the words change: the avatar is not loaded again and the menu stays as it is.
        this.out.textContent = text.out;
        this.label(`${text.of}: ${user.name}`);
        return;
      }

      const control = document.createElement('button');
      control.type = 'button';
      control.className = 'control';
      control.setAttribute('aria-haspopup', 'true');
      control.setAttribute('aria-expanded', 'false');
      control.append(avatar(user.avatar));

      const menu = document.createElement('div');
      menu.className = 'menu';
      menu.hidden = true;
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = user.name;
      const form = document.createElement('form');
      form.method = 'post';
      form.action = LOGOUT;
      const next = document.createElement('input');
      next.type = 'hidden';
      next.name = 'next';
      next.value = location.href;
      const out = document.createElement('button');
      out.type = 'submit';
      out.textContent = text.out;
      form.append(next, out);
      menu.append(name, form);

      control.addEventListener('click', () => {
        next.value = location.href;
        this.open(menu.hidden);
      });
      this.control = control;
      this.menu = menu;
      this.out = out;
      this.label(`${text.of}: ${user.name}`);
      this.holder.replaceChildren(control, menu);
    }
  }

  // Beside the first switcher of a page that has no <moilolon-account> of its own and no
  // account="none".
  const place = () => {
    const own = [...accounts].some((account) => !account.hasAttribute('fallback'))
      || switchers.some((switcher) => switcher.getAttribute('account') === 'none');
    switchers.forEach((switcher, index) => switcher.showAccount(!own && index === 0));
  };

  class MoilolonNav extends HTMLElement {
    connectedCallback() {
      switchers.push(this);
      if (this.shadowRoot) {
        place();
        return;
      }
      const current = SITES.find((site) => site.id === this.getAttribute('current')) || SITES[0];
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${STYLES}</style>
        <button type="button" aria-haspopup="true" aria-expanded="false">
          <span>${current.title}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <nav class="panel" hidden>${SITES.map((site) => `
          <a href="${site.url}"${site === current ? ' aria-current="page"' : ''}>
            <span>${site.title}</span>
            <span class="host">${new URL(site.url).host}</span>
            ${site === current ? '<span class="here"></span>' : ''}
          </a>`).join('')}
        </nav>`;

      const button = root.querySelector('button');
      const panel = root.querySelector('.panel');
      const label = () => LABEL[(document.documentElement.lang || 'en').slice(0, 2)] || LABEL.en;
      const open = (show) => {
        panel.hidden = !show;
        button.setAttribute('aria-expanded', String(show));
      };
      button.setAttribute('aria-label', `${current.title}. ${label()}`);
      button.addEventListener('click', () => {
        // The page may have changed language since the element was drawn.
        button.setAttribute('aria-label', `${current.title}. ${label()}`);
        panel.setAttribute('aria-label', label());
        open(panel.hidden);
      });
      document.addEventListener('click', (event) => {
        if (!event.composedPath().some((node) => node === button || node === panel)) open(false);
      });
      this.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || panel.hidden) return;
        open(false);
        button.focus();
      });
      place();
    }

    disconnectedCallback() {
      switchers.splice(switchers.indexOf(this), 1);
      place();
    }

    showAccount(show) {
      if (show && !this.account) {
        this.account = document.createElement('moilolon-account');
        this.account.setAttribute('fallback', '');
        this.shadowRoot.append(this.account);
      } else if (!show && this.account) {
        this.account.remove();
        this.account = null;
      }
    }
  }

  // The account first: a page's own element is there before the switcher looks for it.
  if (!customElements.get('moilolon-account')) customElements.define('moilolon-account', MoilolonAccount);
  if (!customElements.get('moilolon-nav')) customElements.define('moilolon-nav', MoilolonNav);
})();
