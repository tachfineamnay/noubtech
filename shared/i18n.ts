import { dictionary } from './dictionary';
export const LANGS = ['fr', 'darija', 'ar'] as const;
export type Lang = typeof LANGS[number];
export const langLabels: Record<Lang, string> = { fr: 'Français', darija: 'Darija', ar: 'العربية' };
/** La phrase française est la clé : une traduction absente affiche le français, jamais une clé brute. */
export function translate(lang: Lang, text: string, vars: Record<string, string | number> = {}) {
  if (text === undefined) return text; // libellé absent d'une liste : on n'affiche rien, comme avant.
  const found = lang === 'fr' ? text : dictionary[text]?.[lang] ?? text;
  return found.replace(/\{(\w+)\}/g, (match, key) => key in vars ? String(vars[key] ?? '') : match);
}
