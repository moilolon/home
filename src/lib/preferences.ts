import type { Lang } from './strings';

export type Theme = 'light' | 'dark';

// Theme and language are shared with the other sites under moilolon.com through two cookies of
// the whole domain, moilolon-theme (light, dark) and moilolon-lang (en, es). The cookie wins over
// what this browser saved for this site alone; away from the domain (trying it locally) only the
// browser storage is used. Changing a name or a value changes those sites.
const SHARED_DOMAIN = 'moilolon.com';

// Runs before the first paint (inlined in <head>), so the page never flashes the wrong theme or
// language: it sets lang and data-theme on <html>, and the CSS shows the text of that language.
export const initScript = `(function () {
  var root = document.documentElement;
  function stored(key) {
    try {
      var found = document.cookie.match(new RegExp('(?:^|; )moilolon-' + key + '=([^;]*)'));
      return (found && found[1]) || localStorage.getItem(key);
    } catch (error) { return null; }
  }
  var lang = stored('lang');
  if (lang !== 'en' && lang !== 'es') {
    lang = (navigator.language || 'en').toLowerCase().indexOf('es') === 0 ? 'es' : 'en';
  }
  var theme = stored('theme');
  if (theme !== 'light' && theme !== 'dark') {
    theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  root.lang = lang;
  root.dataset.theme = theme;
})();`;

// Runs at the end of <body>, still before the first paint: the labels the page builds in English
// take the language of <html>, as main.js did. The texts are the ones of strings.ts.
type Labels = Record<Lang, { language: string; theme: string; sites: string }>;
export const labelsScript = (labels: Labels) => `(function () {
  var labels = ${JSON.stringify(labels)}[document.documentElement.lang] || null;
  if (!labels) return;
  var targets = { '#lang': labels.language, '#theme': labels.theme, '.bento': labels.sites };
  for (var selector in targets) {
    var element = document.querySelector(selector);
    if (element) element.setAttribute('aria-label', targets[selector]);
  }
})();`;

export function readLang(): Lang {
  return document.documentElement.lang === 'es' ? 'es' : 'en';
}

export function readTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

/** The cookie that shares a choice with the other sites, or `null` away from the domain. */
export function preferenceCookie(key: 'lang' | 'theme', value: string, host: string) {
  if (host !== SHARED_DOMAIN && !host.endsWith(`.${SHARED_DOMAIN}`)) return null;
  return `moilolon-${key}=${value}; domain=.${SHARED_DOMAIN}; path=/; `
    + 'max-age=31536000; samesite=lax; secure';
}

// Applies the choice to the page and keeps it, in the cookie of the domain and in the storage.
export function choose(key: 'lang', value: Lang): void;
export function choose(key: 'theme', value: Theme): void;
export function choose(key: 'lang' | 'theme', value: string) {
  if (key === 'lang') {
    document.documentElement.lang = value;
  } else {
    document.documentElement.dataset.theme = value;
  }

  const cookie = preferenceCookie(key, value, window.location.hostname);
  if (cookie) document.cookie = cookie;
  try {
    localStorage.setItem(key, value);
  } catch {
    // No storage: the choice holds for this visit only
  }
}

// What the page says about itself lives on <html>: lang and data-theme are the state.
export function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['lang', 'data-theme'],
  });
  return () => observer.disconnect();
}
