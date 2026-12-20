import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { lock } from "./lock.ts";

export interface Queryable {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Driver extends Queryable {
  /** Runs several statements, without parameters. */
  exec(sql: string): Promise<void>;
  transaction(work: (tx: Queryable) => Promise<void>): Promise<void>;
  close(): Promise<void>;
}

/** A `postgres://` address connects to that server; anything else is a folder for PGlite. */
export async function openDriver(target?: string): Promise<Driver> {
  return target && /^postgres(ql)?:\/\//.test(target) ? server(target) : embedded(target);
}

function server(connectionString: string): Driver {
  const pool = new pg.Pool({ connectionString, max: 5 });
  // An idle connection dropped by the server must not crash the process; the pool replaces it.
  pool.on("error", () => {});
  const on = (client: pg.Pool | pg.PoolClient): Queryable => ({
    async query<T>(sql: string, params?: unknown[]) {
      const result = await client.query(sql, params);
      return { rows: result.rows as T[] };
    },
  });

  return {
    ...on(pool),
    async exec(sql) {
      await pool.query(sql);
    },
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await work(on(client));
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/** Postgres running inside this process, saved to `dir`, or kept in memory without one. */
async function embedded(dir?: string): Promise<Driver> {
  let release = () => {};
  if (dir) {
    fs.mkdirSync(dir, { recursive: true });
    release = lock(dir);
  }
  let db: PGlite;
  try {
    db = await PGlite.create(dir ? `${dir}/pg` : undefined);
  } catch (err) {
    release();
    throw err;
  }

  return {
    query: <T>(sql: string, params?: unknown[]) => db.query<T>(sql, params),
    async exec(sql) {
      await db.exec(sql);
    },
    async transaction(work) {
      await db.transaction((tx) => work({ query: <T>(sql: string, params?: unknown[]) => tx.query<T>(sql, params) }));
    },
    async close() {
      try {
        await db.close();
      } finally {
        release();
      }
    },
  };
}
