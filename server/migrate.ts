import 'dotenv/config';
import { connect, migrate, one } from './db';

const url = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
if (!url) throw new Error('MIGRATE_DATABASE_URL (rôle propriétaire) est requise.');
const { db, close } = connect(url);
try {
  await migrate(db);
  if (process.env.APP_DB_PASSWORD) {
    const login = await one<{ sql: string }>(db, `SELECT format('ALTER ROLE noubtech_app LOGIN PASSWORD %L', $1::text) AS sql`, [process.env.APP_DB_PASSWORD]);
    await db.query(login!.sql);
  }
  console.info('Migrations appliquées.');
} finally {
  await close();
}
