import { LANGS, translate, type Lang } from '../../shared/i18n';

const KEY = 'noubtech:lang';
const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
export const lang: Lang = LANGS.includes(stored as Lang) ? stored as Lang : 'fr';
export const t = (text: string, vars?: Record<string, string | number>) => translate(lang, text, vars);
// shortcut: la page se recharge (le ticket vient du serveur) ; passer à un contexte React si une saisie en cours ne doit pas se perdre.
export function setLang(next: Lang) {
  localStorage.setItem(KEY, next);
  location.reload();
}
export function applyDirection() {
  document.documentElement.lang = lang === 'darija' ? 'ary-Latn' : lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
