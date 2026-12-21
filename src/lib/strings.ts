// Every text the page shows, once per language. The switcher's label is in public/nav.js.
export const LANGS = ['en', 'es'] as const;

export type Lang = (typeof LANGS)[number];

export const STRINGS = {
  en: {
    'language': 'Language',
    'theme': 'Switch between light and dark',
    'sites': 'Sites',
    'portfolio.title': 'Portfolio',
    'portfolio.text': 'Who I am and what I do for work.',
    'dashboards.title': 'Dashboards',
    'dashboards.text': 'Data from home, drawn.',
    'login.title': 'Sign in',
    'login.text': 'For the private parts of these sites. Only accounts on the list get in.',
    'login.button': 'Continue with GitHub',
    'login.cancelled': 'The sign-in was cancelled at GitHub.',
    'login.failed': 'The sign-in did not work. Try again.',
    'noAccess.title': 'No access',
    'noAccess.text': 'This account is not allowed in here.',
    'noAccess.home': 'Back to the home page',
  },
  es: {
    'language': 'Idioma',
    'theme': 'Cambiar entre claro y oscuro',
    'sites': 'Sitios',
    'portfolio.title': 'Portfolio',
    'portfolio.text': 'Quién soy y a qué me dedico.',
    'dashboards.title': 'Dashboards',
    'dashboards.text': 'Datos de casa, dibujados.',
    'login.title': 'Entrar',
    'login.text': 'Para las partes privadas de estos sitios. Solo entran las cuentas de la lista.',
    'login.button': 'Continuar con GitHub',
    'login.cancelled': 'Se canceló la entrada en GitHub.',
    'login.failed': 'No se ha podido entrar. Inténtalo otra vez.',
    'noAccess.title': 'Sin acceso',
    'noAccess.text': 'Esta cuenta no tiene permiso para entrar aquí.',
    'noAccess.home': 'Volver a la portada',
  },
} as const satisfies Record<Lang, Record<string, string>>;

export type TextId = keyof (typeof STRINGS)['en'];
