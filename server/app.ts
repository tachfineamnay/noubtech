import express from 'express';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { auth } from './auth';
import type { Config } from './config';
import { one, type Database } from './db';
import { commerceRoutes } from './routes';
import { teamRoutes } from './team';
import { adminRoutes } from './admin';
import { reviewRoutes } from './reviewRoutes';
import { vitrineRoutes } from './vitrineRoutes';
import { planningRoutes } from './planningRoutes';
import { codRoutes } from './cod';
import { waitlistRoutes } from './waitlist';
import { integrationRoutes } from './integrations';
import { qribRoutes } from './qrib';
import { loyaltyRoutes } from './loyalty';
import { webhookRoutes } from './webhooks';
import { errors, HttpError, route } from './http';

function sameHost(origin: string, host?: string) {
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function createApp(db: Database, config: Config, deliverOtp?: (to: string, code: string) => Promise<void>, serve = config.NODE_ENV === 'production') {
  const app = express();
  app.set('trust proxy', Number(config.TRUST_PROXY));
  app.disable('x-powered-by');
  app.use(helmet({
    frameguard: false,
    referrerPolicy: { policy: 'no-referrer' },
    contentSecurityPolicy: config.NODE_ENV === 'production'
      ? { directives: { scriptSrc: ["'self'"], imgSrc: ["'self'", 'data:'], frameAncestors: ["'self'", 'https://*.google.com', 'https://*.run.app'], upgradeInsecureRequests: [] } }
      : false,
    strictTransportSecurity: config.NODE_ENV === 'production' ? undefined : false,
  }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const configuredOrigin = new URL(config.APP_URL).origin;
    const requestOrigin = req.headers.origin;
    const forwardedHost = config.TRUST_PROXY === '1' ? req.get('x-forwarded-host')?.split(',')[0].trim() : undefined;
    const allowedByHost = requestOrigin ? sameHost(requestOrigin, forwardedHost || req.get('host')) : false;
    if (requestOrigin && requestOrigin !== configuredOrigin && !allowedByHost)
      return next(new HttpError(403, 'Origine refusée.'));
    if (config.NODE_ENV === 'production' && req.get('Sec-Fetch-Site') === 'cross-site' && !allowedByHost)
      return next(new HttpError(403, 'Origine refusée.'));
    next();
  });
  app.use('/api', express.json({
    limit: '550kb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  }));
  app.get('/api/health', route(async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  }));
  app.get('/api/health/live', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.get('/api/health/ready', route(async (_req, res) => {
    try {
      await db.query('SELECT 1');
      const row = await one<{ count: number }>(db, 'SELECT count(*)::int AS count FROM schema_migrations');
      res.json({ status: 'ready', db: 'ok', migrations: row?.count ?? 0 });
    } catch {
      res.status(503).json({ status: 'unavailable', db: 'error' });
    }
  }));
  app.use('/api/auth', auth(db, config, deliverOtp));
  app.use('/api', commerceRoutes(db, config), teamRoutes(db, config), adminRoutes(db, config), reviewRoutes(db, config), vitrineRoutes(db, config), planningRoutes(db, config), codRoutes(db, config), waitlistRoutes(db, config), integrationRoutes(db, config), qribRoutes(db, config), loyaltyRoutes(db, config), webhookRoutes(db, config));
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Route inconnue.')));
  if (serve) {
    app.use(express.static(resolve('dist'), { index: false }));
    app.get('*', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(resolve('dist/index.html')));
  }
  app.use(errors);
  return app;
}
