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
  },
  es: {
    'language': 'Idioma',
    'theme': 'Cambiar entre claro y oscuro',
    'sites': 'Sitios',
    'portfolio.title': 'Portfolio',
    'portfolio.text': 'Quién soy y a qué me dedico.',
    'dashboards.title': 'Dashboards',
    'dashboards.text': 'Datos de casa, dibujados.',
  },
} as const satisfies Record<Lang, Record<string, string>>;

export type TextId = keyof (typeof STRINGS)['en'];
