import { Pool } from 'pg';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export interface Connection {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}
export interface Database extends Connection {
  transaction<T>(operation: (connection: Connection) => Promise<T>): Promise<T>;
}
export async function one<T = Record<string, unknown>>(db: Connection, sql: string, params?: unknown[]) {
  return (await db.query<T>(sql, params)).rows[0];
}
export function connect(url: string) {
  const pool = new Pool({ connectionString: url });
  const db: Database = {
    query: (sql, params) => pool.query(sql, params),
    async transaction(operation) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await operation({ query: (sql, params) => client.query(sql, params) });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  };
  return { db, close: () => pool.end() };
}
export async function connectEmbedded() {
  const { PGlite } = await import('@electric-sql/pglite');
  const engine = new PGlite();
  const wrap = (client: { query: typeof engine.query; exec: typeof engine.exec }): Connection => ({
    async query<T = Record<string, unknown>>(sql: string, params?: unknown[]) {
      if (!params && sql.includes(';')) {
        await client.exec(sql);
        return { rows: [] as T[] };
      }
      return client.query<T>(sql, params);
    },
  });
  const db: Database = {
    ...wrap(engine),
    transaction: operation => engine.transaction(tx => operation(wrap(tx))),
  };
  return { db, close: () => engine.close() };
}
export async function withTenant<T>(db: Database, shopId: string, operation: (connection: Connection) => Promise<T>) {
  return db.transaction(async tx => {
    await tx.query("SELECT set_config('app.shop_id', $1, true)", [shopId]);
    return operation(tx);
  });
}
export async function migrate(db: Database) {
  const directory = 'server/sql';
  for (const file of (await readdir(directory)).filter(name => /^\d+_.+\.sql$/.test(name)).sort()) {
    const sql = await readFile(join(directory, file), 'utf8');
    await db.transaction(async tx => {
      await tx.query('SELECT pg_advisory_xact_lock(1823701)');
      await tx.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
      if (await one(tx, 'SELECT name FROM schema_migrations WHERE name=$1', [file])) return;
      await tx.query(sql);
      await tx.query('INSERT INTO schema_migrations VALUES ($1)', [file]);
    });
  }
}
