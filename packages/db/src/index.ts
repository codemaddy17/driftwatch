import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { lock } from "./lock.ts";
import { SCHEMA } from "./schema.ts";

export interface Repo {
  id: number;
  path: string;
}

/** One line of one repo that one breaking change reaches. */
export interface StoredFinding {
  kind: string;
  symbol: string;
  detail: string;
  file: string;
  line: number;
  column: number;
}

export interface OkRun {
  status: "ok";
  fromTag: string;
  toTag: string;
  upstreamChanges: number;
  sites: number;
  /** Imports that didn't resolve during the scan. */
  unresolved: number;
  findings: StoredFinding[];
}

export type NewRun = OkRun | { status: "error"; error: string };

export interface Store {
  /** Starts watching a repo; adding it again returns the existing one. */
  addRepo(path: string): Promise<Repo>;
  /** Stops watching and deletes its history. False if it wasn't watched. */
  removeRepo(path: string): Promise<boolean>;
  listRepos(): Promise<Repo[]>;
  saveRun(repoId: number, run: NewRun): Promise<void>;
  /** The most recent run that succeeded. */
  lastOkRun(repoId: number): Promise<OkRun | undefined>;
  close(): Promise<void>;
}

/** Opens the database in `dir`, creating it if needed. Without `dir` it lives in memory. */
export async function openStore(dir?: string): Promise<Store> {
  let release = () => {};
  if (dir) {
    fs.mkdirSync(dir, { recursive: true });
    release = lock(dir);
  }
  let db: PGlite;
  try {
    db = await PGlite.create(dir ? `${dir}/pg` : undefined);
    await db.exec(SCHEMA);
  } catch (err) {
    release();
    throw err;
  }

  return {
    async addRepo(path) {
      const { rows } = await db.query<Repo>(
        `INSERT INTO repos (path) VALUES ($1)
         ON CONFLICT (path) DO UPDATE SET path = excluded.path
         RETURNING id, path`,
        [path],
      );
      return rows[0]!;
    },

    async removeRepo(path) {
      const { rows } = await db.query("DELETE FROM repos WHERE path = $1 RETURNING id", [path]);
      return rows.length > 0;
    },

    async listRepos() {
      return (await db.query<Repo>("SELECT id, path FROM repos ORDER BY path")).rows;
    },

    async saveRun(repoId, run) {
      await db.transaction(async (tx) => {
        const ok = run.status === "ok" ? run : undefined;
        const { rows } = await tx.query<{ id: number }>(
          `INSERT INTO runs (repo_id, status, error, from_tag, to_tag, upstream_changes, sites, unresolved)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [
            repoId,
            run.status,
            run.status === "error" ? run.error : null,
            ok?.fromTag ?? null,
            ok?.toTag ?? null,
            ok?.upstreamChanges ?? null,
            ok?.sites ?? null,
            ok?.unresolved ?? null,
          ],
        );
        for (const f of ok?.findings ?? []) {
          await tx.query(
            `INSERT INTO findings (run_id, kind, symbol, detail, file, line, "column")
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [rows[0]!.id, f.kind, f.symbol, f.detail, f.file, f.line, f.column],
          );
        }
      });
    },

    async lastOkRun(repoId) {
      const { rows } = await db.query<Omit<OkRun, "findings" | "status"> & { id: number }>(
        `SELECT id, from_tag AS "fromTag", to_tag AS "toTag", upstream_changes AS "upstreamChanges",
                sites, unresolved
         FROM runs WHERE repo_id = $1 AND status = 'ok' ORDER BY id DESC LIMIT 1`,
        [repoId],
      );
      if (!rows[0]) return undefined;
      const { id, ...run } = rows[0];
      const findings = await db.query<StoredFinding>(
        `SELECT kind, symbol, detail, file, line, "column" FROM findings WHERE run_id = $1 ORDER BY id`,
        [id],
      );
      return { status: "ok", ...run, findings: findings.rows };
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
