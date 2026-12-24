import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from './config';
import { connect } from './db';
import { startJobs } from './jobs';

const settings = config(process.env);
const { db, close } = connect(settings.DATABASE_URL);
await db.query('SELECT 1');

// Lu par le healthcheck du worker dans compose.yml.
const heartbeat = join(tmpdir(), 'noubtech-worker');
const stopJobs = startJobs(db, settings, () => writeFileSync(heartbeat, String(Date.now())));
console.info('Worker Noubtech démarré.');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stopJobs();
    const timeout = setTimeout(() => process.exit(1), 10_000).unref();
    void close().finally(() => {
      clearTimeout(timeout);
      process.exit(0);
    });
  });
}
