import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Config } from './config';
import { one, type Connection, type Database } from './db';
import { HttpError, limit, phone, route } from './http';

export type User = { id: string; phone: string };
const phoneInput = z.object({ phone: z.string().max(40) });
const verification = phoneInput.extend({ code: z.string().regex(/^\d{6}$/) });
const cookieName = 'nt_session';
export function sessionToken(req: Request) {
  return /(?:^|;\s*)nt_session=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
}
export const token = () => randomBytes(32).toString('base64url');
export function digest(config: Config, purpose: string, value: string) {
  return createHmac('sha256', config.APP_SECRET).update(purpose).update('\0').update(value).digest('hex');
}
export function equals(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
export async function currentUser(db: Connection, config: Config, req: Request) {
  const value = sessionToken(req);
  if (!value) throw new HttpError(401, 'Connectez-vous pour continuer.');
  const user = await one<User>(db, `
    SELECT u.id, u.phone FROM sessions s JOIN pro_users u ON u.id=s.user_id
    WHERE s.digest=$1 AND s.expires_at>now()`, [digest(config, 'session', value)]);
  if (!user) throw new HttpError(401, 'Votre session a expiré.');
  return user;
}
async function deliverOtp(config: Config, to: string, code: string) {
  if (config.NODE_ENV === 'development' && !config.OTP_HTTP_URL) {
    const masked = to.replace(/^(\+\d{3})\d+(\d{2})$/, '$1****$2');
    console.info(`[OTP développement] ${masked} · ${code}`);
    return;
  }
  if (!config.OTP_HTTP_URL) throw new HttpError(503, 'Connexion SMS indisponible.');
  try {
    const response = await fetch(config.OTP_HTTP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.OTP_HTTP_TOKEN ?? ''}` },
      body: JSON.stringify({ to, message: `Noubtech.ma : votre code de connexion est ${code}. Valable 5 minutes.` }),
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });
    if (!response.ok || (await response.json()).accepted !== true) throw new Error('OTP non accepté');
  } catch {
    throw new HttpError(503, 'Connexion SMS indisponible.');
  }
}
export function auth(db: Database, config: Config, deliver = (to: string, code: string) => deliverOtp(config, to, code)) {
  const router = Router();
  const cookieFor = (req: Request) => {
    const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
    return {
      httpOnly: true,
      secure: config.NODE_ENV === 'production' || isHttps,
      sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
      partitioned: isHttps,
      path: '/',
    };
  };
  router.post('/request', route(async (req, res) => {
    const number = phone(phoneInput.parse(req.body).phone);
    await limit(db, `otp:request:ip:${req.ip}`, 12, 900);
    await limit(db, `otp:request:phone:${digest(config, 'otp-rate', number)}`, 4, 900);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const hash = digest(config, 'otp', number + code);
    const row = await one(db, `
      INSERT INTO otp_challenges (phone, digest, expires_at)
      VALUES ($1,$2,now()+interval '5 minutes')
      ON CONFLICT (phone) DO UPDATE SET digest=EXCLUDED.digest, attempts=0,
        requested_at=now(), expires_at=EXCLUDED.expires_at
      WHERE otp_challenges.requested_at < now()-interval '30 seconds'
      RETURNING phone`, [number, hash]);
    if (!row) throw new HttpError(429, 'Attendez 30 secondes pour demander un nouveau code.');
    try {
      await deliver(number, code);
    } catch (error) {
      await db.query('DELETE FROM otp_challenges WHERE phone=$1 AND digest=$2', [number, hash]);
      throw error;
    }
    res.status(202).json({ expiresIn: 300 });
  }));
  router.post('/verify', route(async (req, res) => {
    const input = verification.parse(req.body);
    const number = phone(input.phone);
    await limit(db, `otp:verify:${req.ip}`, 30, 900);
    const session = token();
    const user = await db.transaction(async tx => {
      const row = await one<{digest: string}>(tx, `
        UPDATE otp_challenges SET attempts=attempts+1 WHERE phone=$1 AND expires_at>now() AND attempts<5 RETURNING digest`, [number]);
      if (!row || !equals(row.digest, digest(config, 'otp', number + input.code))) return;
      await tx.query('DELETE FROM otp_challenges WHERE phone=$1', [number]);
      const account = await one<User>(tx, `
        INSERT INTO pro_users (id,phone) VALUES ($1,$2)
        ON CONFLICT (phone) DO UPDATE SET phone=EXCLUDED.phone RETURNING id,phone`, [randomUUID(), number]);
      await tx.query(`INSERT INTO sessions VALUES ($1,$2,now()+interval '14 days')`, [digest(config, 'session', session), account!.id]);
      return account;
    });
    if (!user) throw new HttpError(401, 'Code incorrect ou expiré.');
    res.cookie(cookieName, session, { ...cookieFor(req), maxAge: 14*86400_000 }).json(user);
  }));
  router.get('/me',route(async (req,res) => {
    try { res.json(await currentUser(db,config,req)); }
    catch (error) {
      if (error instanceof HttpError && error.status===401) return res.json(null);
      throw error;
    }
  }));
  router.get('/session', route(async (req, res) => res.json(await currentUser(db, config, req))));
  router.post('/logout', route(async (req, res) => {
    const value = sessionToken(req);
    if (value) await db.query('DELETE FROM sessions WHERE digest=$1', [digest(config, 'session', value)]);
    res.clearCookie(cookieName, cookieFor(req)).status(204).end();
  }));
  return router;
}
