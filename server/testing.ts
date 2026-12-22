import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { connect,type Database,type Connection } from './db';

export async function testDatabase() {
  if (process.env.TEST_DATABASE_URL) {
    const name = 'nt_test_'+randomUUID().replaceAll('-','');
    const base=connect(process.env.TEST_DATABASE_URL);
    await base.db.query('CREATE SCHEMA '+name);
    const url=new URL(process.env.TEST_DATABASE_URL);
    url.searchParams.set('options','-c search_path='+name);
    const isolated=connect(url.href);
    return {db:isolated.db,close:async()=>{
      await isolated.close();
      try { await base.db.query('DROP SCHEMA '+name+' CASCADE'); }
      finally { await base.close(); }
    }};
  }
  const engine = new PGlite();
  const connection = (client: Pick<PGlite, 'query' | 'exec'>): Connection => ({
    async query(sql, params) {
      if (!params && sql.includes(';')) {
        await client.exec(sql);
        return { rows: [] };
      }
      return client.query(sql, params);
    },
  });
  const db: Database = {
    ...connection(engine),
    transaction: operation => engine.transaction(tx => operation(connection(tx))),
  };
  return { db, close: () => engine.close() };
}
