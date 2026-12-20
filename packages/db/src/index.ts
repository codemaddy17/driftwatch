import { openDriver } from "./driver.ts";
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

export interface User {
  id: number;
  email: string;
}

export interface Store {
  /** Undefined if the email is already taken. */
  createUser(email: string, passwordHash: string): Promise<User | undefined>;
  findUser(email: string): Promise<(User & { passwordHash: string }) | undefined>;
  createSession(userId: number, tokenHash: string, expiresAt: Date): Promise<void>;
  /** The owner of a session that hasn't expired at `now`. */
  sessionUser(tokenHash: string, now: Date): Promise<User | undefined>;
  deleteSession(tokenHash: string): Promise<void>;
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

/**
 * Opens a database, creating its tables if needed. `target` is a `postgres://` address, or a
 * folder for the built-in Postgres. Without it the database lives in memory.
 */
export async function openStore(target?: string): Promise<Store> {
  const db = await openDriver(target);
  try {
    await db.exec(SCHEMA);
  } catch (err) {
    await db.close();
    throw err;
  }

  return {
    async createUser(email, passwordHash) {
      const { rows } = await db.query<User>(
        "INSERT INTO users (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING id, email",
        [email, passwordHash],
      );
      return rows[0];
    },

    async findUser(email) {
      const { rows } = await db.query<User & { passwordHash: string }>(
        `SELECT id, email, password_hash AS "passwordHash" FROM users WHERE email = $1`,
        [email],
      );
      return rows[0];
    },

    async createSession(userId, tokenHash, expiresAt) {
      await db.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [
        tokenHash,
        userId,
        expiresAt.toISOString(),
      ]);
    },

    async sessionUser(tokenHash, now) {
      const { rows } = await db.query<User>(
        `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > $2`,
        [tokenHash, now.toISOString()],
      );
      return rows[0];
    },

    async deleteSession(tokenHash) {
      await db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
    },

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

    close: () => db.close(),
  };
}
