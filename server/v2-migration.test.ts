import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { one, migrate } from './db';
import { testDatabase } from './testing';

test('V2 migrations : une base V1.1 avec des données monte sans perte, et deux fois sans effet', async t => {
  const { owner: db, close } = await testDatabase();
  t.after(close);
  await db.query('CREATE TABLE schema_migrations (name text PRIMARY KEY)');
  const v1 = (await readdir('server/sql')).filter(name => /^0(0\d|1[0-5])_.+\.sql$/.test(name)).sort();
  assert.equal(v1.length, 15);
  for (const file of v1) await db.transaction(async tx => {
    await tx.query(await readFile('server/sql/' + file, 'utf8'));
    await tx.query('INSERT INTO schema_migrations VALUES ($1)', [file]);
  });
  await db.query(`INSERT INTO shops (id,slug,name,city,whatsapp,template,mode,pattern,avg_minutes,opens,closes,days,slot_minutes,capacity)
    VALUES ('00000000-0000-4000-8000-000000000001','ancien','Ancien','Rabat','+212600000000','coiffeur','nouba','nouba',25,'09:00','19:00','{1,2,3}',30,1)`);
  await migrate(db);
  await migrate(db);
  const row = await one<{ name: string; cod_enabled: boolean; qrib_visible: boolean }>(db, `SELECT name,cod_enabled,qrib_visible FROM shops WHERE slug='ancien'`);
  assert.deepEqual(row, { name: 'Ancien', cod_enabled: false, qrib_visible: false });
  assert.equal((await one<{ count: number }>(db, 'SELECT count(*)::int AS count FROM schema_migrations'))!.count, 24);
});
