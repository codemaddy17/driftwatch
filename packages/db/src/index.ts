import { openDriver } from "./driver.ts";
import { SCHEMA } from "./schema.ts";

export { unseen } from "./unseen.ts";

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

/** A repo watched from the website. Its token's hash is never returned. */
export interface Watch {
  id: number;
  userId: number;
  name: string;
  createdAt: Date;
}

/** What one `driftwatch check` run sent for a watch, for one provider. */
export interface Report {
  /** stripe, openai or twilio. */
  provider: string;
  fromTag: string;
  toTag: string;
  upstreamChanges: number;
  sites: number;
  unresolved: number;
  findings: StoredFinding[];
  createdAt: Date;
}

export type NewReport = Omit<Report, "createdAt">;

export interface Store {
  /** Creates the account, or gives an existing one a new password. */
  setPassword(email: string, passwordHash: string): Promise<User>;
  findUser(email: string): Promise<(User & { passwordHash: string }) | undefined>;
  createSession(userId: number, tokenHash: string, expiresAt: Date): Promise<void>;
  /** The owner of a session that hasn't expired at `now`. */
  sessionUser(tokenHash: string, now: Date): Promise<User | undefined>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteSessions(userId: number): Promise<void>;
  /** Deletes the account, its sessions and any links sent to its email. */
  deleteUser(user: User): Promise<void>;
  createEmailToken(tokenHash: string, email: string, expiresAt: Date): Promise<void>;
  /** The email a link was sent to, if it hasn't expired or been used. */
  emailForToken(tokenHash: string, now: Date): Promise<string | undefined>;
  /** Uses a link up, along with every other link to the same email. Only one caller gets the email. */
  consumeEmailToken(tokenHash: string, now: Date): Promise<string | undefined>;
  /** Records an attempt and returns how many `key` has had after `since`, this one included. */
  countAttempt(key: string, at: Date, since: Date): Promise<number>;
  clearAttempts(key: string): Promise<void>;
  /** Drops expired sessions and links, and attempts before `attemptsBefore`. */
  prune(now: Date, attemptsBefore: Date): Promise<void>;
  /** Starts watching a repo; adding it again returns the existing one. */
  addRepo(path: string): Promise<Repo>;
  /** Stops watching and deletes its history. False if it wasn't watched. */
  removeRepo(path: string): Promise<boolean>;
  listRepos(): Promise<Repo[]>;
  saveRun(repoId: number, run: NewRun): Promise<void>;
  /** The most recent run that succeeded. */
  lastOkRun(repoId: number): Promise<OkRun | undefined>;
  addWatch(userId: number, name: string, tokenHash: string): Promise<Watch>;
  countWatches(userId: number): Promise<number>;
  /** The user's watches, oldest first, each with its latest report per provider (sorted by provider) and its own Slack webhook. */
  listWatches(userId: number): Promise<(Watch & { reports: Report[]; slackWebhook?: string })[]>;
  /** The watch, with where its owner wants alerts sent. */
  watchForToken(tokenHash: string): Promise<
    | (Watch & { email: string; emailAlerts: boolean; slackWebhook?: string; watchSlackWebhook?: string })
    | undefined
  >;
  /** Gives the watch a new token. False if it isn't this user's. */
  setWatchToken(userId: number, id: number, tokenHash: string): Promise<boolean>;
  /** Saves a Slack webhook for this watch only, or clears it with undefined. False if it isn't this user's. */
  setWatchSlackWebhook(userId: number, id: number, url: string | undefined): Promise<boolean>;
  emailAlerts(userId: number): Promise<boolean>;
  setEmailAlerts(userId: number, on: boolean): Promise<void>;
  slackWebhook(userId: number): Promise<string | undefined>;
  /** Saves the user's Slack incoming-webhook URL, or clears it with undefined. */
  setSlackWebhook(userId: number, url: string | undefined): Promise<void>;
  /** Deletes the watch and its reports. False if it isn't this user's. */
  removeWatch(userId: number, id: number): Promise<boolean>;
  saveReport(watchId: number, report: NewReport): Promise<void>;
  lastReport(watchId: number, provider: string): Promise<Report | undefined>;
  close(): Promise<void>;
}

const WATCH_COLUMNS = `id, user_id AS "userId", name, created_at AS "createdAt"`;
const REPORT_COLUMNS = `provider, from_tag AS "fromTag", to_tag AS "toTag", upstream_changes AS "upstreamChanges",
  sites, unresolved, findings, created_at AS "createdAt"`;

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
    async setPassword(email, passwordHash) {
      const { rows } = await db.query<User>(
        `INSERT INTO users (email, password_hash) VALUES ($1, $2)
         ON CONFLICT (email) DO UPDATE SET password_hash = excluded.password_hash
         RETURNING id, email`,
        [email, passwordHash],
      );
      return rows[0]!;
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

    async deleteSessions(userId) {
      await db.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
    },

    async deleteUser(user) {
      await db.transaction(async (tx) => {
        await tx.query("DELETE FROM email_tokens WHERE email = $1", [user.email]);
        await tx.query("DELETE FROM users WHERE id = $1", [user.id]);
      });
    },

    async createEmailToken(tokenHash, email, expiresAt) {
      await db.query("INSERT INTO email_tokens (token_hash, email, expires_at) VALUES ($1, $2, $3)", [
        tokenHash,
        email,
        expiresAt.toISOString(),
      ]);
    },

    async emailForToken(tokenHash, now) {
      const { rows } = await db.query<{ email: string }>(
        "SELECT email FROM email_tokens WHERE token_hash = $1 AND expires_at > $2",
        [tokenHash, now.toISOString()],
      );
      return rows[0]?.email;
    },

    async consumeEmailToken(tokenHash, now) {
      const { rows } = await db.query<{ email: string }>(
        "DELETE FROM email_tokens WHERE token_hash = $1 AND expires_at > $2 RETURNING email",
        [tokenHash, now.toISOString()],
      );
      const email = rows[0]?.email;
      if (email) await db.query("DELETE FROM email_tokens WHERE email = $1", [email]);
      return email;
    },

    async countAttempt(key, at, since) {
      await db.query("INSERT INTO attempts (key, at) VALUES ($1, $2)", [key, at.toISOString()]);
      const { rows } = await db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM attempts WHERE key = $1 AND at >= $2",
        [key, since.toISOString()],
      );
      return rows[0]!.n;
    },

    async clearAttempts(key) {
      await db.query("DELETE FROM attempts WHERE key = $1", [key]);
    },

    async prune(now, attemptsBefore) {
      await db.query("DELETE FROM sessions WHERE expires_at <= $1", [now.toISOString()]);
      await db.query("DELETE FROM email_tokens WHERE expires_at <= $1", [now.toISOString()]);
      await db.query("DELETE FROM attempts WHERE at < $1", [attemptsBefore.toISOString()]);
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

    async addWatch(userId, name, tokenHash) {
      const { rows } = await db.query<Watch>(
        `INSERT INTO watches (user_id, name, token_hash) VALUES ($1, $2, $3)
         RETURNING ${WATCH_COLUMNS}`,
        [userId, name, tokenHash],
      );
      return rows[0]!;
    },

    async countWatches(userId) {
      const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM watches WHERE user_id = $1", [
        userId,
      ]);
      return rows[0]!.n;
    },

    async listWatches(userId) {
      const { rows } = await db.query<
        Watch & { slackWebhook: string | null; reports: (Omit<Report, "createdAt"> & { createdAt: string })[] }
      >(
        `SELECT w.id, w.user_id AS "userId", w.name, w.created_at AS "createdAt", w.slack_webhook AS "slackWebhook",
                (SELECT coalesce(json_agg(row_to_json(r) ORDER BY r.provider), '[]'::json) FROM (
                   SELECT DISTINCT ON (provider) ${REPORT_COLUMNS}
                   FROM reports WHERE watch_id = w.id ORDER BY provider, id DESC
                 ) r) AS reports
         FROM watches w WHERE w.user_id = $1 ORDER BY w.id`,
        [userId],
      );
      return rows.map(({ reports, slackWebhook, ...watch }) => ({
        ...watch,
        ...(slackWebhook ? { slackWebhook } : {}),
        reports: reports.map((r) => ({ ...r, createdAt: new Date(r.createdAt) })),
      }));
    },

    async watchForToken(tokenHash) {
      const { rows } = await db.query<
        Watch & { email: string; emailAlerts: boolean; slackWebhook: string | null; watchSlackWebhook: string | null }
      >(
        `SELECT w.id, w.user_id AS "userId", w.name, w.created_at AS "createdAt", u.email,
                u.email_alerts AS "emailAlerts", u.slack_webhook AS "slackWebhook",
                w.slack_webhook AS "watchSlackWebhook"
         FROM watches w JOIN users u ON u.id = w.user_id WHERE w.token_hash = $1`,
        [tokenHash],
      );
      const row = rows[0];
      return row
        ? { ...row, slackWebhook: row.slackWebhook ?? undefined, watchSlackWebhook: row.watchSlackWebhook ?? undefined }
        : undefined;
    },

    async setWatchToken(userId, id, tokenHash) {
      const { rows } = await db.query("UPDATE watches SET token_hash = $3 WHERE id = $1 AND user_id = $2 RETURNING id", [
        id,
        userId,
        tokenHash,
      ]);
      return rows.length > 0;
    },

    async setWatchSlackWebhook(userId, id, url) {
      const { rows } = await db.query(
        "UPDATE watches SET slack_webhook = $3 WHERE id = $1 AND user_id = $2 RETURNING id",
        [id, userId, url ?? null],
      );
      return rows.length > 0;
    },

    async emailAlerts(userId) {
      const { rows } = await db.query<{ on: boolean }>('SELECT email_alerts AS "on" FROM users WHERE id = $1', [userId]);
      return rows[0]?.on ?? true;
    },

    async setEmailAlerts(userId, on) {
      await db.query("UPDATE users SET email_alerts = $2 WHERE id = $1", [userId, on]);
    },

    async slackWebhook(userId) {
      const { rows } = await db.query<{ url: string | null }>("SELECT slack_webhook AS url FROM users WHERE id = $1", [
        userId,
      ]);
      return rows[0]?.url ?? undefined;
    },

    async setSlackWebhook(userId, url) {
      await db.query("UPDATE users SET slack_webhook = $2 WHERE id = $1", [userId, url ?? null]);
    },

    async removeWatch(userId, id) {
      const { rows } = await db.query("DELETE FROM watches WHERE id = $1 AND user_id = $2 RETURNING id", [id, userId]);
      return rows.length > 0;
    },

    async saveReport(watchId, r) {
      await db.query(
        `INSERT INTO reports (watch_id, provider, from_tag, to_tag, upstream_changes, sites, unresolved, findings)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [watchId, r.provider, r.fromTag, r.toTag, r.upstreamChanges, r.sites, r.unresolved, JSON.stringify(r.findings)],
      );
    },

    async lastReport(watchId, provider) {
      const { rows } = await db.query<Report>(
        `SELECT ${REPORT_COLUMNS} FROM reports WHERE watch_id = $1 AND provider = $2 ORDER BY id DESC LIMIT 1`,
        [watchId, provider],
      );
      return rows[0];
    },

    close: () => db.close(),
  };
}
