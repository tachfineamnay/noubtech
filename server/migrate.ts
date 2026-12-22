import 'dotenv/config';
import { connect, migrate } from './db';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL est requise.');
const { db, close } = connect(url);
try {
  await migrate(db);
  console.info('Migrations appliquées.');
} finally {
  await close();
}
