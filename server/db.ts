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
/** Limite la transaction courante à un commerce (RLS) et referme un éventuel bypass. Sans effet hors transaction. */
export async function setTenant(tx: Connection, shopId: string) {
  await tx.query("SELECT set_config('app.shop_id', $1, true), set_config('app.rls_bypass', 'off', true)", [shopId]);
}
function scoped(db: Database, prepare: (tx: Connection) => Promise<unknown>): Database {
  const transaction: Database['transaction'] = operation => db.transaction(async tx => {
    await prepare(tx);
    return operation(tx);
  });
  return { transaction, query: (sql, params) => transaction(tx => tx.query(sql, params)) };
}
/** Base dont chaque requête, même isolée, est limitée à un commerce. */
export const forTenant = (db: Database, shopId: string) => scoped(db, tx => setTenant(tx, shopId));
/** Accès multi-commerces : réservé au worker, à l'admin, aux webhooks, aux invitations et à la liste des commerces d'un compte. */
export const bypassRls = (db: Database) => scoped(db, tx => tx.query("SELECT set_config('app.rls_bypass', 'on', true)"));
export async function withTenant<T>(db: Database, shopId: string, operation: (connection: Connection) => Promise<T>) {
  return forTenant(db, shopId).transaction(operation);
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
  const appRole = await readFile(join(directory, 'app_role.sql'), 'utf8');
  await db.transaction(async tx => {
    await tx.query('SELECT pg_advisory_xact_lock(1823701)');
    await tx.query(appRole);
  });
}
