import { createApp } from './app';
import { config } from './config';
import { startJobs } from './jobs';
import { connect } from './db';

const settings = config();
const { db, close } = connect(settings.DATABASE_URL);
const stopJobs = startJobs(db, settings);
const server = createApp(db, settings).listen(settings.PORT, '0.0.0.0', () => console.info(`API Noubtech · port ${settings.PORT}`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stopJobs();
    const timeout = setTimeout(() => process.exit(1), 10_000).unref();
    server.close(() => { void close().finally(() => clearTimeout(timeout)); });
  });
}
