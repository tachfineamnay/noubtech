import express from 'express';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { auth } from './auth';
import type { Config } from './config';
import type { Database } from './db';
import { commerceRoutes } from './routes';
import { teamRoutes } from './team';
import { adminRoutes } from './admin';
import { reviewRoutes } from './reviewRoutes';
import { errors, HttpError, route } from './http';

export function createApp(db: Database, config: Config, deliverOtp?: (to: string, code: string) => Promise<void>, serve = config.NODE_ENV === 'production') {
  const app = express();
  app.set('trust proxy', Number(config.TRUST_PROXY));
  app.disable('x-powered-by');
  app.use(helmet({
    referrerPolicy: { policy: 'no-referrer' },
    contentSecurityPolicy: { directives: { scriptSrc: ["'self'"], imgSrc: ["'self'", 'data:'], upgradeInsecureRequests: config.NODE_ENV === 'production' ? [] : null } },
    strictTransportSecurity: config.NODE_ENV === 'production' ? undefined : false,
  }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.headers.origin && req.headers.origin !== new URL(config.APP_URL).origin)
      return next(new HttpError(403, 'Origine refusée.'));
    if (req.get('Sec-Fetch-Site') === 'cross-site') return next(new HttpError(403, 'Origine refusée.'));
    next();
  });
  app.use('/api', express.json({ limit: '550kb' }));
  app.get('/api/health', route(async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  }));
  app.use('/api/auth', auth(db, config, deliverOtp));
  app.use('/api', commerceRoutes(db, config), teamRoutes(db, config), adminRoutes(db, config), reviewRoutes(db, config));
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Route inconnue.')));
  if (serve) {
    app.use(express.static(resolve('dist'), { index: false }));
    app.get('*', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(resolve('dist/index.html')));
  }
  app.use(errors);
  return app;
}
