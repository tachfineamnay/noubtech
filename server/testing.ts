import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { connect,type Database,type Connection } from './db';

/** `owner` migre ; `appDb` agit sous noubtech_app, soumis à la RLS (utilisable après migrate). */
export async function testDatabase() {
  if (process.env.TEST_DATABASE_URL) {
    const name = 'nt_test_'+randomUUID().replaceAll('-','');
    const base=connect(process.env.TEST_DATABASE_URL);
    await base.db.query('CREATE SCHEMA '+name);
    const url=new URL(process.env.TEST_DATABASE_URL);
    url.searchParams.set('options','-c search_path='+name);
    const isolated=connect(url.href);
    url.searchParams.set('options',`-c search_path=${name} -c role=noubtech_app`);
    const app=connect(url.href);
    return {owner:isolated.db,appDb:app.db,close:async()=>{
      await app.close();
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
  const owner: Database = {
    ...connection(engine),
    transaction: operation => engine.transaction(tx => operation(connection(tx))),
  };
  const transaction: Database['transaction'] = operation => owner.transaction(async tx => {
    await tx.query('SET LOCAL ROLE noubtech_app');
    return operation(tx);
  });
  const appDb: Database = { transaction, query: (sql, params) => transaction(tx => tx.query(sql, params)) };
  return { owner, appDb, close: () => engine.close() };
}
