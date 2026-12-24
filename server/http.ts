import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { one, type Connection } from './db';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}
export function route(handler: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => { void handler(req, res).catch(next); };
}
export function errors(error: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message, code: error.code });
  if (error instanceof ZodError) return res.status(400).json({ error: 'Vérifiez les champs saisis.', fields: error.issues.map(issue => issue.path.join('.')) });
  if (error instanceof SyntaxError && 'status' in error) return res.status(400).json({ error: 'Requête invalide.' });
  if (typeof error === 'object' && error && 'status' in error && error.status === 413) return res.status(413).json({ error: 'Fichier trop volumineux.' });
  console.error('Erreur API', typeof error === 'object' && error && 'code' in error ? error.code : error instanceof Error ? error.name : 'Erreur inconnue');
  return res.status(500).json({ error: 'Le service est temporairement indisponible.' });
}
export function phone(value: string) {
  const normalized = value.trim().replace(/^00/, '+');
  const parsed = parsePhoneNumberFromString(normalized, { defaultCountry: 'MA', extract: false });
  if (!parsed?.isValid() || parsed.ext) throw new HttpError(400, 'Numéro de téléphone invalide.');
  return parsed.number;
}
export async function limit(db: Connection, key: string, max: number, seconds: number) {
  const row = await one<{hits:number}>(db, `
    INSERT INTO rate_windows VALUES ($1, 1, now() + $2::int * interval '1 second')
    ON CONFLICT (key) DO UPDATE SET
      hits = CASE WHEN rate_windows.resets_at <= now() THEN 1 ELSE LEAST(rate_windows.hits+1, $3::int+1) END,
      resets_at = CASE WHEN rate_windows.resets_at <= now() THEN EXCLUDED.resets_at ELSE rate_windows.resets_at END
    RETURNING hits`, [key, seconds, max]);
  if (row!.hits > max) throw new HttpError(429, 'Trop de tentatives. Réessayez plus tard.');
}
