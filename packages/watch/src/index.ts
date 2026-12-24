import { digest, newToken, type Send } from "@driftwatch/auth";
import { unseen, type Report, type StoredFinding, type Store, type Watch } from "@driftwatch/db";
import { parseReport } from "./parse.ts";

export { parseReport } from "./parse.ts";

export type AddResult = { ok: true; watch: Watch; token: string } | { ok: false; error: string };
export type IngestResult =
  | { ok: true; newFindings: number; total: number }
  | { ok: false; status: 400 | 401 | 429; error: string };

export interface Watches {
  /** Starts watching a repo. The token is only ever returned here. */
  add(userId: number, name: string): Promise<AddResult>;
  list(userId: number): Promise<(Watch & { last?: Report })[]>;
  remove(userId: number, id: number): Promise<boolean>;
  /** Saves a report sent with a watch's token, and emails its owner about breakage they haven't seen. */
  ingest(token: string, body: unknown): Promise<IngestResult>;
}

export interface WatchOptions {
  appUrl: string;
  send: Send;
  now?: () => Date;
}

export const MAX_WATCHES = 20;
const REPORTS_PER_HOUR = 30;
const HOUR = 3_600_000;
/** Lines listed in one email; the account page has the rest. */
const EMAIL_LINES = 20;

const validName = (name: string) => name.length >= 1 && name.length <= 100 && /^[A-Za-z0-9._/-]+$/.test(name);

export function createWatches(store: Store, { appUrl, send, now = () => new Date() }: WatchOptions): Watches {
  async function alert(watch: Watch & { email: string }, found: StoredFinding[], report: Report | undefined) {
    const n = found.length;
    const lines = found.slice(0, EMAIL_LINES).map((f) => `  ${f.file}:${f.line}  ${f.detail}`);
    if (n > EMAIL_LINES) lines.push(`  ...and ${n - EMAIL_LINES} more`);
    const versions = report ? `Stripe ${report.fromTag} -> ${report.toTag}\n\n` : "";
    await send({
      to: watch.email,
      subject: `Driftwatch: ${n} new line${n === 1 ? "" : "s"} break${n === 1 ? "s" : ""} in ${watch.name}`,
      text: `${versions}${lines.join("\n")}\n\nSee everything: ${appUrl}/account\n`,
    });
  }

  return {
    async add(userId, rawName) {
      const name = rawName.trim();
      if (!validName(name)) {
        return { ok: false, error: "Use the repo's name, like acme/shop: letters, digits, . _ - and /." };
      }
      if ((await store.countWatches(userId)) >= MAX_WATCHES) {
        return { ok: false, error: `You can watch up to ${MAX_WATCHES} repos.` };
      }
      const token = `dw_${newToken()}`;
      const watch = await store.addWatch(userId, name, digest(token));
      return { ok: true, watch, token };
    },

    list: (userId) => store.listWatches(userId),

    remove: (userId, id) => store.removeWatch(userId, id),

    async ingest(token, body) {
      const watch = await store.watchForToken(digest(token));
      if (!watch) return { ok: false, status: 401, error: "Unknown token. Copy it again from your account page." };

      const at = now();
      const count = await store.countAttempt(`report:${watch.id}`, at, new Date(at.getTime() - HOUR));
      if (count > REPORTS_PER_HOUR) return { ok: false, status: 429, error: "Too many reports. Try again in an hour." };

      const report = parseReport(body);
      if (!report) return { ok: false, status: 400, error: "That isn't output from driftwatch check --json." };

      const before = await store.lastReport(watch.id);
      await store.saveReport(watch.id, report);
      const found = unseen(report.findings, before?.findings ?? []);
      if (found.length > 0) {
        try {
          await alert(watch, found, { ...report, createdAt: at });
        } catch (err) {
          console.error(`driftwatch: alert email for watch ${watch.id} failed:`, err);
        }
      }
      return { ok: true, newFindings: found.length, total: report.findings.length };
    },
  };
}
