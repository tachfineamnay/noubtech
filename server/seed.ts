import { config } from './config';
import { connect,migrate } from './db';
import { seedDemo } from './demo';
import { phone } from './http';

const settings=config();
if (settings.DEMO_MODE !== '1' || settings.NODE_ENV==='production') throw new Error('Le seed exige DEMO_MODE=1 hors production.');
const number=phone(process.argv[2] ?? '');
const {db,close}=connect(settings.DATABASE_URL);
try {
  await migrate(db);
  const slugs=await db.transaction(tx=>seedDemo(tx,settings,number));
  console.info('Commerces de démonstration · '+slugs.join(', '));
} finally {
  await close();
}
