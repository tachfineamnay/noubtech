import { lang, t } from './lang';
export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}
export async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  try {
    const response = await fetch('/api' + path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body === undefined ? { 'x-lang': lang } : { 'x-lang': lang, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 204) return undefined as T;
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new ApiError(response.status, t(data?.error ?? 'Le service est indisponible.'), data?.code);
    }
    return await response.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, t('Connexion perdue. Vérifiez l’état avant de réessayer.'));
  }
}
