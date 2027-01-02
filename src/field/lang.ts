import { LANGS, translate, type Lang } from '../../shared/i18n';

const KEY = 'noubtech:lang';
const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
const chosen: Lang = LANGS.includes(stored as Lang) ? stored as Lang : 'fr';
// L'accueil existe en français et en arabe, chacun avec sa touche de darija : pas de version tout en darija.
const isHome = typeof location !== 'undefined' && location.pathname === '/';
export const lang: Lang = isHome && chosen === 'darija' ? 'fr' : chosen;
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
