import { randomBytes } from 'node:crypto';
import { createApp } from './app';
import { config } from './config';
import { connect, connectEmbedded, migrate } from './db';
import { seedDemo } from './demo';
import { startJobs } from './jobs';

const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());
const env: NodeJS.ProcessEnv = { ...process.env };
if (!hasDatabaseUrl) {
  env.DATABASE_URL = 'embedded://pglite';
  env.PORT = env.NODE_ENV === 'production' ? (env.PORT || '3000') : '3000';
  env.APP_URL ||= `http://localhost:${env.PORT}`;
  env.TRUST_PROXY ||= '1';
  env.APP_SECRET ||= randomBytes(32).toString('hex');
  env.DATA_KEY ||= randomBytes(32).toString('hex');
  env.DEMO_MODE ||= '1';
}

const settings = config(env);
const { db, close } = hasDatabaseUrl ? connect(settings.DATABASE_URL) : await connectEmbedded();
if (!hasDatabaseUrl) {
  await migrate(db);
  await db.query('SET ROLE noubtech_app');
  if (settings.DEMO_MODE === '1' && settings.NODE_ENV !== 'production') {
    await db.transaction(tx => seedDemo(tx, settings, '+212612345678'));
  }
  console.info('Base PostgreSQL embarquée (PGlite) initialisée.');
}

const stopJobs = settings.RUN_JOBS === '1' ? startJobs(db, settings) : () => {};
const app = createApp(db, settings);

let closeVite: (() => Promise<void>) | undefined;
if (settings.NODE_ENV !== 'production') {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true, allowedHosts: true, hmr: false },
    appType: 'spa',
  });
  app.use(vite.middlewares);
  closeVite = () => vite.close();
}

const server = app.listen(settings.PORT, '0.0.0.0', () => console.info(`Noubtech · port ${settings.PORT}`));
// Plus long que l'inactivité tolérée par Traefik (90 s) et Caddy (120 s) : sinon Node ferme une connexion que le proxy réutilise (502).
server.keepAliveTimeout = 125_000;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stopJobs();
    const timeout = setTimeout(() => process.exit(1), 10_000).unref();
    server.close(() => {
      void Promise.all([closeVite?.(), close()]).finally(() => clearTimeout(timeout));
    });
  });
}
