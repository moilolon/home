import { LANGS, STRINGS, type TextId } from '@/lib/strings';

// A text in every language: the build writes them all and the CSS shows the one of <html lang>,
// so the page needs no script to pick a language after it is painted.
export function Text({ id }: { id: TextId }) {
  return LANGS.map((lang) => <span key={lang} data-lang-text={lang}>{STRINGS[lang][id]}</span>);
}
